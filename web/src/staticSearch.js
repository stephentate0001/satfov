// The browser copy of the Python search. Keep it in step with satfov/search.py,
// fields.py, session.py and sun.py; tests/test_static_parity.py compares them.
//
// One difference: the sky is rotated with IAU 1976 precession and GMST, without
// nutation (under 20 arcsec), where Python uses Skyfield's full GCRS rotation.

import * as satellite from 'satellite.js'

const DEG = Math.PI / 180
const ARCSEC = DEG / 3600
const UNIX_EPOCH_JD = 2440587.5
const EARTH_RADIUS_KM = 6378.137
const FLATTENING = 1 / 298.257223563
const EARTH_ROTATION_RAD_S = 7.292115e-5
const AU_KM = 149597870.7
const COARSE_STEP_S = 30
const FINE_STEP_S = 1
const VISIBILITY_STEP_S = 60
const ELEVATION_STEP_S = 300
const SPEED_SAFETY = 1.05
const MARGIN_PAD_KM = 1
const ROOT_TOL_S = 1e-3
const GOLDEN = (Math.sqrt(5) - 1) / 2

// ---- vectors ---------------------------------------------------------------

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a) => {
  const n = Math.hypot(a[0], a[1], a[2])
  return [a[0] / n, a[1] / n, a[2] / n]
}
const acosDeg = (c) => Math.acos(Math.max(-1, Math.min(1, c))) / DEG
const asinDeg = (s) => Math.asin(Math.max(-1, Math.min(1, s))) / DEG

// ---- time and frames -------------------------------------------------------

const julian = (unix) => UNIX_EPOCH_JD + unix / 86400
const gmstAt = (unix) => satellite.gstime(julian(unix))

// Inertial (equator of date) to Earth-fixed.
function toEarthFixed(x, y, z, c, s) {
  return [c * x + s * y, -s * x + c * y, z]
}

// IAU 1976 precession of a J2000 vector to the equator and equinox of date.
function precess(v, unix) {
  const T = (julian(unix) - 2451545) / 36525
  const zeta = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T ** 3) * ARCSEC
  const z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T ** 3) * ARCSEC
  const th = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T ** 3) * ARCSEC
  const [cz, sz, cZ, sZ, ct, st] = [Math.cos(zeta), Math.sin(zeta), Math.cos(z), Math.sin(z), Math.cos(th), Math.sin(th)]
  return [
    (cZ * ct * cz - sZ * sz) * v[0] + (-cZ * ct * sz - sZ * cz) * v[1] - cZ * st * v[2],
    (sZ * ct * cz + cZ * sz) * v[0] + (-sZ * ct * sz + cZ * cz) * v[1] - sZ * st * v[2],
    st * cz * v[0] - st * sz * v[1] + ct * v[2],
  ]
}

function makeObserver({ lat, lon, alt_m: altM = 0 }) {
  const phi = lat * DEG
  const lam = lon * DEG
  const e2 = FLATTENING * (2 - FLATTENING)
  const n = EARTH_RADIUS_KM / Math.sqrt(1 - e2 * Math.sin(phi) ** 2)
  const h = altM / 1000
  return {
    position: [(n + h) * Math.cos(phi) * Math.cos(lam), (n + h) * Math.cos(phi) * Math.sin(lam),
      (n * (1 - e2) + h) * Math.sin(phi)],
    east: [-Math.sin(lam), Math.cos(lam), 0],
    north: [-Math.sin(phi) * Math.cos(lam), -Math.sin(phi) * Math.sin(lam), Math.cos(phi)],
    up: [Math.cos(phi) * Math.cos(lam), Math.cos(phi) * Math.sin(lam), Math.sin(phi)],
  }
}

// Returns time -> {c, s, b, up, side}: Earth rotation and the camera's axes.
function makeFrames(target, startUnix) {
  const ra = target.ra_deg * DEG
  const dec = target.dec_deg * DEG
  const b0 = precess([Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)], startUnix)
  // At a celestial pole "north" is undefined; use RA 0h as up.
  const ref = precess(Math.abs(target.dec_deg) > 89.999 ? [1, 0, 0] : [0, 0, 1], startUnix)
  const k = dot(ref, b0)
  const up0 = unit(sub(ref, [k * b0[0], k * b0[1], k * b0[2]]))
  const side0 = cross(up0, b0) // east
  return (t) => {
    const theta = gmstAt(t)
    const c = Math.cos(theta)
    const s = Math.sin(theta)
    const rot = (v) => toEarthFixed(v[0], v[1], v[2], c, s)
    return { c, s, b: rot(b0), up: rot(up0), side: rot(side0) }
  }
}

