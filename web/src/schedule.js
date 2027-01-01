// An imaging plan for one target on one night. These are estimates:
// - Sub length: long enough that sky noise swamps camera read noise, and at
//   least 30 s, so that the number of files stays practical.
// - Total time wanted: a rule-of-thumb figure per kind of object for a dark
//   site at f/5, scaled for this sky, filter and focal ratio.

// band: width in ångströms; qe: share of those photons a pixel records.
const OPTICS = {
  L: { band: 3000, qe: 0.7 }, R: { band: 1000, qe: 0.6 }, G: { band: 1000, qe: 0.7 }, B: { band: 1000, qe: 0.7 },
  Ha: { band: 70, qe: 0.7 }, OIII: { band: 70, qe: 0.75 }, SII: { band: 70, qe: 0.6 },
  colour: { band: 1000, qe: 0.5 }, HaOIII: { band: 70, qe: 0.5 }, SIIOIII: { band: 70, qe: 0.5 },
}
const BASE_HOURS = { galaxy: 8, reflection: 10, dark: 12, emission: 5, remnant: 8, planetary: 4, open: 1, globular: 2, double: 1, asterism: 1 }
const SUB_SECONDS = [30, 45, 60, 90, 120, 180, 240, 300, 600]
export const CLIP_MAG = 12 // stars brighter than this are allowed to clip
const OPTICS_BLUR_PX = 1.5 // the smallest a star gets, from optics and guiding
const SHORT_SUBS = [5, 10, 15, 20]
export const SKY_OVER_READ = 10 // read noise then adds about 5% to the total noise
const STAR_SECONDS = 30 // short, so star colours do not clip
const EFFICIENCY = 0.85 // dithering, download, refocus and meridian flip
export const ASSUMED_F = 5
// The aperture the BASE_HOURS figures are for. Judged at the same detail on the
// sky, the time needed falls with the light-collecting area.
export const REF_APERTURE_MM = 80
export const apertureMm = ({ focalMm, fRatio }) => focalMm / fRatio
const MIN_FILTER_HOURS = 1 // less than this on one filter is rarely worth it
export const CLEAR_ENOUGH = 0.6

export const skyMagnitude = (nanolamberts) => (20.7233 - Math.log(nanolamberts / 34.08)) / 0.92104

const erf = (x) => {
  const t = 1 / (1 + 0.3275911 * x)
  return 1 - t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x)
}

// Seconds until the centre pixel of a star of magnitude mag is full.
export function starFillSeconds(key, { scale, focalMm, fRatio, wellE, seeingArcsec = 2, clipMag = CLIP_MAG }) {
  const { band, qe } = OPTICS[key]
  const rate = 1000 * 10 ** (-0.4 * clipMag) * Math.PI * (focalMm / fRatio / 20) ** 2 * band * qe
  const fwhm = Math.hypot(seeingArcsec / scale, OPTICS_BLUR_PX)
  return wellE / (rate * erf(Math.sqrt(Math.LN2) / fwhm) ** 2)
}

// Seconds per sub-exposure for a sky of this brightness (nanolamberts).
// The best exposure: long enough to swamp read noise, but stopping before
// stars clip where the sensor's well depth is known.
// Electrons per second each pixel collects from a sky of this brightness.
export function skyElectrons(key, sky, { scale, focalMm, fRatio }) {
  const { band, qe } = OPTICS[key]
  const areaCm2 = Math.PI * (focalMm / fRatio / 20) ** 2
  // A magnitude-0 source gives about 1000 photons per second per cm² per Å.
  return 1000 * 10 ** (-0.4 * skyMagnitude(sky)) * areaCm2 * band * scale ** 2 * qe
}

export function idealSub(key, sky, optics) {
  const { readNoise, wellE } = optics
  const electrons = skyElectrons(key, sky, optics)
  const ideal = (SKY_OVER_READ * readNoise ** 2) / electrons
  const nearest = SUB_SECONDS.reduce((best, s) => (Math.abs(Math.log(s / ideal)) < Math.abs(Math.log(best / ideal)) ? s : best))
  if (!wellE) return nearest
  const fill = starFillSeconds(key, optics)
  const steps = [...SHORT_SUBS, ...SUB_SECONDS]
  return Math.min(nearest, steps.filter((s) => s <= fill).pop() || steps[0])
}

