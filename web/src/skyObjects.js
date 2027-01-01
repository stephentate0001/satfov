// What the Sky Explorer draws besides stars: the deep-sky objects, and the Sun,
// Moon and planets.
import { Body, Equator, GeoVector, Illumination, MakeTime, MoonPhase, Observer } from 'astronomy-engine'
import { SYMBOLS } from './chartSymbols.js'
import { j2000, raDec } from './skyView.js'
import { CATALOG } from './tonightCatalog.js'

const RAD = Math.PI / 180
const NEBULAE = ['nebula', 'HII region', 'emission nebula', 'reflection nebula', 'supernova remnant', 'cluster + nebula', 'dark nebula']
const key = (name) => name.toUpperCase().replace(/[\s_]+/g, '')
// The catalogues that can be switched off on their own. An OpenNGC object that
// merely carries an LBN cross-identifier is not one of these: its own name says.
const catalogue = (name) => (name.startsWith('Sh2-') ? 'sharpless' : name.startsWith('LBN') ? 'lbn' : null)

// The deep-sky objects that can be drawn. Messier objects count whatever their type.
export function skyObjects(targets) {
  const listed = new Map(CATALOG.map((e) => [key(e.name), e]))
  return targets.flatMap((target) => {
    const shape = SYMBOLS[target.type]?.[0] ?? (target.messier ? 'open' : null)
    if (!shape || target.type === 'planet') return []
    const entry = target.keys.map((k) => listed.get(k)).find(Boolean)
    const { ra_deg: ra, dec_deg: dec } = target
    // Where its long axis points: position angle runs from north through east.
    const pa = (target.pos_angle ?? 90) * RAD, a = ra * RAD, d = dec * RAD
    const north = [-Math.sin(d) * Math.cos(a), -Math.sin(d) * Math.sin(a), Math.cos(d)]
    const east = [-Math.sin(a), Math.cos(a), 0]
    // The target pages' sizes are for framing a picture: used only where OpenNGC has none.
    const size = target.major_axis_arcmin || entry?.size || 0
    const narrow = target.major_axis_arcmin && target.minor_axis_arcmin ? target.minor_axis_arcmin / target.major_axis_arcmin : null
    return [{
      target, name: target.name, shape, at: j2000(ra, dec), axis: north.map((v, i) => v * Math.cos(pa) + east[i] * Math.sin(pa)),
      messier: target.messier, listed: Boolean(entry), mag: target.v_mag ?? target.b_mag ?? null, size,
      catalogue: catalogue(target.name),
      minor: narrow === null ? null : size * narrow, nebula: NEBULAE.includes(target.type),
      short: target.messier ? `M${target.messier}` : target.label.split(' (')[0],
    }]
  })
}

export const BODIES = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune']
const RADIUS_KM = { Sun: 695700, Moon: 1737.4, Mercury: 2440, Venus: 6052, Mars: 3390, Jupiter: 69911, Saturn: 58232, Uranus: 25362, Neptune: 24622 }
const AU_KM = 149597871

// The Sun, Moon and planets at a moment: J2000, as seen from the place, or from
// the Earth's centre without one. radius is the disc's, in radians.
export function skyBodies(where, ms) {
  const time = MakeTime(new Date(ms))
  const observer = where && new Observer(where.lat, where.lon, where.alt_m || 0)
  return BODIES.map((name) => {
    let ra, dec, distance
    if (observer) {
      const seen = Equator(Body[name], time, observer, false, true)
      ;[ra, dec, distance] = [seen.ra * 15, seen.dec, seen.dist]
    } else {
      const v = GeoVector(Body[name], time, true)
      distance = Math.hypot(v.x, v.y, v.z)
      ;({ ra, dec } = raDec([v.x / distance, v.y / distance, v.z / distance]))
    }
    const light = Illumination(Body[name], time)
    return {
      name, ra, dec, at: j2000(ra, dec), mag: light.mag, distance, lit: light.phase_fraction,
      radius: Math.asin(RADIUS_KM[name] / (distance * AU_KM)),
      // 0 new, 90 first quarter, 180 full.
      ...(name === 'Moon' && { phase: MoonPhase(time) }),
    }
  })
}
