// Thin wrappers around the Python API. Errors carry the server's message.

async function call(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    const detail = body.detail
    const msg = Array.isArray(detail)
      ? detail.map((d) => `${d.loc?.slice(1).join('.')}: ${d.msg}`).join('; ')
      : detail || `Request failed (${res.status})`
    throw new Error(msg)
  }
  return body
}

export const getStatus = () => call('/api/status')
export const getCameras = () => call('/api/cameras')
export const findTargets = (q) => call(`/api/targets?q=${encodeURIComponent(q)}&limit=8`)
export const getFov = (setup) => call('/api/fov', { method: 'POST', body: JSON.stringify(setup) })
export const runSearch = (body) => call('/api/search', { method: 'POST', body: JSON.stringify(body) })