// ---- Sun -------------------------------------------------------------------

export function sunPosition(unix) {
  const n = julian(unix) - 2451545
  const g = (357.528 + 0.9856003 * n) * DEG
  const lam = (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * DEG
  const eps = (23.439 - 4e-7 * n) * DEG
  const r = (1.00014 - 0.01671 * Math.cos(g) - 0.00014 * Math.cos(2 * g)) * AU_KM
  const theta = gmstAt(unix)
  return toEarthFixed(r * Math.cos(lam), r * Math.cos(eps) * Math.sin(lam), r * Math.sin(eps) * Math.sin(lam),
    Math.cos(theta), Math.sin(theta))
}

export function isSunlit(r, sun) {
  const toSun = unit(sub(sun, r))
  const along = dot(r, toSun)
  return along >= 0 || dot(r, r) - along * along > EARTH_RADIUS_KM ** 2
}

export const sunElevation = (observer, unix) => {
  const obs = makeObserver(observer)
  return asinDeg(dot(unit(sub(sunPosition(unix), obs.position)), obs.up))
}

// ---- camera setup and fields -----------------------------------------------

export function imagingField(widthPx, heightPx, pixelUm, focalMm, factor = 1, binning = 1, apertureMm = null) {
  if (![widthPx, heightPx, pixelUm, focalMm, factor, binning].every((v) => Number(v) > 0)) {
    throw new Error('Sensor size, pixel size, focal length, reducer and binning must be positive.')
  }
  const efl = focalMm * factor
  const angle = (mm) => 2 * Math.atan(mm / (2 * efl)) / DEG
  return {
    width_deg: angle(widthPx * pixelUm / 1000),
    height_deg: angle(heightPx * pixelUm / 1000),
    effective_focal_mm: efl,
    scale_arcsec_px: 206264.806 * pixelUm * binning / 1000 / efl,
    f_ratio: apertureMm ? efl / apertureMm : null,
    width_px: Math.floor(widthPx / binning),
    height_px: Math.floor(heightPx / binning),
  }
}

export function samplingAdvice(scale, seeing = 2) {
  const lo = seeing / 3
  const hi = seeing / 2
  if (scale < lo) return `oversampled for ${seeing}″ seeing (aim for ${lo.toFixed(2)}–${hi.toFixed(2)}″/px)`
  if (scale <= hi) return `well sampled for ${seeing}″ seeing`
  if (scale <= seeing) return `slightly undersampled for ${seeing}″ seeing`
  return `undersampled for ${seeing}″ seeing`
}

const angleText = (v) => (v >= 1 ? `${v.toFixed(2)}°` : `${(v * 60).toFixed(1)}′`)

export function setupFov(setup, cameras) {
  let widthPx, heightPx, pixelUm, name = null
  if (setup.camera) {
    const camera = cameras.find((c) => c.id === setup.camera)
    if (!camera) throw new Error(`Unknown camera: ${setup.camera}`)
    ;({ width_px: widthPx, height_px: heightPx, pixel_um: pixelUm } = camera)
    name = camera.id
  } else {
    const match = String(setup.sensor_px || '').match(/^\s*(\d+)\s*[x×X]\s*(\d+)\s*$/)
    if (!match || !setup.pixel_um) throw new Error('Enter sensor pixels (for example 6000×4000) and pixel size.')
    ;[widthPx, heightPx, pixelUm] = [Number(match[1]), Number(match[2]), Number(setup.pixel_um)]
  }
  if (!setup.focal_mm) throw new Error('Enter the focal length.')
  const fov = imagingField(widthPx, heightPx, pixelUm, Number(setup.focal_mm),
    setup.reducer ? Number(setup.reducer) : 1, setup.binning || 1, setup.aperture_mm)
  return {
    ...fov,
    camera: name,
    diagonal_deg: Math.hypot(fov.width_deg, fov.height_deg),
    sampling: samplingAdvice(fov.scale_arcsec_px, setup.seeing_arcsec),
    summary: `${angleText(fov.width_deg)} × ${angleText(fov.height_deg)}, ${fov.scale_arcsec_px.toFixed(2)}″/px`,
  }
}

// A field has a bounding-circle radius and h(d, frame): < 0 inside, > 0 outside.
// project(d, frame) places a direction inside the field on the picture: x is
// towards the image's side axis (east at angle 0), y towards its up axis, and
// the field's edges are at -1 and 1.
function circleField(radius) {
  if (!(radius > 0 && radius < 90)) throw new Error('Radius must be between 0 and 90 degrees.')
  return {
    radius,
    h: (d, f) => acosDeg(dot(d, f.b)) - radius,
    frame: { shape: 'circle', aspect: 1, angle_deg: 0 },
    project: (d, f) => {
      const scale = dot(d, f.b) * Math.tan(radius * DEG)
      return [dot(d, f.side) / scale, dot(d, f.up) / scale]
    },
    text: `circle, radius ${radius}°`,
  }
}

function rectField(width, height, angle) {
  const tw = Math.tan(width * DEG / 2)
  const th = Math.tan(height * DEG / 2)
  const ca = Math.cos(angle * DEG)
  const sa = Math.sin(angle * DEG)
  const radius = Math.atan(Math.hypot(tw, th)) / DEG
  if (!(radius < 90)) throw new Error('Field is too large.')
  return {
    radius,
    frame: { shape: 'rect', aspect: tw / th, angle_deg: Number(angle) },
    project: (d, f) => {
      const z = dot(d, f.b)
      const u = dot(d, f.up)
      const s = dot(d, f.side)
      return [(ca * s - sa * u) / (z * tw), (ca * u + sa * s) / (z * th)]
    },
    h: (d, f) => {
      const z = dot(d, f.b)
      if (z <= 1e-6) return 180
      const u = dot(d, f.up)
      const s = dot(d, f.side)
      const x = (ca * s - sa * u) / z
      const y = (ca * u + sa * s) / z
      return Math.max(Math.abs(x) - tw, Math.abs(y) - th) / DEG
    },
    text: `${angleText(width)} × ${angleText(height)}, angle ${angle}°`,
  }
}

function framingNote(target, fov) {
  const maj = target.major_axis_arcmin
  if (maj == null) return null
  const mnr = target.minor_axis_arcmin || maj
  const long = Math.max(fov.width_deg, fov.height_deg) * 60
  const short = Math.min(fov.width_deg, fov.height_deg) * 60
  const size = target.minor_axis_arcmin ? `${maj}′ × ${mnr}′` : `${maj}′`
  const frame = `${long.toFixed(0)}′ × ${short.toFixed(0)}′ frame`
  if (maj <= long && mnr <= short) {
    return `object ${size} fits in the ${frame} (${(100 * maj / long).toFixed(0)}% of its length)`
  }
  return `object ${size} is larger than the ${frame} (consider a mosaic or reducer)`
}

// ---- object names ----------------------------------------------------------

export const normalizeName = (text) => text.trim().toUpperCase().replace(/[\s_]+/g, '')
  .replace(/^MESSIER/, 'M').replace(/^([A-Z]+)0*(\d.*)$/, '$1$2')
export const commonKey = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '')

