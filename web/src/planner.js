// Ranks imaging targets for one night. Sun and Moon come from astronomy-engine;
// moonlight follows Krisciunas & Schaefer (1991). The filter factors and
// weights below are rules of thumb, chosen to order targets sensibly.

import { Body, Equator, Horizon, Illumination, MoonPhase, Observer } from 'astronomy-engine'
import { apertureMm, ASSUMED_F, imagingPlan, REF_APERTURE_MM } from './schedule.js'
import { lookupTarget, matchTargets } from './staticSearch.js'
import { CATALOG, groupOf } from './tonightCatalog.js'

const DEG = Math.PI / 180
const STEP_MIN = 10
export const DARK_SUN_DEG = -15
// Rough level of a line for each catalogue strength (0-3). A line under
// WEAK_LINE of the object's strongest is only collected if asked for.
const LINE_LEVEL = [0, 0.2, 0.5, 1]
const WEAK_LINE = 0.3
export const NATURAL_SQM = 22.0
const EXTINCTION = 0.172

// Typical zenith brightness for each Bortle class, mag/arcsec².
export const BORTLE_SQM = [21.9, 21.7, 21.5, 20.8, 20.0, 19.2, 18.5, 18.0, 17.5]

// pass: share of moonlight and light pollution that gets through, compared with
// no filter. moon: extra weight for moonlight, which is stronger in the blue.
export const FILTERS = {
  L: { label: 'L', pass: 1, moon: 1 },
  RGB: { label: 'RGB', pass: 1, moon: 1 },
  Ha: { label: 'H-alpha', pass: 0.04, moon: 1, lines: [0] },
  OIII: { label: 'OIII', pass: 0.05, moon: 2, lines: [1] },
  SII: { label: 'SII', pass: 0.04, moon: 1, lines: [2] },
  colour: { label: 'No filter', pass: 1, moon: 1 },
  HaOIII: { label: 'Dual-band Ha+OIII', pass: 0.09, moon: 1.4, lines: [0, 1] },
  SIIOIII: { label: 'Dual-band SII+OIII', pass: 0.09, moon: 1.4, lines: [2, 1] },
}
export const CAMERA_FILTERS = { mono: ['L', 'RGB', 'Ha', 'OIII', 'SII'], osc: ['colour', 'HaOIII', 'SIIOIII'] }

// faint: how much a bright sky hurts this kind of object (higher hurts more).
// broad: how well it records without a narrowband filter.
export const KINDS = {
  galaxy: { label: 'Galaxy', faint: 0.65, broad: 1 },
  reflection: { label: 'Reflection nebula', faint: 0.75, broad: 1 },
  dark: { label: 'Dark nebula', faint: 0.75, broad: 0.8 },
  emission: { label: 'Emission nebula', faint: 0.6, broad: 0.65 },
  remnant: { label: 'Supernova remnant', faint: 0.65, broad: 0.4 },
  planetary: { label: 'Planetary nebula', faint: 0.3, broad: 0.7 },
  open: { label: 'Open cluster', faint: 0.15, broad: 0.85 },
  globular: { label: 'Globular cluster', faint: 0.2, broad: 0.9 },
  // M40 and M73 are only a few stars, but are on Messier's list.
  double: { label: 'Double star', faint: 0.15, broad: 0.85 },
  asterism: { label: 'Asterism', faint: 0.15, broad: 0.85 },
}

export const nanolambert = (mag) => 34.08 * Math.exp(20.7233 - 0.92104 * mag)
const airmass = (altDeg) => (1 - 0.96 * Math.cos(altDeg * DEG) ** 2) ** -0.5

// Moonlight scattered towards a point, in nanolamberts.
export function moonlight(phaseAngle, moonAlt, alt, separation) {
  if (moonAlt <= 0) return 0
  const a = Math.abs(phaseAngle)
  const lum = 10 ** (-0.4 * (3.84 + 0.026 * a + 4e-9 * a ** 4))
  const rho = Math.max(separation, 5)
  const scatter = 10 ** 5.36 * (1.06 + Math.cos(rho * DEG) ** 2) + 10 ** (6.15 - rho / 40)
  return scatter * lum * 10 ** (-0.4 * EXTINCTION * airmass(moonAlt)) *
    (1 - 10 ** (-0.4 * EXTINCTION * airmass(alt)))
}

