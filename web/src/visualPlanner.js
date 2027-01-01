// Ranks objects for looking through a telescope, one night at a time.
import { Body, Equator, Horizon, Illumination } from 'astronomy-engine'
import { contrastRatio, FIELD_FACTOR, limitingMagnitude, optics } from './contrast.js'
import { DARK_SUN_DEG, inWindow, moonlight } from './planner.js'
import { lookupTarget } from './staticSearch.js'
import { CATALOG, groupOf } from './tonightCatalog.js'
import { BRIGHTEST_STAR, MAGNITUDE, NEBULA, NOTES, REWARD } from './visualCatalog.js'

const DEG = Math.PI / 180
const STEP_MIN = 10
const EXTINCTION = 0.2 // mag per airmass, visual
export const PLANET_SUN_DEG = -6
// Nebulae show the eye much less than they show a camera, so they rank below
// galaxies and star clusters of the same visibility.
const NEBULA_WEIGHT = 0.75
export const VISUAL_DEFAULTS = { eyepieces: '25/52, 10/52', visualAperture: '', visualFocal: '',
  visualFilter: 'none', experience: 'some', pupil: 7 }

// Shares of [object, sky] light passed. Rules of thumb for how each filter
// treats a nebula whose light the eye sees mostly in OIII, or mostly not.
const NEBULA_FILTERS = {
  UHC: { label: 'UHC filter', keep: (oiii) => [oiii >= 2 ? 0.85 : 0.7, 0.3] },
  OIII: { label: 'OIII filter', keep: (oiii) => [[0.1, 0.35, 0.65, 0.8][oiii], 0.12] },
}

const airmass = (alt) => (1 - 0.96 * Math.cos(alt * DEG) ** 2) ** -0.5
const nanolambert = (mag) => 34.08 * Math.exp(20.7233 - 0.92104 * mag)
const magnitudeSky = (nl) => (20.7233 - Math.log(nl / 34.08)) / 0.92104
const sbFrom = (mag, arcmin2) => mag + 2.5 * Math.log10(arcmin2 * 3600)
const ellipse = (a, b) => (Math.PI / 4) * a * b

// "25/52, 10/82" → [{ focal: 25, afov: 52 }, …]
export function parseEyepieces(text) {
  return String(text).split(/[,;]+/).map((part) => {
    const [focal, afov] = part.split('/').map((v) => Number(v.trim()))
    return focal >= 2 && focal <= 60 ? { focal, afov: afov >= 30 && afov <= 120 ? afov : 52 } : null
  }).filter(Boolean)
}

// The telescope used for looking: its own figures if given, else the imaging one.
export function telescope(setup) {
  const aperture = Number(setup.visualAperture) || Number(setup.aperture_mm)
  const focal = Number(setup.visualFocal) || Number(setup.focal_mm)
  const eyepieces = parseEyepieces(setup.eyepieces ?? VISUAL_DEFAULTS.eyepieces)
  return { aperture, focal, eyepieces, filter: setup.visualFilter || 'none',
    field: FIELD_FACTOR[setup.experience] || FIELD_FACTOR.some, pupil: Number(setup.pupil) || 7 }
}

export function missingVisual(setup) {
  const t = telescope(setup)
  if (!(t.aperture > 0)) return 'Enter your telescope’s aperture.'
  if (!(t.focal > 0)) return 'Enter your telescope’s focal length.'
  if (!t.eyepieces.length) return 'Enter at least one eyepiece, for example 25/52.'
  return ''
}

export const difficulty = (margin) =>
  (margin < 0 ? 'Not visible' : margin < 0.75 ? 'Averted vision' : margin < 1.75 ? 'Clear' : 'Easy')

// The brighter middle of galaxies and globulars is seen before the whole, so
// each is tried both ways: [share of the light, share of the diameter].
const ZONES = { galaxy: [[1, 1], [0.5, 0.35]], globular: [[1, 1], [0.5, 0.3]] }