// Type-ahead, as in satfov/targets.py: exact match, then designation prefixes
// (Messier first), then common names containing the query.
export function matchTargets(q, targets, limit = 8) {
  const key = normalizeName(q)
  const ck = commonKey(q)
  if (!key) return []
  const rank = (t) => {
    if (t.keys.includes(key) || t.common_keys.includes(ck)) return [0, 0]
    if (t.keys.some((k) => k.startsWith(key))) {
      if (t.messier && key.startsWith('M')) return [1, t.messier]
      const order = ['M', 'NGC', 'IC'].indexOf(t.name.match(/^[A-Za-z]*/)[0].toUpperCase())
      return [2, (order < 0 ? 3 : order) * 100 + t.name.length]
    }
    if (ck.length >= 3 && t.common_keys.some((k) => k.includes(ck))) return [3, 0]
    return null
  }
  return targets
    .map((t) => [rank(t), t])
    .filter(([r]) => r)
    .sort(([a, x], [b, y]) => a[0] - b[0] || a[1] - b[1] || x.name.localeCompare(y.name))
    .slice(0, limit)
    .map(([, t]) => t)
}

export function lookupTarget(query, targets) {
  const direct = /^ra\s+([+-]?\d+(?:\.\d+)?)\s+dec\s+([+-]?\d+(?:\.\d+)?)$/i.exec(query)
  if (direct) {
    return { name: query, label: query, ra_deg: Number(direct[1]), dec_deg: Number(direct[2]),
      type: '', constellation: '' }
  }
  const key = normalizeName(query)
  const ck = commonKey(query)
  const found = targets.find((t) => t.keys.includes(key)) || targets.find((t) => t.common_keys.includes(ck))
  if (found) return found
  if (ck.length >= 4) {
    const partial = targets.filter((t) => t.common_keys.some((k) => k.includes(ck)))
    if (partial.length === 1) return partial[0]
    if (partial.length) {
      throw new Error(`Unknown object "${query}". Did you mean: ${partial.slice(0, 5).map((t) => t.label).join(', ')}?`)
    }
  }
  throw new Error(`Unknown object "${query}".`)
}

