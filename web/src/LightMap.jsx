import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef, useState } from 'react'
import { artificial, sampler, skyAt, sqmOf } from './atlas'
import { loadSettings, saveSettings } from './settings'

// Colours by sky brightness (SQM, darker first). Truly dark sky is left clear.
const BANDS = [[21.9, null], [21.7, '#27337a'], [21.3, '#1f6fb5'], [20.8, '#1f9e6a'], [20.0, '#c9c23a'],
  [19.2, '#e8902a'], [18.4, '#d8432f'], [17.6, '#c42c8f'], [0, '#f4f0ff']]
const RGB = BANDS.map(([, c]) => c && [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
const BY_BYTE = Array.from({ length: 256 }, (_, v) => RGB[BANDS.findIndex(([min]) => sqmOf(artificial(v)) >= min)])
const SIZE = 128 // drawn at half resolution, which the eye does not miss

const Overlay = L.GridLayer.extend({
  createTile(coords, done) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = SIZE
    const map = this._map
    const at = (x, y) => map.unproject([(coords.x + x / SIZE) * 256, (coords.y + y / SIZE) * 256], coords.z)
    const nw = at(0, 0)
    const se = at(SIZE, SIZE)
    sampler({ north: nw.lat, south: se.lat, west: nw.lng, east: se.lng }, coords.z < 6).then((read) => {
      const ctx = canvas.getContext('2d')
      const image = ctx.createImageData(SIZE, SIZE)
      const lons = Array.from({ length: SIZE }, (_, x) => at(x + 0.5, 0).lng)
      for (let y = 0; y < SIZE; y++) {
        const lat = at(0, y + 0.5).lat
        for (let x = 0; x < SIZE; x++) {
          const rgb = BY_BYTE[read(lat, lons[x])]
          if (rgb) image.data.set([...rgb, 255], (y * SIZE + x) * 4)
        }
      }
      ctx.putImageData(image, 0, 0)
      done(null, canvas)
    }).catch((e) => done(e, canvas))
    return canvas
  },
})

export default function LightMap() {
  const box = useRef(null)
  const map = useRef(null)
  const marker = useRef(null)
  const [site, setSite] = useState(null)
  const [query, setQuery] = useState('')
  const [places, setPlaces] = useState(null)
  const [error, setError] = useState('')
  const [used, setUsed] = useState(false)

  async function pick(lat, lon, zoom) {
    setError(''); setUsed(false)
    const lng = ((((lon + 180) % 360) + 360) % 360) - 180
    marker.current.setLatLng([lat, lon]).addTo(map.current)
    if (zoom) map.current.setView([lat, lon], zoom)
    try { setSite(await skyAt(lat, lng)) } catch (e) { setError(e.message) }
  }

  useEffect(() => {
    const { observer } = loadSettings()
    const home = observer.lat !== '' && observer.lon !== '' ? [Number(observer.lat), Number(observer.lon)] : null
    const m = L.map(box.current, { worldCopyJump: true, minZoom: 2 }).setView(home || [30, 0], home ? 8 : 2)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 14,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(m)
    new Overlay({ opacity: 0.55, maxZoom: 14,
      attribution: 'Sky brightness: <a href="https://doi.org/10.5880/GFZ.1.4.2016.001">Falchi et al.</a>, CC BY-NC 4.0' }).addTo(m)
    map.current = m
    marker.current = L.circleMarker([0, 0], { radius: 8, color: '#fff', weight: 2, fillColor: '#d4a24e', fillOpacity: 1 })
    m.on('click', (e) => pick(e.latlng.lat, e.latlng.lng))
    if (home) pick(...home)
    return () => m.remove()
  }, [])

  async function search(e) {
    e.preventDefault()
    if (!query.trim()) return
    setError('')
    try {
      const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name: query.trim(), count: 5 })}`)
      setPlaces((await res.json()).results || [])
    } catch { setError('Place search is unavailable.') }
  }

  function locate() {
    navigator.geolocation?.getCurrentPosition((p) => pick(p.coords.latitude, p.coords.longitude, 10),
      (e) => setError(`Couldn't get your location: ${e.message}`))
  }

  async function use() {
    const settings = loadSettings()
    let alt_m = settings.observer.alt_m
    try {
      const res = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${site.lat.toFixed(2)}&longitude=${site.lon.toFixed(2)}`)
      alt_m = Math.round((await res.json()).elevation[0])
    } catch { /* keep the altitude already entered */ }
    saveSettings({ ...settings,
      observer: { lat: +site.lat.toFixed(5), lon: +site.lon.toFixed(5), alt_m },
      sky: { ...settings.sky, skyKind: 'sqm', sqm: +Math.min(22, Math.max(16, site.sqm)).toFixed(2) } })
    setUsed(true)
  }

  return (
    <div className="app wide">
      <form className="row map-bar" onSubmit={search}>
        <input id="place" className="search" type="search" placeholder="Find a place" aria-label="Find a place"
          value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="ghost" type="submit">Search</button>
        <button className="ghost" type="button" onClick={locate}>My location</button>
      </form>
      {places && (
        <div className="places">
          {places.map((p) => (
            <button key={p.id} className="ghost" onClick={() => { setPlaces(null); pick(p.latitude, p.longitude, 10) }}>
              {[p.name, p.admin1, p.country].filter(Boolean).join(', ')}
            </button>
          ))}
          {!places.length && <span className="muted">No place found.</span>}
        </div>
      )}
      <div className="map-grid">
        <div className="map" ref={box} />
        <aside className="card site">
          {!site && <p className="muted">Click the map to see the sky at that spot.</p>}
          {site && (<>
            <div className="sqm">{site.sqm.toFixed(2)}<small> mag/arcsec²</small></div>
            <div><b>Bortle {site.bortle}</b> (estimated)</div>
            <div className="muted">Artificial light {site.mcd < 0.01 ? site.mcd.toFixed(3) : site.mcd.toFixed(2)} mcd/m²,
              {' '}{site.ratio < 0.1 ? site.ratio.toFixed(2) : site.ratio.toFixed(1)}× the natural sky</div>
            <div className="muted">{site.lat.toFixed(4)}°, {site.lon.toFixed(4)}°</div>
            <button className="primary" onClick={use}>Use this location</button>
            {used && <div>Saved to your setup. <a href="#/tonight">See targets →</a></div>}
          </>)}
          {error && <div className="error">{error}</div>}
          <ul className="legend muted">
            {BANDS.map(([min, colour], i) => (
              <li key={min}><i style={{ background: colour || 'transparent' }} />
                {i === 0 ? `${min} and darker` : min ? `${min} to ${BANDS[i - 1][0]}` : `brighter than ${BANDS[i - 1][0]}`}</li>
            ))}
          </ul>
          <p className="muted">Modelled zenith brightness from 2015 satellite data. A meter at your site beats it,
            and lighting may have changed since.</p>
        </aside>
      </div>
    </div>
  )
}