export function separationDeg(ra1, dec1, ra2, dec2) {
  const c = Math.sin(dec1 * DEG) * Math.sin(dec2 * DEG) +
    Math.cos(dec1 * DEG) * Math.cos(dec2 * DEG) * Math.cos((ra1 - ra2) * DEG)
  return Math.acos(Math.max(-1, Math.min(1, c))) / DEG
}

// The Sun and Moon at one moment.
export function skySample(observer, time) {
  const look = (body) => {
    const eq = Equator(body, time, observer, true, true)
    return { eq, alt: Horizon(time, observer, eq.ra, eq.dec, 'normal').altitude }
  }
  const moonOfDate = look(Body.Moon)
  const moon = Equator(Body.Moon, time, observer, false, true) // J2000, like the targets
  return {
    time, observer,
    sunAlt: look(Body.Sun).alt,
    moonAlt: moonOfDate.alt,
    moonRa: moon.ra * 15,
    moonDec: moon.dec,
    phaseAngle: Illumination(Body.Moon, time).phase_angle,
  }
}

// The Sun and Moon every few minutes, from noon on the chosen date to the next.
export function nightSamples({ lat, lon, alt_m = 0 }, date) {
  const observer = new Observer(lat, lon, alt_m)
  const start = new Date(`${date}T12:00:00`)
  return Array.from({ length: (24 * 60) / STEP_MIN + 1 }, (_, i) =>
    skySample(observer, new Date(start.getTime() + i * STEP_MIN * 60000)))
}

// Whether a time falls in the chosen imaging hours ("HH:MM", may pass
// midnight). A blank end of the range leaves that end open.
export function inWindow(time, { start, end } = {}) {
  const minutes = (text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3))
  // Count from noon, so that one night runs in order.
  const fromNoon = (m) => (m + 720) % 1440
  const t = fromNoon(time.getHours() * 60 + time.getMinutes())
  return (!start || t >= fromNoon(minutes(start))) && (!end || t < fromNoon(minutes(end)))
}

export function summariseNight(samples) {
  const dark = samples.filter((s) => s.sunAlt <= DARK_SUN_DEG)
  const night = samples.filter((s) => s.sunAlt < 0)
  const mid = dark[Math.floor(dark.length / 2)] || samples[samples.length / 2 | 0]
  const change = (up) => night.find((s, i) => i && (night[i - 1].moonAlt > 0) !== up && (s.moonAlt > 0) === up)?.time
  return {
    darkStart: dark[0]?.time,
    darkEnd: dark[dark.length - 1]?.time,
    darkHours: (dark.length * STEP_MIN) / 60,
    moonlessHours: (dark.filter((s) => s.moonAlt <= 0).length * STEP_MIN) / 60,
    moonPercent: Math.round((100 * (1 + Math.cos(mid.phaseAngle * DEG))) / 2),
    moonWaxing: MoonPhase(mid.time) < 180,
    moonrise: change(true),
    moonset: change(false),
  }
}

// Objects too low from here for the altitude limit are judged from this height,
// if asked for.
export const LOW_ALT = 10
const MESSIER = CATALOG.filter((e) => /^M\d+$/.test(e.name))

// The height of something ten minutes either side of its highest: below the
// limit, it cannot be up for long enough on any date.
const bestHeight = (lat, dec) => Math.asin(Math.sin(lat * DEG) * Math.sin(dec * DEG) +
  Math.cos(lat * DEG) * Math.cos(dec * DEG) * Math.cos(2.5 * DEG)) / DEG

// Whether any of these nights has dark sky in the chosen hours.
export const anyDark = (nights, window) =>
  nights.some((n) => n.samples.some((s) => s.sunAlt <= DARK_SUN_DEG && inWindow(s.time, window)))

// Messier's objects that are in the sky on these nights but not in `listed`.
// low: they never get usefully above the altitude limit from this latitude,
// whatever the date. other: high enough, so left out for want of brightness.
export function leftOut({ nights, listed, targets, lat, minAlt, window }) {
  const low = [], other = []
  for (const entry of MESSIER) {
    if (listed.has(entry.name)) continue
    const target = lookupTarget(entry.name, targets)
    const isLow = minAlt > LOW_ALT && bestHeight(lat, target.dec_deg) < minAlt
    const floor = isLow ? LOW_ALT : minAlt
    const up = nights.some((night) => night.samples.filter((s) => s.sunAlt <= DARK_SUN_DEG && inWindow(s.time, window) &&
      Horizon(s.time, s.observer, target.ra_deg / 15, target.dec_deg, 'normal').altitude >= floor).length >= 3) // half an hour
    if (up) (isLow ? low : other).push(entry)
  }
  return { low, other }
}