// ---- propagation -----------------------------------------------------------

// Earth-fixed position and inertial speed at a time, or null if SGP4 fails.
function propagate(sat, t, c, s) {
  const pv = satellite.sgp4(sat.satrec, (julian(t) - sat.satrec.jdsatepoch) * 1440)
  if (!pv || !pv.position || !Number.isFinite(pv.position.x)) return null
  const { x, y, z } = pv.position
  return { r: toEarthFixed(x, y, z, c, s), v: pv.velocity, rxy: Math.hypot(x, y) }
}

function loadSatellites(records) {
  const out = []
  for (const rec of records) {
    try {
      const satrec = satellite.json2satrec(rec)
      if (satrec.error) continue
      out.push({
        satrec,
        norad_id: Number(rec.NORAD_CAT_ID),
        name: rec.OBJECT_NAME || String(rec.NORAD_CAT_ID),
        epoch: (satrec.jdsatepoch - UNIX_EPOCH_JD) * 86400,
      })
    } catch {
      // Skip records SGP4 cannot use, as Python does.
    }
  }
  return out
}

// ---- search ----------------------------------------------------------------

function timeGrid(t0, t1, step) {
  const grid = []
  for (let t = t0; t < t1; t += step) grid.push(t)
  grid.push(t1)
  return grid
}

function upWindows(obs, frames, t0, t1, minEl) {
  const elevation = (t) => asinDeg(dot(frames(t).b, obs.up))
  const grid = timeGrid(t0, t1, VISIBILITY_STEP_S)
  const el = grid.map(elevation)
  const edge = (a, b) => {
    const upA = elevation(a) >= minEl
    while (b - a > 0.5) {
      const m = (a + b) / 2
      if ((elevation(m) >= minEl) === upA) a = m
      else b = m
    }
    return (a + b) / 2
  }
  const windows = []
  for (let k = 0; k < grid.length; k++) {
    if (el[k] < minEl) continue
    let j = k
    while (j + 1 < grid.length && el[j + 1] >= minEl) j++
    const a = k === 0 ? grid[0] : edge(grid[k - 1], grid[k])
    const b = j === grid.length - 1 ? grid[j] : edge(grid[j], grid[j + 1])
    if (b > a) windows.push([a, b])
    k = j
  }
  return { windows, maxElevation: Math.max(...el) }
}

// Time intervals in which one satellite could reach the field's bounding circle.
function coarseIntervals(sat, obs, grid, frameList, radius) {
  const cosR = Math.cos(radius * DEG)
  const sinR = Math.sin(radius * DEG)
  const last = grid.length - 1
  const runs = []
  for (let i = 0; i <= last; i++) {
    const f = frameList[i]
    const p = propagate(sat, grid[i], f.c, f.s)
    if (!p) continue
    const rel = sub(p.r, obs.position)
    const along = dot(rel, f.b)
    const rr = Math.sqrt(dot(rel, rel))
    const off = Math.sqrt(Math.max(rr * rr - along * along, 0))
    const dist = along * cosR + off * sinR >= 0 ? off * cosR - along * sinR : rr
    const speed = Math.hypot(p.v.x, p.v.y, p.v.z) + EARTH_ROTATION_RAD_S * (p.rxy + rr)
    if (dist > speed * 0.5 * COARSE_STEP_S * SPEED_SAFETY + MARGIN_PAD_KM) continue
    const run = runs[runs.length - 1]
    if (run && i - run[1] <= 2) run[1] = i
    else runs.push([i, i])
  }
  return runs.map(([a, b]) => [grid[Math.max(a - 1, 0)], grid[Math.min(b + 1, last)]])
}

