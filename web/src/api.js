import { imagingField, samplingAdvice } from './staticSearch'

let camerasPromise
let targetsPromise
let catalogPromise

async function jsonAt(path) {
  const base = import.meta.env.BASE_URL
  const res = await fetch(`${base}${path}`)
  if (!res.ok) throw new Error(`Could not load ${path}`)
  return res.json()
}

const getCamerasData = () => {
  camerasPromise ||= jsonAt('cameras.json')
  return camerasPromise
}
const getTargetsData = () => {
  targetsPromise ||= jsonAt('targets.json')
  return targetsPromise
}
const getCatalogData = () => {
  catalogPromise ||= jsonAt('catalog.json')
  return catalogPromise
}

export const getStatus = async () => {
  const catalog = await getCatalogData()
  return {
    objects: catalog.objects ? catalog.objects.length : catalog.length,
    downloaded_at: catalog.downloaded_at || null,
  }
}

export const getCameras = async () => getCamerasData()

export const findTargets = async (q, limit = 8) => {
  const targets = await getTargetsData()
  const query = q.trim().toLowerCase()
  if (!query) return []
  const normalized = query.replace(/[^a-z0-9]/g, '')
  return targets
    .filter((t) => {
      const haystack = `${t.name} ${t.label} ${(t.common_names || []).join(' ')} ${t.constellation}`.toLowerCase()
      return haystack.includes(query) ||
        t.name.toLowerCase().replace(/[^a-z0-9]/g, '').includes(normalized)
    })
    .slice(0, limit)
}

export const getFov = async (setup) => {
  const cameras = await getCamerasData()
  if (setup.camera === null || setup.camera === '') {
    const match = String(setup.sensor_px || '').toLowerCase().match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/)
    if (!match || !setup.pixel_um) throw new Error('Enter sensor pixels and pixel size.')
    const factor = setup.reducer ? Number(setup.reducer) : 1
    const fov = imagingField(Number(match[1]), Number(match[2]), setup.pixel_um,
      setup.focal_mm, factor, setup.binning, setup.aperture_mm)
    return {
      ...fov,
      camera: null,
      diagonal_deg: Math.hypot(fov.width_deg, fov.height_deg),
      sampling: samplingAdvice(fov.scale_arcsec_px, setup.seeing_arcsec),
      summary: `${fov.width_deg.toFixed(2)}° × ${fov.height_deg.toFixed(2)}°`,
    }
  }
  const camera = cameras.find((c) => c.id === setup.camera)
  if (!camera) throw new Error(`Unknown camera: ${setup.camera}`)
  const factor = setup.reducer ? Number(setup.reducer) : 1
  const fov = imagingField(camera.width_px, camera.height_px, camera.pixel_um,
    setup.focal_mm, factor, setup.binning, setup.aperture_mm)
  return {
    ...fov,
    camera: camera.id,
    diagonal_deg: Math.hypot(fov.width_deg, fov.height_deg),
    effective_focal_mm: fov.effective_focal_mm,
    sampling: samplingAdvice(fov.scale_arcsec_px, setup.seeing_arcsec),
    summary: `${fov.width_deg.toFixed(2)}° × ${fov.height_deg.toFixed(2)}°`,
  }
}

export const runSearch = async (body) => {
  const [catalog, targets, cameras] = await Promise.all([
    getCatalogData(),
    getTargetsData(),
    getCamerasData(),
  ])
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./staticSearch.worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = (event) => {
      worker.terminate()
      if (event.data.error) reject(new Error(event.data.error))
      else resolve(event.data.results)
    }
    worker.onerror = (event) => {
      worker.terminate()
      reject(new Error(event.message || 'The browser search stopped unexpectedly.'))
    }
    worker.postMessage({ body, catalog, targets, cameras })
  })
}
