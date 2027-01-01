// What the Sky Explorer shows at each zoom. width is the degrees across the longer
// side of the screen, whose size is {w, h} in CSS pixels.

// [width, faintest star magnitude], widest first.
const STARS = [[180, 5], [90, 6], [45, 7.5], [20, 9], [10, 10], [4, 11]]
// There are about this many times more stars for each magnitude deeper.
const PER_MAGNITUDE = 2.7
// The screen shape and longer side the figures above were chosen for.
const SHAPE = 1.6
const SIDE = 1200

// Slides smoothly between the figures, so stars fade in as you zoom. A small or
// squarish screen stops a little brighter, so that it is not crowded.
export function starLimit(width, size) {
  const i = STARS.findIndex(([w]) => width >= w)
  let limit
  if (i === 0) limit = STARS[0][1]
  else if (i < 0) limit = STARS[STARS.length - 1][1]
  else {
    const [[w0, m0], [w1, m1]] = [STARS[i - 1], STARS[i]]
    limit = m0 + ((m1 - m0) * Math.log(w0 / width)) / Math.log(w0 / w1)
  }
  if (!size) return limit
  const over = (ratio) => Math.max(0, Math.log(ratio) / Math.log(PER_MAGNITUDE))
  const squarer = over((SHAPE * Math.min(size.w, size.h)) / Math.max(size.w, size.h))
  const smaller = Math.min(1, over(SIDE / Math.max(size.w, size.h)))
  return limit - squarer - smaller
}

// A star's dot: radius in CSS pixels and how solid it is, or null if too faint.
// Very faint stars dim instead of shrinking, so nothing blinks while zooming.
export function starDot(mag, limit) {
  const above = limit - mag
  if (above <= 0) return null
  const raw = 0.6 + 0.55 * above
  return { r: raw > 4 ? 4 + (raw - 4) * 0.4 : raw, alpha: Math.min(1, 0.15 + 0.85 * above) }
}

// Constellations are named only while the view is wide enough to make them out.
export const namesConstellations = (width) => width >= 15