function makeEvaluator(sat, obs, field, frames, minEl) {
  const at = (t, f = frames(t)) => {
    const p = propagate(sat, t, f.c, f.s)
    if (!p) return null
    const rel = sub(p.r, obs.position)
    const d = unit(rel)
    return { r: p.r, rel, d, f, el: asinDeg(dot(d, obs.up)) }
  }
  const value = (g) => (g ? Math.max(field.h(g.d, g.f), minEl - g.el) : 1e9)
  const h = (t) => value(at(t))
  const bisect = (tOut, tIn) => {
    while (Math.abs(tIn - tOut) > ROOT_TOL_S) {
      const mid = (tOut + tIn) / 2
      if (h(mid) < 0) tIn = mid
      else tOut = mid
    }
    return (tOut + tIn) / 2
  }
  const goldenMin = (a, b) => {
    let c = b - GOLDEN * (b - a)
    let d = a + GOLDEN * (b - a)
    let hc = h(c)
    let hd = h(d)
    for (let i = 0; i < 40 && b - a >= ROOT_TOL_S; i++) {
      if (hc < hd) {
        b = d; d = c; hd = hc
        c = b - GOLDEN * (b - a)
        hc = h(c)
      } else {
        a = c; c = d; hc = hd
        d = a + GOLDEN * (b - a)
        hd = h(d)
      }
    }
    return (a + b) / 2
  }
  return { at, value, h, bisect, goldenMin }
}

function crossingSpans(ev, a, b, window, sampleFrame) {
  const n = Math.max(Math.ceil((b - a) / FINE_STEP_S), 1) + 1
  const T = new Array(n)
  const h = new Array(n)
  for (let k = 0; k < n; k++) {
    T[k] = a + (b - a) * k / (n - 1)
    h[k] = ev.value(ev.at(T[k], sampleFrame(T[k])))
  }
  const spans = []
  // Shallow local minima that may dip inside between samples.
  for (let k = 1; k < n - 1; k++) {
    if (h[k] < 0 || !(h[k] <= h[k - 1] && h[k] <= h[k + 1])) continue
    const slope = Math.max(Math.abs(h[k] - h[k - 1]), Math.abs(h[k + 1] - h[k]))
    if (h[k] >= slope || h[k] > 1e6) continue
    const tm = ev.goldenMin(T[k - 1], T[k + 1])
    if (ev.h(tm) < 0) spans.push([ev.bisect(T[k - 1], tm), ev.bisect(T[k + 1], tm), false, false])
  }
  for (let k = 0; k < n; k++) {
    if (!(h[k] < 0)) continue
    let j = k
    while (j + 1 < n && h[j + 1] < 0) j++
    const entry = k === 0 ? T[0] : ev.bisect(T[k - 1], T[k])
    const exit = j === n - 1 ? T[n - 1] : ev.bisect(T[j + 1], T[j])
    spans.push([entry, exit, k === 0 && T[0] <= window[0], j === n - 1 && T[n - 1] >= window[1]])
    k = j
  }
  return spans.sort((x, y) => x[0] - y[0])
}

const iso = (unix) => new Date(Math.round(unix * 1000)).toISOString()

function describeCrossing(ev, sat, obs, field, [entry, exit, entryClipped, exitClipped]) {
  let tMid = entry
  let best = Infinity
  let lit = 0
  const path = []
  const count = exit > entry ? 41 : 1
  for (let k = 0; k < count; k++) {
    const t = count === 1 ? entry : entry + (exit - entry) * k / (count - 1)
    const g = ev.at(t)
    if (!g) continue
    const off = acosDeg(dot(g.d, g.f.b))
    if (off < best) { best = off; tMid = t }
    const sunlit = isSunlit(g.r, sunPosition(t))
    if (sunlit) lit++
    const [x, y] = field.project(g.d, g.f)
    path.push([x, y, sunlit ? 1 : 0])
  }
  // The track is nearly straight, so keep every fifth point, the last one, and
  // both sides of each change between sunlight and shadow.
  const track = path.filter((p, k) => k % 5 === 0 || k === path.length - 1 ||
    p[2] !== path[k - 1][2] || p[2] !== path[k + 1][2])
  const [before, mid, after] = [tMid - 0.5, tMid, tMid + 0.5].map((t) => ev.at(t))
  const az = Math.atan2(dot(mid.d, obs.east), dot(mid.d, obs.north)) / DEG
  return {
    norad_id: sat.norad_id,
    name: sat.name,
    entry: iso(entry),
    exit: iso(exit),
    duration_s: exit - entry,
    entry_clipped: entryClipped,
    exit_clipped: exitClipped,
    min_offaxis_deg: acosDeg(dot(mid.d, mid.f.b)),
    az_deg: (az + 360) % 360,
    el_deg: mid.el,
    range_km: Math.hypot(...mid.rel),
    angular_speed_deg_s: before && after ? acosDeg(dot(before.d, after.d)) : 0,
    epoch_age_days: (tMid - sat.epoch) / 86400,
    sunlit_fraction: path.length ? lit / path.length : 0,
    track,
    sun_el_deg: asinDeg(dot(unit(sub(sunPosition(tMid), obs.position)), obs.up)),
  }
}

