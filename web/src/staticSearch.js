import * as satellite from 'satellite.js'

const DEG = Math.PI / 180
const EARTH_RADIUS_KM = 6378.137

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const norm = (a) => {
  const n = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / n, a[1] / n, a[2] / n]
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]

function observerEcf(lat, lon, altM, gmst) {
  const a = lat * DEG
  const o = lon * DEG
  const flattening = 1 - (6356752.314245 / EARTH_RADIUS_KM) ** 2
  const sinLat = Math.sin(a)
  const cosLat = Math.cos(a)
  const c = 1 / Math.sqrt(cosLat ** 2 + flattening * sinLat ** 2)
  const s = flattening * c
  const radius = EARTH_RADIUS_KM + altM / 1000
  const ecf = [
    (c * EARTH_RADIUS_KM + altM / 1000) * cosLat * Math.cos(o),
    (c * EARTH_RADIUS_KM + altM / 1000) * cosLat * Math.sin(o),
    (s * EARTH_RADIUS_KM + altM / 1000) * sinLat,
  ]
  return ecf
}

function raDecJ2000Vector(raDeg, decDeg) {
  const ra = raDeg * DEG
  const dec = decDeg * DEG
  return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)]
}

function rotateZ(v, angle) {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]]
}

function targetLook(date, observer, ra, dec) {
  const lat = observer.lat * DEG
  const lon = observer.lon * DEG
  const gmst = satellite.gstime(date)
  const inertial = raDecJ2000Vector(ra, dec)
  const ecf = rotateZ(inertial, gmst)
  const east = [-Math.sin(lon), Math.cos(lon), 0]
  const north = [-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)]
  const up = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)]
  const az = Math.atan2(dot(ecf, east), dot(ecf, north))
  const el = Math.asin(Math.max(-1, Math.min(1, dot(ecf, up))))
  return { ecf: norm(ecf), az, el }
}

function satelliteState(satrec, date, observer, site) {
  const pv = satellite.propagate(satrec, date)
  if (!pv.position) return null
  const gmst = satellite.gstime(date)
  const position = satellite.eciToEcf(pv.position, gmst)
  const los = norm(sub([position.x, position.y, position.z], [site.x, site.y, site.z]))
  const lat = observer.lat * DEG
  const lon = observer.lon * DEG
  const east = [-Math.sin(lon), Math.cos(lon), 0]
  const north = [-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)]
  const up = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)]
  const az = Math.atan2(dot(los, east), dot(los, north))
  const el = Math.asin(Math.max(-1, Math.min(1, dot(los, up))))
  return { position: los, az, el, range: Math.hypot(
    position.x - site.x, position.y - site.y, position.z - site.z,
  )}
}

function fovForSetup(setup) {
  const factor = setup.reducer ? Number(setup.reducer) : 1
  const camera = setup.camera
  if (!camera) {
    const wh = String(setup.sensor_px || '').toLowerCase().match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/)
    if (!wh) throw new Error('Enter sensor pixels as W×H, for example 6000×4000.')
    var widthPx = Number(wh[1])
    var heightPx = Number(wh[2])
  } else {
    throw new Error('Camera lookup missing')
  }
  return imagingField(widthPx, heightPx, setup.pixel_um, setup.focal_mm, factor, setup.binning, setup.aperture_mm)
}

export function imagingField(widthPx, heightPx, pixelUm, focalMm, factor = 1, binning = 1, apertureMm = null) {
  if (widthPx <= 0 || heightPx <= 0 || pixelUm <= 0 || focalMm <= 0) throw new Error('Invalid camera values.')
  const efl = focalMm * factor
  const wMm = widthPx * pixelUm / 1000
  const hMm = heightPx * pixelUm / 1000
  const widthDeg = 2 * Math.atan(wMm / (2 * efl)) / DEG
  const heightDeg = 2 * Math.atan(hMm / (2 * efl)) / DEG
  const scale = 206264.806 * pixelUm * binning / 1000 / efl
  const fratio = apertureMm ? efl / apertureMm : null
  return { width_deg: widthDeg, height_deg: heightDeg, effective_focal_mm: efl,
    scale_arcsec_px: scale, f_ratio: fratio, width_px: Math.floor(widthPx / binning),
    height_px: Math.floor(heightPx / binning) }
}

export function samplingAdvice(scale, seeing = 2) {
  const lo = seeing / 3
  const hi = seeing / 2
  if (scale < lo) return `oversampled for ${seeing}″ seeing (aim for ${lo.toFixed(2)}–${hi.toFixed(2)}″/px)`
  if (scale <= hi) return `well sampled for ${seeing}″ seeing`
  if (scale <= seeing) return `slightly undersampled for ${seeing}″ seeing`
  return `undersampled for ${seeing}″ seeing`
}

