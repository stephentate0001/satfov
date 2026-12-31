import { useEffect, useState } from 'react'
import { getCameras } from './api'
import { skyAt } from './atlas'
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

  function lookUp() {
    skyAt(Number(observer.lat), Number(observer.lon))
      .then((s) => setSky({ skyKind: 'sqm', sqm: +Math.min(22, Math.max(16, s.sqm)).toFixed(2) }))
      .catch((e) => setError(e.message))
  }

  const input = (label, value, change, props = {}) => (
    <label className="field">{label}
      <input type="number" step="any" value={value} onChange={(e) => change(e.target.value)} {...props} />
    </label>
  )

  return (
    <div className="app">
      <header className="top"><h1>Astrophotography tools</h1></header>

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
          <button className="ghost" onClick={lookUp} disabled={observer.lat === '' || observer.lon === ''}>Fill sky brightness from the map</button>
          <a href="#/map">Choose on the map →</a>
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
          {input('Your longest exposure (s)', sky.maxSub, (maxSub) => setSky({ maxSub }), { min: 1, placeholder: 'no max' })}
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
        <h2>3. Looking through the eyepiece (for visual targets)</h2>
        <div className="grid">
          {input('Telescope aperture (mm)', setup.visualAperture, (visualAperture) => setCam({ visualAperture }),
            { placeholder: setup.aperture_mm ? `${setup.aperture_mm} (as above)` : 'needed' })}
          {input('Telescope focal length (mm)', setup.visualFocal, (visualFocal) => setCam({ visualFocal }),
            { placeholder: setup.focal_mm ? `${setup.focal_mm} (as above)` : 'needed' })}
          <label className="field" style={{ gridColumn: 'span 2' }}>Eyepieces (focal mm / apparent field °)
            <input value={setup.eyepieces} placeholder="25/52, 10/52" onChange={(e) => setCam({ eyepieces: e.target.value })} />
          </label>
          <label className="field">Nebula filter
            <select value={setup.visualFilter} onChange={(e) => setCam({ visualFilter: e.target.value })}>
              <option value="none">None</option>
              <option value="UHC">UHC</option>
              <option value="OIII">OIII</option>
            </select>
          </label>
          <label className="field">Your experience
            <select value={setup.experience} onChange={(e) => setCam({ experience: e.target.value })}>
              <option value="beginner">Beginner</option>
              <option value="some">Some</option>
              <option value="experienced">Experienced</option>
            </select>
          </label>
          {input('Your eye’s pupil (mm, about 7 young, 5 older)', setup.pupil, (pupil) => setCam({ pupil }), { min: 3, max: 8 })}
        </div>
        <h3>For your star charts</h3>
        <div className="grid">
          <label className="field" style={{ gridColumn: 'span 2' }}>Finder
            <select value={setup.finderType} onChange={(e) => setCam({ finderType: e.target.value })}>
              <option value="raci">Right-angle, correct image (upright)</option>
              <option value="reddot">Red dot or Telrad (upright)</option>
              <option value="straight">Straight-through (upside down)</option>
            </select>
          </label>
          {input('Finder field (°)', setup.finderField, (finderField) => setCam({ finderField }), { min: 2, max: 10 })}
          <label className="field" style={{ gridColumn: 'span 2' }}>Through the telescope
            <select value={setup.telescopeView} onChange={(e) => setCam({ telescopeView: e.target.value })}>
              <option value="reflector">Reflector: turned 180°</option>
              <option value="diagonal">Refractor or SCT with star diagonal: mirrored</option>
              <option value="upright">Upright, the right way round</option>
            </select>
          </label>
          <label className="field">Chart paper
            <select value={setup.paper} onChange={(e) => setCam({ paper: e.target.value })}>
              <option value="letter">Letter</option>
              <option value="a4">A4</option>
            </select>
          </label>
        </div>
        <a href="#/visual">Show visual targets →</a>
      </section>

      <section className="card">
        <h2>4. When you can observe</h2>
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

      <div className="row" style={{ marginTop: 20 }}>
        <a className={`primary-link${problem ? ' off' : ''}`} href={problem ? undefined : '#/tonight'}>Show my targets →</a>
      </div>
      {(error || problem) && <div className="error">{error || problem}</div>}
    </div>
  )
}