// What to shoot: the ideal, held to the user's own maximum.
export function subLength(key, sky, optics) {
  const max = Number(optics.maxSub)
  const ideal = idealSub(key, sky, optics)
  return max > 0 ? Math.min(ideal, max) : ideal
}

// Shares of the night for the chosen filters. RGB means three separate filters.
function shares(keys) {
  const parts = keys.flatMap((key) => {
    if (key === 'RGB') return ['R', 'G', 'B'].map((k) => ({ key: k, group: 'RGB', weight: 1 }))
    const weight = key === 'L' ? 3 : key === 'Ha' ? 1.5 : 1
    return [{ key, group: key, weight }]
  })
  const total = parts.reduce((sum, p) => sum + p.weight, 0)
  return parts.map((p) => ({ ...p, share: p.weight / total }))
}

// How much moonlight hurts: the filters that suffer most get the moonless time.
const SENSITIVITY = { L: 9, colour: 9, B: 8, G: 7, R: 6, OIII: 4, HaOIII: 3, SIIOIII: 2, SII: 1, Ha: 0 }
export const LABELS = { L: 'L', R: 'R', G: 'G', B: 'B', Ha: 'H-alpha', OIII: 'OIII', SII: 'SII',
  colour: 'No filter', HaOIII: 'Ha+OIII', SIIOIII: 'SII+OIII' }

// samples: the usable ten-minute steps in time order, each {time, moonUp, sky}.
// quality: for each filter group, the share of its dark-sky value kept tonight.
export function imagingPlan({ kind, samples: all, filters, quality, optics, stepMin, starFilter }) {
  // Half an hour of short star frames at the end, or less on a short night.
  const starSteps = starFilter ? Math.min(3, Math.floor(all.length / 6)) : 0
  const samples = all.slice(0, all.length - starSteps)
  // filters come best first; a short session sticks to the best ones.
  const room = Math.max(1, Math.floor((samples.length * stepMin) / 60 / MIN_FILTER_HOURS))
  const parts = shares(filters.slice(0, room))
  // Whole time steps per filter (largest remainder, so they add up).
  const counts = parts.map((p) => Math.floor(p.share * samples.length))
  parts.map((p, i) => [p.share * samples.length - counts[i], i]).sort((a, b) => b[0] - a[0])
    .slice(0, samples.length - counts.reduce((a, b) => a + b, 0)).forEach(([, i]) => { counts[i]++ })

  const order = samples.map((_, i) => i).sort((a, b) => samples[a].moonUp - samples[b].moonUp || a - b)
  const assigned = []
  let next = 0
  parts.map((p, i) => i).sort((a, b) => SENSITIVITY[parts[b].key] - SENSITIVITY[parts[a].key]).forEach((i) => {
    for (let n = 0; n < counts[i]; n++) assigned[order[next++]] = parts[i].key
  })

  const rows = parts.flatMap((p, i) => {
    if (!counts[i]) return []
    const mine = samples.filter((_, k) => assigned[k] === p.key)
    const sky = mine.reduce((sum, s) => sum + s.sky, 0) / mine.length
    const seconds = subLength(p.key, sky, optics)
    const count = Math.floor((counts[i] * stepMin * 60 * EFFICIENCY) / seconds)
    return count ? [{ key: p.key, label: LABELS[p.key], seconds, ideal: idealSub(p.key, sky, optics), max: Number(optics.maxSub) || null, count, minutes: (count * seconds) / 60 }] : []
  })

  const blocks = []
  samples.forEach((s, i) => {
    const end = new Date(s.time.getTime() + stepMin * 60000)
    const last = blocks[blocks.length - 1]
    if (last && last.key === assigned[i] && s.time - last.end < 60000) last.end = end
    else blocks.push({ key: assigned[i], label: LABELS[assigned[i]], start: s.time, end })
  })

  if (starSteps) {
    const keys = starFilter === 'RGB' ? ['R', 'G', 'B'] : [starFilter]
    const count = Math.floor((starSteps * stepMin * 60 * EFFICIENCY) / keys.length / STAR_SECONDS)
    for (const key of keys) {
      rows.push({ key: `${key}-stars`, label: `${key === 'colour' ? 'No filter' : key} (stars)`,
        seconds: STAR_SECONDS, count, minutes: (count * STAR_SECONDS) / 60 })
    }
    const start = all[samples.length].time
    blocks.push({ key: starFilter === 'RGB' ? 'stars' : 'colour', label: starFilter === 'RGB' ? 'RGB stars' : 'Stars, no filter',
      start, end: new Date(all[all.length - 1].time.getTime() + stepMin * 60000) })
  }

  const kept = parts.reduce((sum, p) => sum + p.share * quality[p.group], 0)
  const wantedHours = BASE_HOURS[kind] * (REF_APERTURE_MM / apertureMm(optics)) ** 2 / Math.max(kept, 0.05)
  // Star frames do not count towards the nebula's total.
  const tonightHours = rows.reduce((sum, r) => sum + (r.key.endsWith('-stars') ? 0 : r.minutes), 0) / 60
  return { rows, blocks, tonightHours, wantedHours, dropped: filters.slice(room).map((k) => LABELS[k] || k),
    sessionHours: (all.length * stepMin) / 60, nights: tonightHours ? Math.ceil(wantedHours / tonightHours) : null }
}