// How one object stands on a night: its highest point at any hour, its highest
// in the dark hours chosen, and how long it is above a height in them.
export function nightFacts({ ra_deg, dec_deg }, samples, window, minAlt, sunBelow = DARK_SUN_DEG) {
  const height = (s) => Horizon(s.time, s.observer, ra_deg / 15, dec_deg, 'normal').altitude
  const dark = samples.filter((s) => s.sunAlt <= sunBelow && inWindow(s.time, window))
  const top = (list) => list.reduce((best, s) => (height(s) > best.alt ? { alt: height(s), time: s.time } : best),
    { alt: -90, time: list[0]?.time ?? null })
  const whole = top(samples), night = dark.length ? top(dark) : null
  return {
    maxAlt: samples.length ? whole.alt : null,
    maxTime: samples.length ? whole.time : null,
    darkAlt: night ? night.alt : null,
    darkTime: night ? night.time : null,
    darkHours: (dark.filter((s) => height(s) >= minAlt).length * STEP_MIN) / 60,
  }
}

// Why an object cannot be planned on a night, from nightFacts, or null when it
// is up high enough for long enough and the page's own rule is the reason.
export function missReason({ maxAlt, darkAlt, darkHours }, minAlt) {
  if (maxAlt === null || maxAlt <= 0) return 'it never rises here that night'
  if (darkAlt === null) return 'there are no dark hours in your session times that night'
  if (darkAlt <= 0) return 'it is up only in daylight that night'
  if (darkAlt < minAlt) return `it reaches only ${Math.round(darkAlt)}° in the dark, below your ${minAlt}° limit`
  if (darkHours < 0.5) return `it is above ${minAlt}° for less than half an hour of your dark time`
  return null
}

// What a name from an address stands for: the catalogue object, the name the
// ranking gives it, and its planner entry. Null when no object is known by it.
export function askedEntry(query, targets) {
  let target = null
  try { target = lookupTarget(query, targets) } catch { return null }
  if (!target) return null
  const entry = entryFor(target, targets)
  return { target, entry, name: entry ? entry.name : target.name }
}

// OpenNGC types, for objects the list above does not have. Line strengths are
// typical of the type, not measured for the object.
const BY_TYPE = {
  galaxy: ['galaxy'], 'galaxy pair': ['galaxy'], 'galaxy triplet': ['galaxy'], 'galaxy group': ['galaxy'],
  'open cluster': ['open'], 'stellar association': ['open'], 'globular cluster': ['globular'],
  'planetary nebula': ['planetary', [3, 3, 1]], 'supernova remnant': ['remnant', [3, 3, 2]],
  'HII region': ['emission', [3, 1, 1]], 'emission nebula': ['emission', [3, 1, 1]],
  'cluster + nebula': ['emission', [3, 1, 1]], nebula: ['emission', [2, 1, 1]],
  'reflection nebula': ['reflection'], 'dark nebula': ['dark'],
}

// The planner's entry for a catalogue object: its own if listed, else one from
// its type. Null for stars and other things with no imaging rule of thumb.
export function entryFor(target, targets) {
  const listed = CATALOG.find((e) => lookupTarget(e.name, targets).name === target.name)
  if (listed) return { ...listed, guessed: false }
  const [kind, lines = [0, 0, 0]] = BY_TYPE[target.type] || []
  return kind ? { name: target.name, kind, lines, tier: 'rare', guessed: true } : null
}

// Objects beyond the planner's list that a search names, plus the one chosen.
// unsupported: matches, such as stars, that there is no rule of thumb for.
export function searchEntries(query, selected, targets) {
  const text = query.trim()
  // A bare number is taken as an NGC or IC number.
  const found = text.length < 2 ? [] : /^\d+$/.test(text)
    ? ['NGC', 'IC'].flatMap((p) => matchTargets(p + text, targets, 4))
    : matchTargets(text, targets, 8)
  if (selected) found.push(...targets.filter((t) => t.name === selected))
  const entries = new Map(), unsupported = []
  for (const target of found) {
    const entry = entryFor(target, targets)
    if (!entry) unsupported.push(target)
    else if (entry.guessed) entries.set(entry.name, { ...entry, tier: 'search', searched: true })
  }
  return { entries: [...entries.values()], unsupported }
}

