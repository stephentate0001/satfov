// Planning over a run of nights, and the cloud forecast for them.
import { DARK_SUN_DEG, inWindow, nightSamples, rankTargets, summariseNight } from './planner.js'

export const MAX_NIGHTS = 14
const pad = (n) => String(n).padStart(2, '0')
export const day = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function nightDates(first, count) {
  const n = Math.min(MAX_NIGHTS, Math.max(1, Math.round(Number(count)) || 1))
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(`${first}T12:00:00`)
    d.setDate(d.getDate() + i)
    return day(d)
  })
}

// Hourly cloud cover from Open-Meteo. The position is rounded to about 1 km.
export async function getCloud(lat, lon) {
  const query = new URLSearchParams({ latitude: Number(lat).toFixed(2), longitude: Number(lon).toFixed(2),
    hourly: 'cloud_cover', forecast_days: 16, timeformat: 'unixtime' })
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`)
  if (!res.ok) throw new Error('The cloud forecast is unavailable.')
  const { hourly } = await res.json()
  return new Map(hourly.time.map((t, i) => [t, hourly.cloud_cover[i]]))
}

// Share of clear sky (0-1) over the night's imaging hours; null if not forecast.
export function clearShare(cloud, samples, window) {
  if (!cloud) return null
  const values = samples.filter((s) => s.sunAlt <= DARK_SUN_DEG && inWindow(s.time, window))
    .map((s) => cloud.get(Math.floor(s.time.getTime() / 3600000) * 3600))
  if (!values.length || values.some((v) => v === undefined || v === null)) return null
  return 1 - values.reduce((a, b) => a + b, 0) / values.length / 100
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
