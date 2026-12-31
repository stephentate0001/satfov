// The observer's sky for the charts: heights, directions, the zenith and horizon.
import { Body, Equator, Illumination, MakeTime, Observer, RotateVector, Rotation_EQJ_HOR, Rotation_HOR_EQJ, Vector } from 'astronomy-engine'
import { nightSamples } from './planner.js'

const RAD = Math.PI / 180
export const PLANETS = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune']
const DIRECTIONS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']

export const compass = (az) => DIRECTIONS[Math.round(az / 45) % 8]
const observerAt = ({ lat, lon, alt_m = 0 }) => new Observer(lat, lon, alt_m)

// Height and azimuth (north through east) of a J2000 position, without refraction.
// astronomy-engine's horizontal axes are north, west and up.
export function altAz(where, ms, ra, dec) {
  const time = MakeTime(new Date(ms))
  const v = new Vector(Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.cos(dec * RAD) * Math.sin(ra * RAD), Math.sin(dec * RAD), time)
  const h = RotateVector(Rotation_EQJ_HOR(time, observerAt(where)), v)
  return { alt: Math.asin(Math.max(-1, Math.min(1, h.z))) / RAD, az: (Math.atan2(-h.y, h.x) / RAD + 360) % 360 }
}

// The J2000 position [ra, dec] seen at a height and azimuth.
export function skyAt(where, ms, alt, az) {
  const time = MakeTime(new Date(ms))
  const v = new Vector(Math.cos(alt * RAD) * Math.cos(az * RAD), -Math.cos(alt * RAD) * Math.sin(az * RAD), Math.sin(alt * RAD), time)
  const q = RotateVector(Rotation_HOR_EQJ(time, observerAt(where)), v)
  return [(Math.atan2(q.y, q.x) / RAD + 360) % 360, Math.asin(Math.max(-1, Math.min(1, q.z))) / RAD]
}

export const zenith = (where, ms) => skyAt(where, ms, 90, 0)
export const horizonLine = (where, ms) => Array.from({ length: 361 }, (_, az) => skyAt(where, ms, 0, az))

// The date whose night a moment belongs to: nights are counted from noon.
export function nightOf(ms) {
  const d = new Date(ms - 12 * 3600000)
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

// When in that night the object stands highest in a dark sky.
export function bestTime(where, ms, ra, dec) {
  const samples = nightSamples(where, nightOf(ms))
  const dark = samples.filter((s) => s.sunAlt <= -12)
  const height = (s) => altAz(where, s.time.getTime(), ra, dec).alt
  return (dark.length ? dark : samples).reduce((a, b) => (height(b) > height(a) ? b : a)).time.getTime()
}

// Where a planet is at a moment, J2000.
export function planetAt(name, ms, where) {
  const time = new Date(ms)
  const at = Equator(Body[name], time, observerAt(where || { lat: 0, lon: 0 }), false, true)
  return { name, label: name, type: 'planet', ra_deg: at.ra * 15, dec_deg: at.dec, v_mag: Illumination(Body[name], time).mag }
}
