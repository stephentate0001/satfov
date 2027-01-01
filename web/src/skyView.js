// The Sky Explorer's camera: which way it looks, and where the sky falls on the
// screen. Stereographic, level with the horizon, zenith up.
//
// Directions are unit vectors. J2000: x towards RA 0, z towards the north pole.
// Local: x east, y north, z up. A view is {az, alt, width}: the direction looked
// at and the degrees across the longer side of the screen, whose size is {w, h}.
import { MakeTime, Observer, RotateVector, Rotation_EQJ_HOR, Vector } from 'astronomy-engine'

const RAD = Math.PI / 180
export const MIN_WIDTH = 1
export const MAX_WIDTH = 290

const clamp = (value, low, high) => Math.min(high, Math.max(low, value))
const wrap = (degrees) => ((degrees % 360) + 360) % 360

export const j2000 = (ra, dec) => [Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.cos(dec * RAD) * Math.sin(ra * RAD), Math.sin(dec * RAD)]
export const localVector = (az, alt) => [Math.cos(alt * RAD) * Math.sin(az * RAD), Math.cos(alt * RAD) * Math.cos(az * RAD), Math.sin(alt * RAD)]
export const azAlt = ([x, y, z]) => ({ az: wrap(Math.atan2(x, y) / RAD), alt: Math.asin(clamp(z, -1, 1)) / RAD })
export const raDec = ([x, y, z]) => ({ ra: wrap(Math.atan2(y, x) / RAD), dec: Math.asin(clamp(z, -1, 1)) / RAD })

// Without a location the sky is drawn north up: the celestial pole stands in for
// the zenith, so az is 360 less the RA and alt is the Dec.
export const EQUATOR_FRAME = [0, -1, 0, 1, 0, 0, 0, 0, 1]

// The 3×3 matrix, row by row, that takes J2000 to local for a place and moment.
export function skyFrame(where, ms) {
  if (!where) return EQUATOR_FRAME
  const time = MakeTime(new Date(ms))
  const turn = Rotation_EQJ_HOR(time, new Observer(where.lat, where.lon, where.alt_m || 0))
  // astronomy-engine's horizontal axes are north, west and up.
  const [a, b, c] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(([x, y, z]) => {
    const h = RotateVector(turn, new Vector(x, y, z, time))
    return [-h.y, h.x, h.z]
  })
  return [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]]
}

export const toLocal = (m, [x, y, z]) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z]
// A turning matrix is undone by its transpose.
export const toJ2000 = (m, [x, y, z]) => [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z]

export function camera({ az, alt, width }, { w, h }) {
  const sa = Math.sin(az * RAD), ca = Math.cos(az * RAD), sh = Math.sin(alt * RAD), ch = Math.cos(alt * RAD)
  return {
    right: [ca, -sa, 0], up: [-sh * sa, -sh * ca, ch], forward: [ch * sa, ch * ca, sh],
    // Pixels for one unit of the projection's plane.
    scale: Math.max(w, h) / (4 * Math.tan((width * RAD) / 4)), cx: w / 2, cy: h / 2, w, h,
  }
}

// The camera's right, up and forward in J2000: one matrix for all the stars.
export function starMatrix(cam, frame) {
  return [cam.right, cam.up, cam.forward].flatMap((axis) => toJ2000(frame, axis))
}

// Behind this the projection runs away to infinity. The widest view stops well short.
export const BEHIND = -0.9

// Where a local direction falls, or null if it is behind the camera.
export function toScreen(cam, [x, y, z]) {
  const f = cam.forward[0] * x + cam.forward[1] * y + cam.forward[2] * z
  if (f < BEHIND) return null
  const k = (2 / (1 + f)) * cam.scale
  return [cam.cx + k * (cam.right[0] * x + cam.right[1] * y), cam.cy - k * (cam.up[0] * x + cam.up[1] * y + cam.up[2] * z)]
}

// A screen point as the camera sees it: right, up and forward.
function ray(cam, px, py) {
  const x = (px - cam.cx) / cam.scale, y = (cam.cy - py) / cam.scale
  const q = 4 + x * x + y * y
  return [(4 * x) / q, (4 * y) / q, (4 - x * x - y * y) / q]
}

// The local direction under a screen point.
export function fromScreen(cam, px, py) {
  const [x, y, z] = ray(cam, px, py)
  return cam.right.map((r, i) => r * x + cam.up[i] * y + cam.forward[i] * z)
}

// The view that puts a local direction under a screen point and stays level, so
// dragging takes hold of the sky. Near the zenith not every point can be
// reached; the view then comes as close as it can.
export function keepUnder(view, size, direction, px, py) {
  const [x, y, z] = ray(camera(view, size), px, py)
  // Height of the direction: y cos(alt) + z sin(alt). Solve that for alt.
  const reach = Math.hypot(y, z)
  let alt = view.alt
  if (reach > 1e-9) {
    const mid = Math.atan2(z, y), spread = Math.acos(clamp(direction[2] / reach, -1, 1))
    const choices = [mid + spread, mid - spread].map((a) => Math.atan2(Math.sin(a), Math.cos(a)) / RAD)
    const outside = (a) => Math.max(0, Math.abs(a) - 90)
    choices.sort((a, b) => outside(a) - outside(b) || Math.abs(a - view.alt) - Math.abs(b - view.alt))
    alt = clamp(choices[0], -90, 90)
  }
  // The level part of the direction is (x, level) turned through the azimuth.
  const level = z * Math.cos(alt * RAD) - y * Math.sin(alt * RAD)
  const az = wrap((Math.atan2(direction[0], direction[1]) - Math.atan2(x, level)) / RAD)
  return { ...view, az, alt }
}

// The widest view for a screen: the whole horizon fits its shorter side, with
// room for the compass points.
export function widestView({ w, h }) {
  const needed = (4 * Math.atan(Math.max(w, h) / (0.9 * Math.min(w, h)))) / RAD
  return clamp(needed, 180, MAX_WIDTH)
}

export const wholeSky = (size) => ({ az: 180, alt: 90, width: widestView(size) })

// Zooms to a new width, keeping what is under (px, py) there.
export function zoomAt(view, size, px, py, width) {
  const held = fromScreen(camera(view, size), px, py)
  return keepUnder({ ...view, width: clamp(width, MIN_WIDTH, widestView(size)) }, size, held, px, py)
}

// How far, in degrees, the corners of the screen are from its middle.
export function cornerRadius(cam) {
  const [, , f] = ray(cam, 0, 0)
  return Math.acos(clamp(f, -1, 1)) / RAD
}
