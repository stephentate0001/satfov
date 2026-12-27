import { useEffect, useState } from 'react'
import { getCameras } from './api'
import ThemeToggle from './ThemeToggle'
import { day, MAX_NIGHTS } from './nights'
import { BORTLE_SQM, CAMERA_FILTERS, FILTERS } from './planner'
import { frameFor, loadSettings, missing, saveSettings, wellDepth } from './settings'

export default function Setup() {
  const [form, setForm] = useState(loadSettings)
  const [cameras, setCameras] = useState([])
  const [error, setError] = useState('')
  const { observer, setup, sky } = form
  const patch = (part) => (change) => setForm((f) => ({ ...f, [part]: { ...f[part], ...change } }))
  const setObs = patch('observer')
  const setCam = patch('setup')
  const setSky = patch('sky')

  useEffect(() => { saveSettings(form) }, [form])
  useEffect(() => { getCameras().then(setCameras).catch((e) => setError(e.message)) }, [])

  const frame = frameFor(setup, cameras)
  const chosen = sky.filters[sky.cameraType]
  const problem = cameras.length ? missing(form, frame) : 'Loading cameras…'

  function useMyLocation() {
    navigator.geolocation?.getCurrentPosition(
      (p) => setObs({ lat: +p.coords.latitude.toFixed(5), lon: +p.coords.longitude.toFixed(5) }),
      (e) => setError(`Couldn't get your location: ${e.message}`))
  }

  const input = (label, value, change, props = {}) => (
    <label className="field">{label}
      <input type="number" step="any" value={value} onChange={(e) => change(e.target.value)} {...props} />
    </label>
  )

  return (
    <div className="app">
      <header className="top"><h1>Astrophotography tools</h1><span className="sub" /><ThemeToggle /></header>

      <section className="card">
        <h2>1. Where you are</h2>
        <div className="grid">
          {input('Latitude (°, + north)', observer.lat, (lat) => setObs({ lat }))}
          {input('Longitude (°, + east)', observer.lon, (lon) => setObs({ lon }))}
          {input('Altitude (m)', observer.alt_m, (alt_m) => setObs({ alt_m }))}
          <label className="field">Sky darkness given as
            <select value={sky.skyKind} onChange={(e) => setSky({ skyKind: e.target.value })}>
              <option value="bortle">Bortle class</option>
              <option value="sqm">SQM reading</option>
            </select>
          </label>
          {sky.skyKind === 'bortle' ? (
            <label className="field">Bortle class (1 darkest)
              <select value={sky.bortle} onChange={(e) => setSky({ bortle: Number(e.target.value) })}>
                {BORTLE_SQM.map((v, i) => <option key={v} value={i + 1}>{i + 1} (about {v} SQM)</option>)}
              </select>
            </label>
          ) : input('SQM (mag/arcsec²)', sky.sqm, (sqm) => setSky({ sqm }), { min: 16, max: 22 })}
          {input('Lowest target altitude (°)', sky.minAlt, (minAlt) => setSky({ minAlt }))}
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="ghost" onClick={useMyLocation}>Use my location</button>
        </div>
      </section>

      <section className="card">
        <h2>2. Your equipment</h2>
        <div className="grid">
          <label className="field" style={{ gridColumn: 'span 2' }}>Camera
            <select value={setup.camera} onChange={(e) => setCam({ camera: e.target.value })}>
              {cameras.map((c) => <option key={c.id} value={c.id}>{c.id}</option>)}
              <option value="__custom__">Other camera (enter sensor)…</option>
            </select>
          </label>
          {setup.camera === '__custom__' && (<>
            <label className="field">Sensor pixels (W×H)
              <input placeholder="6000x4000" value={setup.sensor_px} onChange={(e) => setCam({ sensor_px: e.target.value })} />
            </label>
            {input('Pixel size (µm)', setup.pixel_um, (pixel_um) => setCam({ pixel_um }))}
          </>)}
          {input('Focal length (mm)', setup.focal_mm, (focal_mm) => setCam({ focal_mm }))}
          {input('Aperture (mm, optional)', setup.aperture_mm, (aperture_mm) => setCam({ aperture_mm }))}
          {input('Reducer / Barlow (×)', setup.reducer, (reducer) => setCam({ reducer }), { placeholder: 'none' })}
          {input('Camera read noise (e⁻)', sky.readNoise, (readNoise) => setSky({ readNoise }), { min: 0.5 })}
          {input('Well depth at your gain (e⁻)', sky.wellE, (wellE) => setSky({ wellE }),
            { min: 100, placeholder: wellDepth({}, setup, cameras) ? `${wellDepth({}, setup, cameras)} (from sensor)` : 'unknown' })}
          {input('Stars may clip if brighter than mag', sky.clipMag, (clipMag) => setSky({ clipMag }), { min: 4, max: 18 })}
          {input('Longest broadband exposure (s)', sky.maxBroad, (maxBroad) => setSky({ maxBroad }), { min: 1, placeholder: 'automatic' })}
          {input('Longest narrowband exposure (s)', sky.maxNarrow, (maxNarrow) => setSky({ maxNarrow }), { min: 1, placeholder: 'automatic' })}
          <label className="field">Camera type
            <select value={sky.cameraType} onChange={(e) => setSky({ cameraType: e.target.value })}>
              <option value="osc">Colour (OSC)</option>
              <option value="mono">Mono</option>
            </select>
          </label>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <span className="muted">Filters you have:</span>
          {CAMERA_FILTERS[sky.cameraType].map((key) => (
            <label key={key} className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <input type="checkbox" checked={chosen.includes(key)}
                onChange={(e) => setSky({ filters: { ...sky.filters,
                  [sky.cameraType]: e.target.checked ? [...chosen, key] : chosen.filter((k) => k !== key) } })} />
              {FILTERS[key].label}
            </label>
          ))}
        </div>
        {frame && <p className="muted" style={{ marginBottom: 0 }}>
          Frame {frame.width_deg.toFixed(2)}° × {frame.height_deg.toFixed(2)}°{frame.f_ratio ? ` · f/${frame.f_ratio.toFixed(1)}` : ''}
        </p>}
      </section>

      <section className="card">
        <h2>3. When you can image</h2>
        <div className="grid">
          <label className="field">First night
            <input type="date" value={sky.firstNight || day(new Date())} min={day(new Date())}
              onChange={(e) => setSky({ firstNight: e.target.value })} />
          </label>
          {input('Number of nights', sky.nights, (nights) => setSky({ nights }), { min: 1, max: MAX_NIGHTS, step: 1 })}
          <label className="field">Start time (blank = dusk)
            <input type="time" value={sky.startTime} onChange={(e) => setSky({ startTime: e.target.value })} />
          </label>
          <label className="field">End time (blank = dawn)
            <input type="time" value={sky.endTime} onChange={(e) => setSky({ endTime: e.target.value })} />
          </label>
        </div>
      </section>

      <h2>4. Choose a tool</h2>
      <div className="apps">
        <a className={`card app-link${problem ? ' off' : ''}`} href={problem ? undefined : '#/tonight'}>
          <h2>Tonight's Targets →</h2>
          <p className="muted">What to image, and on which night.</p>
        </a>
        <a className="card app-link" href="#/satfov">
          <h2>Satellite FOV counter →</h2>
          <p className="muted">Which satellites will cross your field.</p>
        </a>
      </div>
      {(error || problem) && <div className="error">{error || problem}</div>}
    </div>
  )
}
