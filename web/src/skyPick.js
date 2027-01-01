// What is under the pointer in the Sky Explorer.
import { BEHIND, starMatrix } from './skyView.js'

// How near, in pixels, the pointer must be.
export const REACH = 20

// Where things overlap, the nearest wins, after a head start by importance.
const HEAD_START = { body: 14, object: 5 }
const starHeadStart = (mag) => (mag < 1.5 ? 10 : mag < 3.5 ? 6 : 0)

// How far the pointer is from a symbol of radius r, d from its middle. Anywhere
// on a small one counts as on it. Inside a large one a star can still be picked.
export function distanceTo(d, r) {
  if (d <= Math.min(r, 14)) return 0
  if (d <= r) return 12
  return d - r + (r > 14 ? 12 : 0)
}

// marks: what was drawn besides stars, [{kind, item, x, y, r, strength}].
// files: the star layers drawn, and limit their faintest. ground: whether the
// horizon hides what is below it. Returns null where there is nothing.
export function pick(x, y, { cam, frame, files, limit, marks, ground }) {
  let found = null, best = Infinity
  for (const mark of marks) {
    const d = distanceTo(Math.hypot(mark.x - x, mark.y - y), mark.r)
    const score = d - HEAD_START[mark.kind]
    if (d <= REACH && mark.strength >= 0.5 && !mark.hidden && score < best) [found, best] = [mark, score]
  }
  const m = starMatrix(cam, frame)
  for (const { xyz, mag, colour, above } of files) {
    // A star at the very limit is too faint to point at.
    for (let i = 0; i < mag.length && mag[i] < limit - 0.2; i++) {
      if (mag[i] <= above) continue
      const a = xyz[3 * i], b = xyz[3 * i + 1], c = xyz[3 * i + 2]
      const f = m[6] * a + m[7] * b + m[8] * c
      if (f < BEHIND) continue
      const k = (2 / (1 + f)) * cam.scale
      const px = cam.cx + k * (m[0] * a + m[1] * b + m[2] * c)
      if (Math.abs(px - x) > REACH) continue
      const py = cam.cy - k * (m[3] * a + m[4] * b + m[5] * c)
      const d = Math.hypot(px - x, py - y)
      if (d > REACH || (ground && frame[6] * a + frame[7] * b + frame[8] * c < 0)) continue
      const score = d - starHeadStart(mag[i])
      if (score < best) [found, best] = [{ kind: 'star', x: px, y: py, r: 4, item: { at: [a, b, c], mag: mag[i], colour: colour?.[i] } }, score]
    }
  }
  return found
}