export function runStaticSearch(body, catalog, targets, cameras, onProgress = () => {}) {
  const maxHours = Number(body.max_hours) || 7
  // Validate everything before any slow work.
  const jobs = body.targets.slice(0, 12).map((request, i) => {
    const fail = (msg) => { throw new Error(`target ${i + 1}: ${msg}`) }
    const t0 = Date.parse(request.start) / 1000
    const t1 = Date.parse(request.end) / 1000
    if (!(t1 > t0)) fail('the window must end after it starts')
    const hours = (t1 - t0) / 3600
    if (hours > maxHours) fail(`window is ${hours.toFixed(1)} h, longer than the ${maxHours} h limit`)
    const target = lookupTarget(request.name.trim(), targets)
    let field, fov = null
    if (body.field.kind === 'circle') {
      field = circleField(Number(body.field.radius_deg))
    } else {
      const angle = request.angle_deg ?? body.field.setup.angle_deg ?? 0
      fov = { ...setupFov(body.field.setup, cameras), angle_deg: angle }
      field = rectField(fov.width_deg, fov.height_deg, angle)
    }
    return { request, target, field, fov, t0, t1 }
  })

  const satellites = loadSatellites(catalog.objects)
  const obs = makeObserver(body.observer)

  const results = jobs.map(({ request, target, field, fov, t0, t1 }, job) => {
    const minEl = Number(request.min_el_deg) || 0
    const frames = makeFrames(target, t0)
    const { windows, maxElevation } = upWindows(obs, frames, t0, t1, minEl)
    const crossings = []

    windows.forEach(([a, b], w) => {
      const grid = timeGrid(a, b, COARSE_STEP_S)
      const frameList = grid.map(frames)
      // Fine-pass sample times repeat between satellites, so share their frames.
      const cache = new Map()
      const sampleFrame = (t) => {
        let f = cache.get(t)
        if (!f) cache.set(t, f = frames(t))
        return f
      }
      satellites.forEach((sat, i) => {
        if (i % 500 === 0) onProgress((job + (w + i / satellites.length) / windows.length) / jobs.length)
        const intervals = coarseIntervals(sat, obs, grid, frameList, field.radius)
        if (!intervals.length) return
        const ev = makeEvaluator(sat, obs, field, frames, minEl)
        for (const [from, to] of intervals) {
          for (const span of crossingSpans(ev, from, to, [a, b], sampleFrame)) {
            crossings.push(describeCrossing(ev, sat, obs, field, span))
          }
        }
      })
    })
    crossings.sort((x, y) => x.entry.localeCompare(y.entry))

    const elevation = []
    for (let t = t0; t <= t1; t += ELEVATION_STEP_S) elevation.push([iso(t), asinDeg(dot(frames(t).b, obs.up))])

    return {
      target,
      start: iso(t0),
      end: iso(t1),
      min_el_deg: minEl,
      field: field.text,
      frame: field.frame,
      fov,
      framing: fov ? framingNote(target, fov) : null,
      up_windows: windows.map(([a, b]) => [iso(a), iso(b)]),
      hours_up: windows.reduce((sum, [a, b]) => sum + (b - a), 0) / 3600,
      el_max_deg: maxElevation,
      elevation,
      crossings,
      unique_satellites: new Set(crossings.map((c) => c.norad_id)).size,
      total_crossings: crossings.length,
    }
  })

  const all = results.flatMap((r) => r.crossings)
  return {
    catalog: { objects: satellites.length, downloaded_at: catalog.downloaded_at || null },
    targets: results,
    night: {
      unique_satellites: new Set(all.map((c) => c.norad_id)).size,
      total_crossings: all.length,
      max_epoch_age_days: all.reduce((m, c) => Math.max(m, c.epoch_age_days), 0),
    },
  }
}
