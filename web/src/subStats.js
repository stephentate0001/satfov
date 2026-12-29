// Measures the background and noise of a raw frame, and compares a sub with a
// dark or bias frame. Noise comes from the difference between neighbouring
// pixels, so nebulae, gradients and vignetting largely cancel.

const SAMPLES = 600000
const CLIPPED = 64200 // about 98% of the 16-bit range

// The pixels to use: all of them for mono, or one colour of a Bayer mosaic.
function planes(pattern) {
  if (!pattern) return [{ step: 1, x: 0, y: 0 }]
  const cells = [...pattern].map((c, i) => ({ colour: c, step: 2, x: i % 2, y: i >> 1 }))
  return ['G', 'R', 'B'].map((c) => cells.find((p) => p.colour === c)).filter(Boolean)
}

// Cameras with 12 or 14 bits store their counts multiplied up to fill 16.
function stepOf(data) {
  let step = 0
  for (let i = 0; i < data.length && step !== 1; i += 101) {
    let v = data[i] === 65535 ? 0 : data[i]
    while (v) [step, v] = [v, step % v]
  }
  return step || 1
}

function measurePlane({ data, width, height }, { step, x, y }, unit) {
  const columns = Math.floor((width - x) / step), rows = Math.floor((height - y) / step)
  const every = Math.max(1, Math.floor(Math.sqrt((columns * rows) / SAMPLES)))
  const histogram = new Uint32Array(65536)
  const differences = new Uint32Array(Math.floor(65535 / unit) + 2)
  let count = 0
  for (let r = 0; r < rows; r += every) {
    const line = (y + r * step) * width + x
    for (let c = 0; c + 1 < columns; c += every) {
      const value = data[line + c * step]
      histogram[value]++
      differences[Math.round(Math.abs(data[line + (c + 1) * step] - value) / unit)]++
      count++
    }
  }
  let median = 0
  for (let seen = 0; median < 65535; median++) {
    seen += histogram[median]
    if (seen >= count / 2) break
  }
  // The middle size of the differences, which stars and hot pixels hardly move.
  // Each bin is one step wide, so place the median within its bin.
  let k = 0, below = 0
  while (below + differences[k] < count / 2) below += differences[k++]
  const low = Math.max(0, k - 0.5), high = k + 0.5
  const middle = (low + ((count / 2 - below) / differences[k]) * (high - low)) * unit
  // For Gaussian noise the median size is 0.6745 standard deviations.
  return { median, noise: middle / 0.6745 / Math.SQRT2 }
}

export function measure(frame, bayerPattern) {
  let clipped = 0, zeros = 0
  for (const v of frame.data) {
    if (v >= CLIPPED) clipped++
    else if (v === 0) zeros++
  }
  const unit = stepOf(frame.data)
  return {
    planes: planes(bayerPattern).map((p) => ({ colour: p.colour || 'mono', ...measurePlane(frame, p, unit) })),
    clipped: clipped / frame.data.length,
    zeros: zeros / frame.data.length,
    step: unit,
  }
}

// Reasons the dark or bias frame does not belong with this sub.
export function mismatches(sub, dark) {
  const out = []
  if (dark.width !== sub.width || dark.height !== sub.height) out.push('image size')
  for (const [key, label] of [['camera', 'camera'], ['gain', 'gain'], ['offset', 'offset']]) {
    if (sub[key] !== '' && dark[key] !== '' && sub[key] !== dark[key]) out.push(label)
  }
  return out
}

// base: what the frame would read with no sky, {level, noise} in ADU.
// egain: electrons per ADU if known, else it is worked out from the noise.
export function compare(plane, base, egain) {
  const signal = plane.median - base.level
  const skyVariance = plane.noise ** 2 - base.noise ** 2
  // Sky noise squared over read noise squared. It needs no camera figures.
  const ratio = base.noise > 0 ? Math.max(0, skyVariance) / base.noise ** 2 : null
  // Too little sky noise makes this estimate unreliable.
  const measured = signal > 0 && ratio > 0.5 ? signal / skyVariance : null
  const gain = egain || measured
  return { signal, ratio, egain: gain, egainMeasured: !egain && Boolean(measured),
    electrons: gain && signal > 0 ? signal * gain : null,
    readNoise: gain ? base.noise * gain : null }
}
