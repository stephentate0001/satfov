// Where things go on a chart: a stereographic projection, north up and east to
// the left, and the sky arithmetic that goes with it.
const RAD = Math.PI / 180

// scale is page units per degree at the centre, which is drawn at (cx, cy).
// up is the position angle (north through east) that points up the page, and
// mirror puts east on the right, as a star diagonal does.
// project gives [x, y], or null for the far side of the sky; unproject reverses it.
export function projector({ ra, dec, scale, cx, cy, up = 0, mirror = false }) {
  const s0 = Math.sin(dec * RAD)
  const c0 = Math.cos(dec * RAD)
  const cu = Math.cos(up * RAD), su = Math.sin(up * RAD)
  const unit = scale / RAD
  const side = mirror ? 1 : -1
  const onPage = (east, north) => [cx + side * unit * (east * cu - north * su), cy - unit * (east * su + north * cu)]
  return {
    // As project, but never fails: what is more than FAR degrees from the centre
    // is drawn in to a circle. The third value says that it was.
    wrapped(a, d) {
      const s = Math.sin(d * RAD), c = Math.cos(d * RAD), da = (a - ra) * RAD
      const cos = s0 * s + c0 * c * Math.cos(da)
      const bearing = Math.atan2(c * Math.sin(da), c0 * s - s0 * c * Math.cos(da))
      const far = cos < Math.cos(FAR * RAD)
      const rho = far ? 2 * Math.tan((FAR / 2) * RAD) : 2 * Math.tan(Math.acos(Math.min(1, cos)) / 2)
      return [...onPage(rho * Math.sin(bearing), rho * Math.cos(bearing)), far]
    },
    project(a, d) {
      const s = Math.sin(d * RAD), c = Math.cos(d * RAD), da = (a - ra) * RAD
      const cos = s0 * s + c0 * c * Math.cos(da)
      if (cos < -0.5) return null
      const k = 2 / (1 + cos)
      const east = k * c * Math.sin(da), north = k * (c0 * s - s0 * c * Math.cos(da))
      return onPage(east, north)
    },
    unproject(x, y) {
      const across = (side * (x - cx)) / unit, upward = (cy - y) / unit
      const east = across * cu + upward * su, north = upward * cu - across * su
      const rho = Math.hypot(east, north)
      if (!rho) return [ra, dec]
      const c = 2 * Math.atan(rho / 2)
      const d = Math.asin(Math.cos(c) * s0 + (north * Math.sin(c) * c0) / rho)
      const da = Math.atan2(east * Math.sin(c), rho * c0 * Math.cos(c) - north * s0 * Math.sin(c))
      return [(ra + da / RAD + 360) % 360, d / RAD]
    },
  }
}

const FAR = 150
// The poles of the Galaxy, well clear of the Milky Way.
const GALACTIC_POLES = [[192.859, 27.128], [12.859, -27.128]]

// Whether a point is inside a closed line on the page.
export function inside([x, y], ring) {
  let odd = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j]
    if ((yi > y) !== (yj > y) && x < xj + ((xi - xj) * (y - yj)) / (yi - yj)) odd = !odd
  }
  return odd
}

// A region of the Milky Way on a chart: its outlines on the page, and whether the
// shading must be turned inside out. A point is in the region if it is inside an
// odd number of the outlines, or an even number when turned.
export function skyRegion(rings, view) {
  const { wrapped } = projector(view)
  const shapes = rings.map((ring) => {
    const points = ring.map(([a, d]) => wrapped(a, d))
    return points.flatMap((p, i) => {
      const q = points[(i + 1) % points.length]
      if (!p[2] && !q[2]) return [p]
      // Go round the circle rather than across it.
      const from = Math.atan2(p[1] - view.cy, p[0] - view.cx)
      let turn = Math.atan2(q[1] - view.cy, q[0] - view.cx) - from
      turn = Math.atan2(Math.sin(turn), Math.cos(turn))
      const r = Math.hypot(p[0] - view.cx, p[1] - view.cy), r2 = Math.hypot(q[0] - view.cx, q[1] - view.cy)
      const steps = Math.max(1, Math.ceil(Math.abs(turn) / 0.1))
      return Array.from({ length: steps }, (_, k) => {
        const angle = from + (turn * k) / steps, radius = r + ((r2 - r) * k) / steps
        return [view.cx + radius * Math.cos(angle), view.cy + radius * Math.sin(angle)]
      })
    })
  })
  const from = (p) => Math.hypot(p[0] - view.cx, p[1] - view.cy)
  const [pole] = GALACTIC_POLES.map((p) => wrapped(...p)).sort((a, b) => from(a) - from(b))
  return { shapes, turned: shapes.filter((ring) => inside(pole, ring)).length % 2 === 1 }
}

// The direction from one point to another, north through east.
export function positionAngle([ra1, dec1], [ra2, dec2]) {
  const da = (ra2 - ra1) * RAD
  return (Math.atan2(Math.sin(da) * Math.cos(dec2 * RAD), Math.cos(dec1 * RAD) * Math.sin(dec2 * RAD) -
    Math.sin(dec1 * RAD) * Math.cos(dec2 * RAD) * Math.cos(da)) / RAD + 360) % 360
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

// The corners of a camera frame on the sky, from its top left going clockwise.
// angle is the position angle of the image's up edge.
export function frameCorners(ra, dec, widthDeg, heightDeg, angle) {
  const centre = vector(ra, dec)
  const east = [-Math.sin(ra * RAD), Math.cos(ra * RAD), 0]
  const north = [-Math.sin(dec * RAD) * Math.cos(ra * RAD), -Math.sin(dec * RAD) * Math.sin(ra * RAD), Math.cos(dec * RAD)]
  const ca = Math.cos(angle * RAD), sa = Math.sin(angle * RAD)
  const up = north.map((v, i) => ca * v + sa * east[i])
  // A sky picture has east on the left, so right of up is west when north is up.
  const right = north.map((v, i) => sa * v - ca * east[i])
  const tx = Math.tan((widthDeg / 2) * RAD), ty = Math.tan((heightDeg / 2) * RAD)
  return [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, y]) => {
    const v = centre.map((c, i) => c + x * tx * right[i] + y * ty * up[i])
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
