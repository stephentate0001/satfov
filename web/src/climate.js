// Ten years of hourly cloud cover for one place, from Open-Meteo's archive
// (ERA5 reconstruction: a model estimate, not observations at the site).

export const YEARS = 10
const cache = new Map()

export function getHistory(lat, lon) {
  const place = { latitude: Number(lat).toFixed(2), longitude: Number(lon).toFixed(2) } // about 1 km
  const key = `${place.latitude},${place.longitude}`
  if (!cache.has(key)) {
    const last = new Date().getUTCFullYear() - 1
    const query = new URLSearchParams({ ...place, start_date: `${last - YEARS + 1}-01-01`, end_date: `${last}-12-31`,
      hourly: 'cloud_cover', timeformat: 'unixtime' })
    cache.set(key, fetch(`https://archive-api.open-meteo.com/v1/archive?${query}`).then(async (res) => {
      if (!res.ok) throw new Error(res.status === 429 ? 'The cloud history service is busy. Try again in a few minutes.' : 'The cloud history is unavailable.')
      const { hourly } = await res.json()
      return { first: last - YEARS + 1, last, cloud: new Map(hourly.time.map((t, i) => [t, hourly.cloud_cover[i]])) }
    }).catch((e) => { cache.delete(key); throw e }))
  }
  return cache.get(key)
}