function parts(entry, target) {
  const nebula = NEBULA[entry.name]
  if (nebula) return { list: [{ mu: nebula[0], area: ellipse(nebula[1], nebula[2]) }], size: Math.max(nebula[1], nebula[2]) }
  const mag = MAGNITUDE[entry.name] ?? (entry.searched ? target.v_mag ?? undefined : undefined)
  const major = entry.size || target.major_axis_arcmin || 5
  if (mag === undefined) return { list: [], size: major }
  const minor = major * Math.min(1, (target.minor_axis_arcmin || target.major_axis_arcmin || 1) / (target.major_axis_arcmin || 1))
  // Very small discs are blurred by the atmosphere to a few arcseconds at least.
  const [a, b] = [Math.max(major, 0.1), Math.max(minor, 0.1)]
  return { list: (ZONES[entry.kind] || [[1, 1]]).map(([light, width]) =>
    ({ mu: sbFrom(mag - 2.5 * Math.log10(light), ellipse(a * width, b * width)), area: ellipse(a * width, b * width) })), size: major }
}

// What each eyepiece shows of one object under a given sky.
function views(entry, object, scope, sky, extinction) {
  return scope.eyepieces.map((eyepiece) => {
    const view = optics({ aperture: scope.aperture, focal: scope.focal, eyepiece: eyepiece.focal, pupil: scope.pupil })
    const trueField = eyepiece.afov / view.power // degrees
    const limit = limitingMagnitude({ sky, view, field: scope.field }) - extinction
    const span = object.size / (trueField * 60)
    const fit = span > 1 ? Math.max(0.75, 1 / Math.sqrt(span)) : 1
    const out = { eyepiece, power: view.power, exit: view.exit, trueField, limit, fit, filter: null }
    if (['open', 'double', 'asterism'].includes(entry.kind) || entry.name === 'M45') {
      // Stars to be seen: how far below the brightest one the view reaches.
      out.margin = (limit - BRIGHTEST_STAR[entry.name] - 1) / 1.5
      return out
    }
    const emission = entry.lines.some(Boolean)
    const options = [null, ...(emission && NEBULA_FILTERS[scope.filter] ? [scope.filter] : [])]
    out.margin = -Infinity
    for (const key of options) {
      const [keepObject, keepSky] = key ? NEBULA_FILTERS[key].keep(entry.lines[1]) : [1, 1]
      for (const p of object.list) {
        const ratio = contrastRatio({ mu: p.mu + extinction, sky, area: p.area, view, field: scope.field, keepObject, keepSky })
        const margin = 2.5 * Math.log10(ratio)
        if (margin > out.margin) { out.margin = margin; out.filter = key && NEBULA_FILTERS[key].label }
      }
    }
    return out
  })
}

// Whether there is a figure to judge an object by: the brightest star of a
// cluster, or a brightness for anything else.
export function canJudge(entry, target) {
  if (['open', 'double', 'asterism'].includes(entry.kind) || entry.name === 'M45') return BRIGHTEST_STAR[entry.name] !== undefined
  return Boolean(NEBULA[entry.name]) || MAGNITUDE[entry.name] !== undefined || target.v_mag != null
}

// The Pleiades are stars to the eye, whatever a camera makes of them.
const seenAs = (entry) => (entry.name === 'M45' ? 'open' : entry.kind)
// The groups in tonightCatalog.js follow what people photograph. Globulars are
// favourites to look at, so here they are all in the first group.
const visualTier = (entry) => (entry.kind === 'globular' && entry.tier !== 'search' ? 'common' : entry.tier)

const visibility = (margin) => 1 - Math.exp(-(margin + 0.3) / 0.9)
const score = ({ margin, fit }, reward, alt) =>
  Math.round(100 * visibility(margin) * (0.5 + reward / 10) * Math.sin(alt * DEG) ** 0.25 * fit)

function pick(list, reward, alt) {
  const marked = list.map((v) => ({ ...v, difficulty: difficulty(v.margin), score: v.margin < 0 ? 0 : score(v, reward, alt) }))
  return { views: marked, best: marked.reduce((a, b) => (b.score > a.score || (b.score === a.score && b.margin > a.margin) ? b : a)) }
}

