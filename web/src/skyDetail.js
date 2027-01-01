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

const clamp = (value) => Math.min(1, Math.max(0, value))

// A figure that slides between [width, value] points, widest first, by the
// logarithm of the width.
function slide(points, width) {
  const i = points.findIndex(([w]) => width >= w)
  if (i === 0) return points[0][1]
  if (i < 0) return points[points.length - 1][1]
  const [[w0, v0], [w1, v1]] = [points[i - 1], points[i]]
  return v0 + ((v1 - v0) * Math.log(w0 / width)) / Math.log(w0 / w1)
}

// For objects on no list: the faintest magnitude and the smallest size (arcmin)
// drawn at a width. From 3.5 degrees down, everything.
const FAINTEST = [[45, 8], [30, 9], [15, 11], [7, 13], [4, 14], [3.5, 99]]
const SMALLEST = [[45, 90], [30, 60], [15, 30], [7, 10], [4, 5], [3.5, 0]]

// How solidly each deep-sky object is drawn at a width: 0 not at all, 1 in full.
// o: {messier, listed, mag (or null), size (arcmin), nebula}
export function objectRule(width) {
  const faintest = slide(FAINTEST, width), smallest = slide(SMALLEST, width)
  const others = clamp((60 - width) / 15)
  const everyShowpiece = clamp((95 - width) / 10)
  return (o) => {
    const mag = o.mag ?? 99
    // Messier objects and those on the target pages: the bright or large ones
    // on the widest views, all of them from 90 degrees.
    if (o.messier || o.listed) return Math.max(everyShowpiece, clamp((7 - mag) * 2), clamp((o.size / 60 - 0.8) * 5))
    if (!others) return 0
    // Nebulae often have no magnitude, and are judged by size.
    const least = o.nebula && o.mag === null ? smallest / 2 : smallest
    const bySize = least ? clamp((o.size / least - 0.8) * 5) : 1
    return others * Math.max(clamp((faintest + 0.5 - mag) * 2), bySize)
  }
}

// Whether an object drawn at this strength is named. The showpieces are named on
// wide views too; other names wait until the view is closer.
export const namesObject = (o, width, strength) => (width < 4 ? strength >= 0.5 : strength >= 1 &&
  (width < 20 || (width < 90 && Boolean(o.messier) && (o.mag !== null && o.mag <= 4.5))))

// What is written by a star at a width: '' for nothing. star: {mag, proper,
// bayer, flam}, with bayer already as a Greek letter.
export function starName({ mag, proper, bayer, flam }, width) {
  if (width >= 90) return mag <= 1.6 ? proper : ''
  if (width >= 45) return mag <= 3 ? proper : ''
  if (width >= 20) return (mag <= 3.5 && proper) || (mag <= 5 ? bayer : '')
  return proper || bayer || (width < 10 ? flam : '')
}

// By the Sun's height: the colour of the sky and the faintest star it lets through.
const SKY = [[8, [70, 128, 190], -1], [0, [52, 90, 142], 2], [-6, [24, 45, 84], 4.5], [-12, [11, 20, 46], 7.5], [-18, [7, 10, 22], 11]]

export function daylight(sunAlt) {
  const i = SKY.findIndex(([alt]) => sunAlt >= alt)
  const [high, low] = i === 0 ? [SKY[0], SKY[0]] : i < 0 ? [SKY[SKY.length - 1], SKY[SKY.length - 1]] : [SKY[i - 1], SKY[i]]
  const part = high === low ? 0 : (high[0] - sunAlt) / (high[0] - low[0])
  const mix = (a, b) => a + (b - a) * part
  return {
    colour: `rgb(${high[1].map((v, k) => Math.round(mix(v, low[1][k]))).join(', ')})`,
    // The faintest star that shows.
    cap: mix(high[2], low[2]),
    // How much of the faint things show: the Milky Way and the deep sky.
    dark: clamp((-5 - sunAlt) / 11),
  }
}