// How many times longer the same picture takes under sky a than under sky b.
export function speedup(sqmHome, sqmThere, kind, filter) {
  const natural = nanolambert(NATURAL_SQM)
  const kept = (sqm) => (1 / (1 + (FILTERS[filter].pass * Math.max(0, nanolambert(sqm) - natural)) / natural)) ** KINDS[kind].faint
  return kept(sqmThere) / kept(sqmHome)
}

// How well the object's size suits the frame.
function framing(size, frame) {
  if (!frame || !size) return { factor: 1, text: 'size unknown' }
  const short = Math.min(frame.width_deg, frame.height_deg) * 60
  const ratio = size / short
  const pct = `${Math.round(ratio * 100)}% of the frame's short side`
  if (ratio > 1) return { factor: Math.max(0.35, 1 / ratio), text: `needs a mosaic (${pct})` }
  if (ratio < 0.1) return { factor: Math.max(0.25, ratio / 0.1), text: `very small in this frame (${pct})` }
  return { factor: 1, text: `fills ${pct}` }
}

export function rankTargets({ samples, targets, sqm, cameraType, filters, frame, fRatio, minAlt, readNoise = 1.5, window, extraLines, maxSub, wellE, seeingArcsec, clipMag, entries = CATALOG }) {
  const natural = nanolambert(NATURAL_SQM)
  const pollution = Math.max(0, nanolambert(sqm) - natural)
  const available = CAMERA_FILTERS[cameraType].filter((f) => filters.includes(f))
  const dark = samples.filter((s) => s.sunAlt <= DARK_SUN_DEG && inWindow(s.time, window))

  return entries.flatMap((entry) => {
    const target = lookupTarget(entry.name, targets)
    const kind = KINDS[entry.kind]
    const usable = dark.map((s) => {
      const alt = Horizon(s.time, s.observer, target.ra_deg / 15, target.dec_deg, 'normal').altitude
      const separation = separationDeg(target.ra_deg, target.dec_deg, s.moonRa, s.moonDec)
      return { s, alt, separation, moon: moonlight(s.phaseAngle, s.moonAlt, alt, separation) }
    }).filter((p) => p.alt >= minAlt)
    if (usable.length < 3) return [] // under half an hour

    // Share of each kind of light a filter keeps at each step.
    const qualityOf = (filter) => usable.map((p) => {
      const excess = (filter.pass * (pollution + filter.moon * p.moon)) / natural
      return (1 / (1 + excess)) ** kind.faint
    })
    const results = available.flatMap((key) => {
      const filter = FILTERS[key]
      const signal = filter.lines ? Math.max(...filter.lines.map((i) => entry.lines[i])) / 3 : kind.broad
      if (!signal) return []
      const quality = qualityOf(filter)
      const hours = usable.reduce((sum, p, i) =>
        sum + (STEP_MIN / 60) * quality[i] * signal * Math.sqrt(Math.sin(p.alt * DEG)), 0)
      return [{ key, label: filter.label, hours, quality, signal, filter }]
    }).sort((a, b) => b.hours - a.hours)
    if (!results.length) return []

    const best = results[0]
    const size = entry.size || target.major_axis_arcmin
    const fit = framing(size, frame)
    // Light grasp. The score follows the gain in signal-to-noise (aperture), not
    // in time (aperture squared), so large telescopes do not all score 100.
    const aperture = frame?.effective_focal_mm
      ? apertureMm({ focalMm: frame.effective_focal_mm, fRatio: fRatio || ASSUMED_F }) : REF_APERTURE_MM
    const grasp = Math.max(0.5, Math.min(3, aperture / REF_APERTURE_MM))
    const score = Math.round(100 * (1 - Math.exp(-best.hours * grasp / 2.5)) * fit.factor)
    if (score < 5 && !entry.searched) return [] // a searched object is shown however poor

    let good = results.filter((r) => r.hours >= 0.6 * best.hours)
    // A narrowband picture wants every line worth having. Faint ones go last,
    // so a short session drops them first.
    let weak = []
    const top3 = Math.max(...entry.lines)
    if (top3 && good.some((r) => FILTERS[r.key].lines)) {
      const level = (key) => LINE_LEVEL[Math.max(...FILTERS[key].lines.map((i) => entry.lines[i]))] / LINE_LEVEL[top3]
      const narrow = available.filter((k) => FILTERS[k].lines)
      weak = narrow.filter((k) => level(k) < WEAK_LINE).map((k) => ({ key: k, label: FILTERS[k].label,
        percent: Math.round(100 * level(k)), on: Boolean(extraLines?.[entry.name]?.includes(k)) }))
      const skip = new Set(weak.map((w) => w.key))
      good = [...good.filter((r) => !skip.has(r.key)),
        ...results.filter((r) => FILTERS[r.key].lines && !good.includes(r) && !skip.has(r.key)),
        ...weak.filter((w) => w.on).map((w) => ({ key: w.key, label: w.label, quality: qualityOf(FILTERS[w.key]) }))]
    }
    // Filters that suffer while the Moon is up but are fine once it is down.
    const waits = results.filter((r) => {
      const mean = (up) => {
        const q = r.quality.filter((_, i) => (usable[i].s.moonAlt > 0) === up)
        return q.length >= 3 ? q.reduce((a, b) => a + b, 0) / q.length : null
      }
      const [lit, moonless] = [mean(true), mean(false)]
      return lit !== null && moonless !== null && lit < 0.7 * moonless
    })
    const top = usable.reduce((a, b) => (b.alt > a.alt ? b : a))
    const moonUp = usable.filter((p) => p.s.moonAlt > 0)
    const curve = samples.filter((s) => s.sunAlt < 0).map((s) => ({
      alt: Horizon(s.time, s.observer, target.ra_deg / 15, target.dec_deg, 'normal').altitude,
      moon: s.moonAlt,
    }))
    const optics = frame?.scale_arcsec_px && { scale: frame.scale_arcsec_px, focalMm: frame.effective_focal_mm,
      fRatio: fRatio || ASSUMED_F, readNoise, maxSub, wellE, seeingArcsec,
      clipMag: Number(clipMag) || undefined }
    const steps = usable.map((p) => ({ time: p.s.time, moonUp: p.s.moonAlt > 0, sky: natural + pollution + p.moon }))
    const plan = optics ? imagingPlan({
      kind: entry.kind,
      stepMin: STEP_MIN,
      filters: good.map((r) => r.key),
      // Narrowband gives stars false colour, so add true-colour star frames.
      starFilter: good.every((r) => FILTERS[r.key].lines) ? ['RGB', 'colour'].find((k) => available.includes(k)) : null,
      quality: Object.fromEntries(good.map((r) => [r.key, r.quality.reduce((a, b) => a + b, 0) / r.quality.length])),
      samples: steps,
      optics,
    }) : null
    // useful hours = time x light pollution x moonlight x altitude x signal
    const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length
    const moonless = usable.map((p) => (1 / (1 + (best.filter.pass * pollution) / natural)) ** kind.faint)
    const time = (usable.length * STEP_MIN) / 60
    const parts = {
      filter: best.label, time, signal: best.signal,
      pollution: mean(moonless), moon: mean(best.quality) / mean(moonless),
      altitude: best.hours / (time * mean(best.quality) * best.signal),
      hours: best.hours, aperture, grasp, points: 100 * (1 - Math.exp(-best.hours * grasp / 2.5)), framing: fit.factor,
    }
    return [{
      plan, weak, parts,
      project: plan && { filters: good.map((r) => r.key), wantedHours: plan.wantedHours, steps, base: natural + pollution, optics },
      curve, size, ra: target.ra_deg, dec: target.dec_deg,
      name: entry.name, label: target.label, tier: entry.tier, kind: kind.label, group: groupOf(entry.kind), score,
      filters: good.map((r) => r.label),
      waitFor: waits.map((r) => r.label),
      start: usable[0].s.time,
      end: usable[usable.length - 1].s.time,
      hours: (usable.length * STEP_MIN) / 60,
      maxAlt: top.alt,
      moonSeparation: moonUp.length ? Math.min(...moonUp.map((p) => p.separation)) : null,
      framing: fit.text,
    }]
  }).sort((a, b) => b.score - a.score)
}
