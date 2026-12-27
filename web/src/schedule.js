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
const BASE_HOURS = { galaxy: 8, reflection: 10, dark: 12, emission: 5, remnant: 8, planetary: 4, open: 1, globular: 2 }
const SUB_SECONDS = [30, 45, 60, 90, 120, 180, 240, 300, 600]
const SKY_OVER_READ = 10 // read noise then adds about 5% to the total noise
const STAR_SECONDS = 30 // short, so star colours do not clip
const EFFICIENCY = 0.85 // dithering, download, refocus and meridian flip
export const ASSUMED_F = 5

const skyMagnitude = (nanolamberts) => (20.7233 - Math.log(nanolamberts / 34.08)) / 0.92104

// Seconds per sub-exposure for a sky of this brightness (nanolamberts).
export function subLength(key, sky, { scale, focalMm, fRatio, readNoise }) {
  const { band, qe } = OPTICS[key]
  const areaCm2 = Math.PI * (focalMm / fRatio / 20) ** 2
  // A magnitude-0 source gives about 1000 photons per second per cm² per Å.
  const electrons = 1000 * 10 ** (-0.4 * skyMagnitude(sky)) * areaCm2 * band * scale ** 2 * qe
  const ideal = (SKY_OVER_READ * readNoise ** 2) / electrons
  return SUB_SECONDS.reduce((best, s) => (Math.abs(Math.log(s / ideal)) < Math.abs(Math.log(best / ideal)) ? s : best))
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
  const parts = shares(filters)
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
    return count ? [{ key: p.key, label: LABELS[p.key], seconds, count, minutes: (count * seconds) / 60 }] : []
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
  const wantedHours = BASE_HOURS[kind] * (optics.fRatio / ASSUMED_F) ** 2 / Math.max(kept, 0.05)
  // Star frames do not count towards the nebula's total.
  const tonightHours = rows.reduce((sum, r) => sum + (r.key.endsWith('-stars') ? 0 : r.minutes), 0) / 60
  return { rows, blocks, tonightHours, wantedHours, nights: tonightHours ? Math.ceil(wantedHours / tonightHours) : null }
}
