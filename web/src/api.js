import { commonKey, normalizeName, setupFov } from './staticSearch'

let camerasPromise
let targetsPromise
let catalogPromise

async function jsonAt(path) {
  const base = import.meta.env.BASE_URL
  // Revalidate, so a new page is never paired with data cached from an older one.
  const res = await fetch(`${base}${path}`, { cache: 'no-cache' })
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
  return { objects: catalog.objects.length, downloaded_at: catalog.downloaded_at }
}

export const getCameras = async () => getCamerasData()
export const getTargets = async () => getTargetsData()

// Type-ahead, as in satfov/targets.py: exact match, then designation prefixes
// (Messier first), then common names containing the query.
export const findTargets = async (q, limit = 8) => {
  const targets = await getTargetsData()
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

export const getFov = async (setup) => setupFov(setup, await getCamerasData())

export const runSearch = async (body, onProgress) => {
  const [catalog, targets, cameras] = await Promise.all([
    getCatalogData(),
    getTargetsData(),
    getCamerasData(),
  ])
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./staticSearch.worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = (event) => {
      if (event.data.progress !== undefined) { onProgress?.(event.data.progress); return }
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