function result(entry, extra, usable, samples, position) {
  const top = usable.reduce((a, b) => (b.alt > a.alt ? b : a))
  const moonUp = usable.filter((p) => p.s.moonAlt > 0 && p.separation !== null)
  return {
    name: entry.name, tier: entry.tier,
    curve: samples.filter((s) => s.sunAlt < 0).map((s) => ({ alt: position(s).alt, moon: s.moonAlt })),
    start: usable[0].s.time, end: usable[usable.length - 1].s.time, maxAlt: top.alt, bestTime: top.s.time,
    moonSeparation: moonUp.length ? Math.min(...moonUp.map((p) => p.separation)) : null,
    plan: { tonightHours: (usable.length * STEP_MIN) / 60 },
    ...extra,
  }
}

const separationDeg = (ra1, dec1, ra2, dec2) => Math.acos(Math.max(-1, Math.min(1,
  Math.sin(dec1 * DEG) * Math.sin(dec2 * DEG) +
  Math.cos(dec1 * DEG) * Math.cos(dec2 * DEG) * Math.cos((ra1 - ra2) * DEG)))) / DEG

const PLANETS = [
  // body, equatorial radius in km, reward, what to look for
  ['Moon', 1737.4, 5, 'Craters and mountains stand out best along the line between light and dark.'],
  ['Jupiter', 71492, 5, 'Two dark belts and four moons that move from night to night.'],
  ['Saturn', 60268, 5, 'The rings, and Titan beside them.'],
  ['Mars', 3396, 4, 'A small orange disc; polar cap and dark markings near opposition.'],
  ['Venus', 6052, 3, 'A dazzling disc showing phases like the Moon.'],
  ['Mercury', 2440, 2, 'A small phase, low in twilight.'],
  ['Uranus', 25559, 2, 'A tiny blue-green disc.'],
  ['Neptune', 24764, 2, 'A tiny bluish dot.'],
]
const AU_KM = 149597871
// What this page ranks besides the deep sky, in the order it lists them.
export const BODIES = PLANETS.map(([name]) => name)

// Planets and the Moon: how big and how high, not how much contrast.
function planets({ samples, scope, minAlt, window }) {
  const up = samples.filter((s) => s.sunAlt <= PLANET_SUN_DEG && inWindow(s.time, window))
  return PLANETS.flatMap(([name, radius, reward, note]) => {
    const body = Body[name]
    const position = (s) => {
      const eq = Equator(body, s.time, s.observer, true, true)
      return { eq, alt: Horizon(s.time, s.observer, eq.ra, eq.dec, 'normal').altitude }
    }
    const usable = up.map((s) => ({ s, alt: position(s).alt, separation: null }))
      .filter((p) => p.alt >= Math.min(minAlt, name === 'Mercury' ? 5 : 15))
    if (usable.length < 3) return []
    const top = usable.reduce((a, b) => (b.alt > a.alt ? b : a))
    const at = Equator(body, top.s.time, top.s.observer, false, true)
    const light = Illumination(body, top.s.time)
    const arcsec = (2 * Math.atan(radius / (at.dist * AU_KM))) / DEG * 3600
    // Useful power is about twice the aperture in mm, and the air limits it.
    const most = Math.min(2 * scope.aperture, 250)
    const list = scope.eyepieces.map((eyepiece) => {
      const power = scope.focal / eyepiece.focal
      const trueField = eyepiece.afov / power
      const view = optics({ aperture: scope.aperture, focal: scope.focal, eyepiece: eyepiece.focal, pupil: scope.pupil })
      const limit = limitingMagnitude({ sky: 19, view, field: scope.field })
      const whole = name !== 'Moon' || trueField * 3600 >= arcsec
      const detail = Math.min(1, power / Math.min(most, name === 'Moon' ? 80 : 150)) * (power > most ? most / power : 1)
      const margin = light.mag > limit - 0.5 ? -1 : 0.5 + 2.5 * detail * (whole ? 1 : 0.8)
      return { eyepiece, power, exit: scope.aperture / power, trueField, limit, fit: 1, filter: null, margin }
    })
    const chosen = pick(list, reward, top.alt)
    if (!chosen.best.score) return []
    const ra = at.ra * 15
    const moonPhase = name === 'Moon' ? `, ${Math.round(100 * light.phase_fraction)}% lit` : ''
    return [result({ name, tier: 'common' }, {
      label: name, kind: name === 'Moon' ? 'Moon' : 'Planet', planet: true, ra, dec: at.dec,
      size: arcsec / 60, mag: light.mag, sizeText: `${arcsec.toFixed(0)}″ across, magnitude ${light.mag.toFixed(1)}${moonPhase}`,
      note, reward, score: chosen.best.score, ...chosen,
      parts: null,
    }, usable, samples, position)]
  })
}