// Shares one target's total time over several nights, each in the same session
// hours. nights: in date order, each {date, clear, filters, wantedHours, steps,
// base, optics}, where base is the sky brightness with no Moon.
export function projectPlan(nights, stepMin) {
  if (!nights.length) return null
  const clear = nights.filter((n) => n.clear !== null && n.clear >= CLEAR_ENOUGH)
  // With no clear night forecast, still show how to split the time.
  const use = clear.length ? clear : nights
  // The filters and the goal come from the night that needs the least time.
  const ref = use.reduce((a, b) => (b.wantedHours < a.wantedHours ? b : a))
  const parts = shares(ref.filters)
  const stepHours = (stepMin / 60) * EFFICIENCY
  const need = Object.fromEntries(parts.map((p) => [p.key, p.share * ref.wantedHours]))
  const bySensitivity = parts.map((p) => p.key).sort((a, b) => SENSITIVITY[b] - SENSITIVITY[a])

  const planned = use.flatMap((night) => {
    const taken = []
    // Moonless steps first, so the sensitive filters claim them.
    const order = [...night.steps].sort((a, b) => a.moonUp - b.moonUp || a.time - b.time)
    for (const step of order) {
      const washedOut = step.sky > 2 * night.base
      const wanted = step.moonUp ? [...bySensitivity].reverse() : bySensitivity
      const key = wanted.find((k) => need[k] > stepHours / 2 && !(washedOut && SENSITIVITY[k] >= 6))
      if (!key) continue
      need[key] -= stepHours
      taken.push({ ...step, key })
    }
    const blocks = []
    for (const s of taken.sort((a, b) => a.time - b.time)) {
      const end = new Date(s.time.getTime() + stepMin * 60000)
      const last = blocks[blocks.length - 1]
      if (last && last.key === s.key && s.time - last.end < 60000) Object.assign(last, { end, sky: last.sky + s.sky, n: last.n + 1 })
      else blocks.push({ key: s.key, start: s.time, end, sky: s.sky, n: 1 })
    }
    const rows = blocks.map((b) => {
      const seconds = subLength(b.key, b.sky / b.n, night.optics)
      const count = Math.floor((b.n * stepHours * 3600) / seconds)
      return { key: b.key, label: LABELS[b.key], start: b.start, end: b.end, seconds, ideal: idealSub(b.key, b.sky / b.n, night.optics), max: Number(night.optics.maxSub) || null, count, hours: (count * seconds) / 3600 }
    }).filter((r) => r.count)
    return rows.length ? [{ date: night.date, clear: night.clear, rows }] : []
  })
  const hours = planned.flatMap((n) => n.rows).reduce((sum, r) => sum + r.hours, 0)
  return { nights: planned, hours, wantedHours: ref.wantedHours, forecastClear: clear.length > 0 }
}
