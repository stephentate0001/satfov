// Where things go on a chart: a stereographic projection, north up and east to
// the left, and the sky arithmetic that goes with it.
const RAD = Math.PI / 180

// scale is page units per degree at the centre, which is drawn at (cx, cy).
// project gives [x, y], or null for the far side of the sky; unproject reverses it.
export function projector({ ra, dec, scale, cx, cy }) {
  const s0 = Math.sin(dec * RAD)
  const c0 = Math.cos(dec * RAD)
  const unit = scale / RAD
  return {
    project(a, d) {
      const s = Math.sin(d * RAD), c = Math.cos(d * RAD), da = (a - ra) * RAD
      const cos = s0 * s + c0 * c * Math.cos(da)
      if (cos < -0.5) return null
      const k = (2 / (1 + cos)) * unit
      return [cx - k * c * Math.sin(da), cy - k * (c0 * s - s0 * c * Math.cos(da))]
    },
    unproject(x, y) {
      const east = (cx - x) / unit, north = (cy - y) / unit
      const rho = Math.hypot(east, north)
      if (!rho) return [ra, dec]
      const c = 2 * Math.atan(rho / 2)
      const d = Math.asin(Math.cos(c) * s0 + (north * Math.sin(c) * c0) / rho)
      const da = Math.atan2(east * Math.sin(c), rho * c0 * Math.cos(c) - north * s0 * Math.sin(c))
      return [(ra + da / RAD + 360) % 360, d / RAD]
    },
  }
}

const vector = (ra, dec) => [Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.cos(dec * RAD) * Math.sin(ra * RAD), Math.sin(dec * RAD)]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

// Points no more than a degree apart along the great circle between two points.
export function along([ra1, dec1], [ra2, dec2]) {
  const a = vector(ra1, dec1), b = vector(ra2, dec2)
  const steps = Math.max(1, Math.ceil(Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) / RAD))
  return Array.from({ length: steps + 1 }, (_, i) => {
    const v = a.map((x, k) => x + ((b[k] - x) * i) / steps)
    return [(Math.atan2(v[1], v[0]) / RAD + 360) % 360, Math.asin(v[2] / Math.hypot(...v)) / RAD]
  })
}

// Which constellation a point is in: going round its outline, the bearing to the
// corners turns through a full circle.
export function constellationAt(bounds, ra, dec) {
  const p = vector(ra, dec)
  const east = [-Math.sin(ra * RAD), Math.cos(ra * RAD), 0]
  const north = [-Math.sin(dec * RAD) * Math.cos(ra * RAD), -Math.sin(dec * RAD) * Math.sin(ra * RAD), Math.cos(dec * RAD)]
  for (const [id, rings] of Object.entries(bounds)) {
    for (const ring of rings) {
      let turn = 0, near = 0, last = null
      for (const [r, d] of [...ring, ring[0]]) {
        const v = vector(r, d)
        const bearing = Math.atan2(dot(v, east), dot(v, north))
        if (last !== null) turn += Math.atan2(Math.sin(bearing - last), Math.cos(bearing - last))
        last = bearing
        near += dot(v, p)
      }
      // The far side of the sky turns a full circle too.
      if (Math.abs(turn) > Math.PI && near > 0) return id
    }
  }
  return null
}

// Stars sorted brightest first, without those all but hidden by a brighter one:
// on paper a close pair is one dot. at: [x, y]; r: the dot's radius.
export const unblended = (dots) => dots.reduce((kept, d) => {
  if (!kept.some((k) => Math.hypot(k.at[0] - d.at[0], k.at[1] - d.at[1]) < k.r)) kept.push(d)
  return kept
}, [])

const first = (steps, ok) => steps.find(ok) ?? steps[steps.length - 1]

// Grid spacing in degrees for a chart this many degrees across.
export const gridSteps = (width, dec) => ({
  dec: first([0.5, 1, 2, 5, 10, 20], (step) => width / step <= 7),
  // Whole minutes of time: a degree is 4 minutes.
  ra: first([1, 2, 4, 5, 10, 20, 30, 60, 120], (min) => width / Math.cos(Math.min(85, Math.abs(dec)) * RAD) / (min / 4) <= 7) / 4,
})

export function formatRa(ra) {
  const tenths = Math.round(((ra % 360) / 15) * 600) % (24 * 600)
  return `${Math.floor(tenths / 600)}h ${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}m`
}

export function formatDec(dec) {
  const minutes = Math.round(Math.abs(dec) * 60)
  return `${dec < 0 ? '−' : '+'}${Math.floor(minutes / 60)}° ${String(minutes % 60).padStart(2, '0')}′`
}
