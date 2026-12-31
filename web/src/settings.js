// The setup entered on the first page. Location and optics live in SatFOV's
// stored form, so both apps read the same values; the rest is for the planner.
import { BORTLE_SQM, CAMERA_FILTERS } from './planner'
import { CLIP_MAG } from './schedule'
import { usableWell } from './sensors'
import { imagingField } from './staticSearch'
import { VISUAL_DEFAULTS } from './visualPlanner'

export const DEFAULT_SETUP = { camera: 'ZWO ASI2600MC Pro', sensor_px: '', pixel_um: '', focal_mm: 250,
  aperture_mm: 51, reducer: '', binning: 1, angle_deg: 0, seeing_arcsec: 2,
  finderType: 'raci', finderField: 6, telescopeView: 'reflector', paper: 'letter' } // for the star charts

const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v))

// The setup as the satellite search takes it.
export function setupBody(setup) {
  const custom = setup.camera === '__custom__'
  return {
    camera: custom ? null : setup.camera,
    sensor_px: custom ? setup.sensor_px : null,
    pixel_um: custom ? num(setup.pixel_um) : null,
    focal_mm: num(setup.focal_mm),
    aperture_mm: num(setup.aperture_mm),
    reducer: setup.reducer ? String(setup.reducer) : null,
    binning: Number(setup.binning) || 1,
    angle_deg: Number(setup.angle_deg) || 0,
    seeing_arcsec: Number(setup.seeing_arcsec) || 2,
  }
}

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)) || {} } catch { return {} } }
const write = (key, value) => localStorage.setItem(key, JSON.stringify(value))

export function loadSettings() {
  const shared = read('satfov-form')
  const own = read('tonight-form')
  return {
    observer: { lat: '', lon: '', alt_m: 0, ...shared.observer },
    setup: { ...DEFAULT_SETUP, ...VISUAL_DEFAULTS, ...shared.setup },
    sky: { cameraType: 'osc', skyKind: 'bortle', bortle: 5, sqm: 20, minAlt: 30, readNoise: 1.5, maxSub: '', wellE: '', clipMag: CLIP_MAG,
      startTime: '', endTime: '', firstNight: '', nights: 7, ...own,
      maxSub: own.maxSub ?? (own.maxBroad || own.maxNarrow || ''), // two boxes until Dec 2026
      filters: { mono: CAMERA_FILTERS.mono, osc: CAMERA_FILTERS.osc, ...own.filters } },
  }
}

export function saveSettings({ observer, setup, sky }) {
  write('satfov-form', { ...read('satfov-form'), observer, setup })
  write('tonight-form', sky)
}

export function setTarget(target) {
  write('satfov-form', { ...read('satfov-form'), targets: [target] })
}

export const skySqm = (sky) => (sky.skyKind === 'bortle' ? BORTLE_SQM[sky.bortle - 1] : Number(sky.sqm))

export function frameFor(setup, cameras) {
  let sensor = cameras.find((c) => c.id === setup.camera)
  if (setup.camera === '__custom__') {
    const m = String(setup.sensor_px).match(/^\s*(\d+)\s*[x×X]\s*(\d+)\s*$/)
    sensor = m && { width_px: Number(m[1]), height_px: Number(m[2]), pixel_um: Number(setup.pixel_um) }
  }
  if (!sensor) return null
  try {
    return imagingField(sensor.width_px, sensor.height_px, sensor.pixel_um, Number(setup.focal_mm),
      Number(setup.reducer) || 1, 1, Number(setup.aperture_mm) || null)
  } catch { return null }
}

// What is still missing before targets can be ranked, or '' if nothing is.
export function missing({ observer, sky }, frame) {
  if (observer.lat === '' || observer.lon === '') return 'Enter your latitude and longitude.'
  if (!frame) return 'Choose a camera and enter the focal length.'
  if (!sky.filters[sky.cameraType].length) return 'Tick at least one filter.'
  const sqm = skySqm(sky)
  if (!(sqm >= 16 && sqm <= 22)) return 'SQM should be between 16 and 22.'
  return ''
}

// The user's figure, else the one for the camera's sensor, else null.
export const wellDepth = (sky, setup, cameras) =>
  Number(sky.wellE) || usableWell(cameras.find((c) => c.id === setup.camera)?.sensor)
