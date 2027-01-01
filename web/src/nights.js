// Planning over a run of nights, and the cloud forecast for them.
import { DARK_SUN_DEG, inWindow, nightSamples, rankTargets, summariseNight } from './planner.js'
import blend from './blend.json' with { type: 'json' }
import { blendNight, NEAR_NIGHTS, nearBarrie, recipeModels, SCORE_NIGHTS, FIRM_NIGHTS, USEFUL_NIGHTS } from './skyScore.js'

export const MAX_NIGHTS = 14
const pad = (n) => String(n).padStart(2, '0')
export const day = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

// The night now or next: before noon, the night that began yesterday, since a
// night's plan runs from noon to noon.
export function observingDay(at = new Date()) {
  const d = new Date(at)
  if (d.getHours() < 12) d.setDate(d.getDate() - 1)
  return day(d)
}

export function nightDates(first, count) {
  const n = Math.min(MAX_NIGHTS, Math.max(1, Math.round(Number(count)) || 1))
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(`${first}T12:00:00`)
    d.setDate(d.getDate() + i)
    return day(d)
  })
}

// Hourly cloud cover from Open-Meteo. The position is rounded to about 1 km.
async function openMeteo(lat, lon, models) {
  const query = new URLSearchParams({ latitude: Number(lat).toFixed(2), longitude: Number(lon).toFixed(2),
    hourly: 'cloud_cover', forecast_days: 16, timeformat: 'unixtime', ...(models && { models: models.join(',') }) })
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`)
  if (!res.ok) throw new Error('The cloud forecast is unavailable.')
  return (await res.json()).hourly
}

const byHour = (hourly, key) => new Map(hourly.time.map((t, i) => [t, hourly[key][i]]))

// {standard: Map(unix hour, cloud %), models: the same for each model in the
// sky score, or null where the score is not used}
export async function getCloud(lat, lon) {
  if (nearBarrie(lat, lon)) {
    const names = recipeModels(blend)
    try {
      const hourly = await openMeteo(lat, lon, ['best_match', ...names])
      return { standard: byHour(hourly, 'cloud_cover_best_match'),
        models: Object.fromEntries(names.map((m) => [m, byHour(hourly, `cloud_cover_${m}`)])) }
    } catch { /* one model missing fails the whole request, so ask for the standard forecast alone */ }
  }
  return { standard: byHour(await openMeteo(lat, lon), 'cloud_cover'), models: null }
}

const imagingSteps = (samples, window) => samples.filter((s) => s.sunAlt <= DARK_SUN_DEG && inWindow(s.time, window))
const hourOf = (time) => Math.floor(time.getTime() / 3600000) * 3600

// Share of clear sky (0-1) over the night's imaging hours; null if not forecast.
export function clearShare(cloud, samples, window) {
  if (!cloud) return null
  const values = imagingSteps(samples, window).map((s) => cloud.get(hourOf(s.time)))
  if (!values.length || values.some((v) => v === undefined || v === null)) return null
  return 1 - values.reduce((a, b) => a + b, 0) / values.length / 100
}

// The forecast for one night: {clear, range, scored, rough, weak}. scored: it is
// the sky score. rough: far enough ahead to be less reliable. weak: so far ahead
// that it is little better than the usual odds.
export function nightOutlook(forecast, date, samples, window) {
  if (!forecast) return null
  const ahead = Math.round((new Date(`${date}T12:00:00`) - new Date(`${observingDay()}T12:00:00`)) / 86400000)
  const caution = (here) => ({ rough: here && ahead >= FIRM_NIGHTS, weak: here && ahead >= USEFUL_NIGHTS })
  if (forecast.models && ahead < SCORE_NIGHTS) {
    const found = blendNight(forecast.models, imagingSteps(samples, window).map((s) => hourOf(s.time)),
      ahead < NEAR_NIGHTS ? blend.near : blend.far)
    if (found) return { ...found, scored: true, ...caution(true) }
  }
  const clear = clearShare(forecast.standard, samples, window)
  return clear === null ? null : { clear, range: null, scored: false, ...caution(Boolean(forecast.models)) }
}

export function planNights(dates, observer, options) {
  return dates.map((date) => {
    const samples = nightSamples(observer, date)
    return { date, samples, summary: summariseNight(samples), ranked: rankTargets({ ...options, samples }) }
  })
}

// One entry per target: its best night (score weighed by the chance of clear
// sky, taken as even when there is no forecast), and its hours over all nights.
export function combineNights(nights, clear) {
  const byName = new Map()
  nights.forEach((night, i) => {
    const sky = clear[i] ?? 0.5
    for (const r of night.ranked) {
      const value = r.score * (0.2 + 0.8 * sky)
      const t = byName.get(r.name) || { value: -1, nightsUsable: 0, totalHours: 0 }
      t.nightsUsable += 1
      t.totalHours += r.plan?.tonightHours || 0
      if (value > t.value) Object.assign(t, { value, best: r, date: night.date })
      byName.set(r.name, t)
    }
  })
  return [...byName.values()].sort((a, b) => b.value - a.value)
    .map((t) => ({ ...t.best, date: t.date, nightsUsable: t.nightsUsable, totalHours: t.totalHours }))
}