export function rankVisual({ samples, targets, sqm, setup, minAlt, window, entries }) {
  const scope = telescope(setup)
  const dark = samples.filter((s) => s.sunAlt <= DARK_SUN_DEG && inWindow(s.time, window))
  const deep = (entries || CATALOG).flatMap((entry) => {
    const target = lookupTarget(entry.name, targets)
    const position = (s) => ({ alt: Horizon(s.time, s.observer, target.ra_deg / 15, target.dec_deg, 'normal').altitude })
    const usable = dark.map((s) => {
      const alt = position(s).alt
      const separation = separationDeg(target.ra_deg, target.dec_deg, s.moonRa, s.moonDec)
      // The sky behind the object: light pollution plus moonlight.
      const sky = magnitudeSky(nanolambert(sqm) + moonlight(s.phaseAngle, s.moonAlt, alt, separation))
      return { s, alt, separation, sky }
    }).filter((p) => p.alt >= minAlt)
    if (usable.length < 3) return []

    // The best moment: high up with the darkest sky.
    const quality = (p) => p.sky - 2.5 * EXTINCTION * airmass(p.alt)
    const best = usable.reduce((a, b) => (quality(b) > quality(a) ? b : a))
    const extinction = EXTINCTION * (airmass(best.alt) - 1)
    const object = parts(entry, target)
    // Without a brightness figure there is nothing to judge a searched object by.
    if (entry.searched && (entry.kind === 'open' || !object.list.length)) return []
    const reward = REWARD[entry.name] || 2
    const chosen = pick(views(entry, object, scope, best.sky, extinction), reward, best.alt)
    if (chosen.best.score < 5 && !entry.searched) return []
    const resolves = entry.kind === 'globular' && chosen.views.some((v) => v.limit >= BRIGHTEST_STAR[entry.name] + 1)
    const group = groupOf(seenAs(entry))
    const weight = group === 'nebula' ? NEBULA_WEIGHT : 1
    return [result({ name: entry.name, tier: visualTier(entry) }, {
      label: target.label, kind: KIND[seenAs(entry)], group, ra: target.ra_deg, dec: target.dec_deg, size: object.size,
      mag: MAGNITUDE[entry.name] ?? target.v_mag, estimated: Boolean(NEBULA[entry.name]),
      note: [NOTES[entry.name], resolves && 'Your telescope should resolve some of its stars.'].filter(Boolean).join(' '),
      reward, score: Math.round(chosen.best.score * weight), ...chosen, bestTime: best.s.time,
      parts: { sky: best.sky, altitude: best.alt, mu: NEBULA[entry.name]?.[0] ?? object.list[0]?.mu,
        margin: chosen.best.margin, visibility: visibility(chosen.best.margin), reward: 0.5 + reward / 10,
        height: Math.sin(best.alt * DEG) ** 0.25, fit: chosen.best.fit, weight },
    }, usable, samples, position)]
  })
  return [...(entries ? [] : planets({ samples, scope, minAlt, window })), ...deep].sort((a, b) => b.score - a.score)
}

const KIND = { galaxy: 'Galaxy', reflection: 'Reflection nebula', dark: 'Dark nebula', emission: 'Emission nebula',
  remnant: 'Supernova remnant', planetary: 'Planetary nebula', open: 'Open cluster', globular: 'Globular cluster',
  double: 'Double star', asterism: 'Asterism' }