export function runStaticSearch(body, catalog, targets, cameras) {
  const observer = body.observer
  const targetRows = Array.isArray(targets) ? targets : []
  const cameraRows = Array.isArray(cameras) ? cameras : []
  const targetByName = new Map(targetRows.map((t) => [t.name.toLowerCase(), t]))
  const maxHours = Math.min(Math.max(body.max_hours || 7, 0.25), 24)
  const catalogRows = Array.isArray(catalog)
    ? catalog
    : (catalog && Array.isArray(catalog.objects) ? catalog.objects : [])
  const satrecs = catalogRows.map((s) => {
    try {
      return {
        sat: satellite.twoline2satrec(s.tle1, s.tle2),
        source: {
          norad: s.norad || String(s.NORAD_CAT_ID || ''),
          name: s.name || s.OBJECT_NAME || '',
        },
      }
    }
    catch { return null }
  }).filter(Boolean)

  let field
  let fieldText
  let fov = null
  if (body.field.kind === 'camera') {
    const setup = body.field.setup
    const camera = cameraRows.find((c) => c.id === setup.camera)
    let calculated
    if (camera) {
      calculated = imagingField(camera.width_px, camera.height_px, camera.pixel_um,
        setup.focal_mm, setup.reducer ? Number(setup.reducer) : 1, setup.binning, setup.aperture_mm)
    } else {
      const match = String(setup.sensor_px || '').toLowerCase().match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/)
      if (!match) throw new Error('Enter sensor pixels as W×H.')
      calculated = imagingField(Number(match[1]), Number(match[2]), setup.pixel_um,
        setup.focal_mm, setup.reducer ? Number(setup.reducer) : 1, setup.binning, setup.aperture_mm)
    }
    field = setup
    fov = { ...calculated, summary: `${calculated.width_deg.toFixed(2)}° × ${calculated.height_deg.toFixed(2)}°`,
      sampling: samplingAdvice(calculated.scale_arcsec_px, setup.seeing_arcsec) }
    fieldText = `${calculated.width_deg.toFixed(2)}° × ${calculated.height_deg.toFixed(2)}°`
  } else {
    fieldText = `${body.field.radius_deg}° radius`
  }

  const requestRows = Array.isArray(body.targets) ? body.targets : []
  const results = requestRows.slice(0, 12).map((request) => {
    const query = (request.name || '').trim()
    const direct = /^ra\s+([+-]?\d+(?:\.\d+)?)\s+dec\s+([+-]?\d+(?:\.\d+)?)/i.exec(query)
    let target
    if (direct) {
      target = { name: query, label: `RA ${direct[1]} Dec ${direct[2]}`, ra_deg: Number(direct[1]), dec_deg: Number(direct[2]), type: '', constellation: '' }
    } else {
      target = targetByName.get(query.toLowerCase())
      if (!target) {
        const normalized = query.replace(/[\s_-]/g, '').toLowerCase()
        target = targetRows.find((t) => t.name.toLowerCase().replace(/[\s_-]/g, '') === normalized ||
          t.label.toLowerCase().replace(/[\s_-]/g, '').includes(normalized))
      }
      if (!target) throw new Error(`Unknown object ${JSON.stringify(query)}.`)
    }

    const start = new Date(request.start)
    let end = new Date(request.end)
    if ((end - start) / 3600000 > maxHours) end = new Date(start.getTime() + maxHours * 3600000)
    const minEl = request.min_el_deg || 0
    const elevations = []
    for (let t = start.getTime(); t <= end.getTime(); t += 300000) {
      const look = targetLook(new Date(t), observer, target.ra_deg, target.dec_deg)
      elevations.push({ t, el: look.el / DEG })
    }
    const up = elevations.filter((e) => e.el >= minEl)
    const upWindows = up.length ? [{ start: new Date(up[0].t).toISOString(), end: new Date(up[up.length - 1].t).toISOString() }] : []
    const crossings = []

    let exactRadius
    if (body.field.kind === 'circle') {
      exactRadius = Number(body.field.radius_deg)
    } else {
      const setup = body.field.setup
      const camera = cameraRows.find((c) => c.id === setup.camera)
      let calculated
      if (camera) {
        calculated = imagingField(camera.width_px, camera.height_px, camera.pixel_um,
          setup.focal_mm, setup.reducer ? Number(setup.reducer) : 1, setup.binning, setup.aperture_mm)
      } else {
        const match = String(setup.sensor_px || '').toLowerCase().match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/)
        calculated = imagingField(Number(match[1]), Number(match[2]), setup.pixel_um,
          setup.focal_mm, setup.reducer ? Number(setup.reducer) : 1, setup.binning, setup.aperture_mm)
      }
      exactRadius = Math.hypot(calculated.width_deg, calculated.height_deg) / 2
    }
    const coarseRadius = exactRadius + 1.5
    const site = satellite.geodeticToEcf({
      longitude: observer.lon * DEG,
      latitude: observer.lat * DEG,
      height: observer.alt_m / 1000,
    })

    const coarseTimes = []
    for (let t = start.getTime(); t <= end.getTime(); t += 300000) coarseTimes.push(t)
    if (coarseTimes[coarseTimes.length - 1] !== end.getTime()) coarseTimes.push(end.getTime())
    const fineTimes = []
    for (let t = start.getTime(); t <= end.getTime(); t += 30000) fineTimes.push(t)
    if (fineTimes[fineTimes.length - 1] !== end.getTime()) fineTimes.push(end.getTime())
    const coarseLooks = coarseTimes.map((t) => targetLook(new Date(t), observer, target.ra_deg, target.dec_deg).ecf)
    const fineLooks = fineTimes.map((t) => targetLook(new Date(t), observer, target.ra_deg, target.dec_deg).ecf)

    for (const entry of satrecs) {
      let candidate = false
      for (let i = 0; i < coarseTimes.length && !candidate; i++) {
        const state = satelliteState(entry.sat, new Date(coarseTimes[i]), observer, site)
        if (!state) continue
        const angle = Math.acos(Math.max(-1, Math.min(1,
          dot(norm(state.position), coarseLooks[i])))) / DEG
        if (angle <= coarseRadius && state.el / DEG >= minEl) candidate = true
      }
      if (!candidate) continue

      let insidePrev = null
      let prev = null
      let exitState = null
      let minOffaxis = Infinity
      for (let i = 0; i < fineTimes.length; i++) {
        const t = fineTimes[i]
        const state = satelliteState(entry.sat, new Date(t), observer, site)
        if (!state) continue
        const elSat = state.el / DEG
        const angle = Math.acos(Math.max(-1, Math.min(1,
          dot(norm(state.position), fineLooks[i])))) / DEG
        const inside = elSat >= minEl && angle <= exactRadius
        if (inside && insidePrev !== true) {
          prev = t
          minOffaxis = angle
        }
        if (inside && prev != null) minOffaxis = Math.min(minOffaxis, angle)
        if (!inside && insidePrev === true && prev != null) {
          crossings.push({
            norad_id: entry.source.norad,
            name: entry.source.name,
            entry: new Date(prev).toISOString(),
            exit: new Date(t).toISOString(),
            duration_s: (t - prev) / 1000,
            min_offaxis_deg: minOffaxis,
            az_deg: exitState ? exitState.az / DEG : state.az / DEG,
            el_deg: exitState ? exitState.el / DEG : elSat,
            range_km: exitState ? exitState.range : state.range,
            angular_speed_deg_s: 0,
            epoch_age_days: 0,
            entry_clipped: prev <= start.getTime(),
            exit_clipped: t >= end.getTime(),
          })
          prev = null
          minOffaxis = Infinity
        }
        exitState = state
        insidePrev = inside
      }
      if (insidePrev === true && prev != null) {
        crossings.push({
          norad_id: entry.source.norad,
          name: entry.source.name,
          entry: new Date(prev).toISOString(),
          exit: end.toISOString(),
          duration_s: (end.getTime() - prev) / 1000,
          min_offaxis_deg: minOffaxis,
          az_deg: exitState ? exitState.az / DEG : 0,
          el_deg: exitState ? exitState.el / DEG : 0,
          range_km: exitState ? exitState.range : 0,
          angular_speed_deg_s: 0,
          epoch_age_days: 0,
          entry_clipped: prev <= start.getTime(),
          exit_clipped: true,
        })
      }
    }
    crossings.sort((a, b) => a.entry.localeCompare(b.entry))
    const unique = new Set(crossings.map((c) => c.norad_id)).size
    const elValues = elevations.map((e) => e.el)
    return {
      target: { ...target, label: target.label || target.name },
      start: start.toISOString(),
      end: end.toISOString(),
      field: fieldText,
      fov,
      framing: null,
      up_windows: upWindows,
      min_el_deg: minEl,
      hours_up: up.length * 5 / 60,
      el_max_deg: elValues.length ? Math.max(...elValues) : -90,
      elevation: elevations,
      crossings,
      unique_satellites: unique,
      total_crossings: crossings.length,
    }
  })
  const all = results.flatMap((r) => r.crossings)
  return {
    catalog: { objects: catalogRows.length, downloaded_at: new Date().toISOString() },
    targets: results,
    night: {
      unique_satellites: new Set(all.map((c) => c.norad_id)).size,
      total_crossings: all.length,
      max_epoch_age_days: 0,
    },
  }
}
