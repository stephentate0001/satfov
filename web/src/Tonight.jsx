import { useEffect, useMemo, useState } from 'react'
import { getCameras, getTargets } from './api'
import { imagingField } from './staticSearch'
import { BORTLE_SQM, CAMERA_FILTERS, FILTERS, nightSamples, rankTargets, summariseNight } from './planner'

const TIERS = [['common', 'Commonly imaged'], ['less', 'Less often imaged'], ['rare', 'Rarely imaged']]

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)) || {} } catch { return {} } }
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const time = (d) => (d ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '–')
const localInput = (d) => {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

// Location and optics start from whatever was last used in SatFOV.
function initialForm() {
  const shared = read('satfov-form')
  const saved = read('tonight-form')
  return {
    lat: '', lon: '', ...shared.observer,
    camera: shared.setup?.camera && shared.setup.camera !== '__custom__' ? shared.setup.camera : 'ZWO ASI2600MC Pro',
    focal_mm: shared.setup?.focal_mm ?? 250,
    aperture_mm: shared.setup?.aperture_mm ?? '',
    cameraType: 'osc', filters: { mono: CAMERA_FILTERS.mono, osc: CAMERA_FILTERS.osc },
    skyKind: 'bortle', bortle: 5, sqm: 20,
    minAlt: 30,
    ...saved,
    date: today(),
  }
}

// Carries a target and its window over to the satellite search.
function openInSatfov(form, r) {
  const stored = read('satfov-form')
  const end = new Date(Math.min(r.end.getTime(), r.start.getTime() + 7 * 3600000))
  localStorage.setItem('satfov-form', JSON.stringify({
    ...stored,
    observer: { alt_m: 0, ...stored.observer, lat: form.lat, lon: form.lon },
    ...(stored.setup && { setup: { ...stored.setup, camera: form.camera, focal_mm: form.focal_mm, aperture_mm: form.aperture_mm } }),
    targets: [{ id: crypto.randomUUID(), name: r.name, start: localInput(r.start), end: localInput(end), angle: '', minEl: form.minAlt }],
  }))
  window.location.hash = '#/satfov'
}

export default function Tonight() {
  const [form, setForm] = useState(initialForm)
  const [cameras, setCameras] = useState([])
  const [targets, setTargets] = useState(null)
  const [error, setError] = useState('')
  const [plan, setPlan] = useState(null)
  const set = (patch) => { setForm((f) => ({ ...f, ...patch })); setPlan(null) }

  useEffect(() => { localStorage.setItem('tonight-form', JSON.stringify(form)) }, [form])
  useEffect(() => {
    getCameras().then(setCameras).catch((e) => setError(e.message))
    getTargets().then(setTargets).catch((e) => setError(e.message))
  }, [])

  const camera = cameras.find((c) => c.id === form.camera)
  const frame = useMemo(() => {
    try {
      return camera ? imagingField(camera.width_px, camera.height_px, camera.pixel_um, Number(form.focal_mm),
        1, 1, Number(form.aperture_mm) || null) : null
    } catch { return null }
  }, [camera, form.focal_mm, form.aperture_mm])

  const chosen = form.filters[form.cameraType]
  const sqm = form.skyKind === 'bortle' ? BORTLE_SQM[form.bortle - 1] : Number(form.sqm)

  function useMyLocation() {
    navigator.geolocation?.getCurrentPosition(
      (p) => set({ lat: +p.coords.latitude.toFixed(5), lon: +p.coords.longitude.toFixed(5) }),
      (e) => setError(`Couldn't get your location: ${e.message}`))
  }

  function run() {
    setError('')
    if (form.lat === '' || form.lon === '') return setError('Enter your latitude and longitude.')
    if (!frame) return setError('Enter the focal length.')
    if (!chosen.length) return setError('Tick at least one filter.')
    if (!(sqm >= 16 && sqm <= 22)) return setError('SQM should be between 16 and 22.')
    const samples = nightSamples({ lat: Number(form.lat), lon: Number(form.lon) }, form.date)
    const night = summariseNight(samples)
    const ranked = rankTargets({ samples, targets, sqm, cameraType: form.cameraType, filters: chosen,
      frame, fRatio: frame.f_ratio, minAlt: Number(form.minAlt) || 0 })
    setPlan({ night, ranked })
  }

  const field = (label, key, props = {}) => (
    <label className="field">{label}
      <input type="number" step="any" value={form[key]} onChange={(e) => set({ [key]: e.target.value })} {...props} />
    </label>
  )

  return (
    <div className="app">
      <header className="top">
        <h1>Tonight's Targets</h1>
        <a href="#/">All apps</a>
      </header>

      <section className="card">
        <h2>Night and place</h2>
        <div className="grid">
          {field('Evening of', 'date', { type: 'date' })}
          {field('Latitude (°, + north)', 'lat')}
          {field('Longitude (°, + east)', 'lon')}
          {field('Lowest altitude (°)', 'minAlt')}
          <label className="field">Sky darkness given as
            <select value={form.skyKind} onChange={(e) => set({ skyKind: e.target.value })}>
              <option value="bortle">Bortle class</option>
              <option value="sqm">SQM reading</option>
            </select>
          </label>
          {form.skyKind === 'bortle' ? (
            <label className="field">Bortle class (1 darkest)
              <select value={form.bortle} onChange={(e) => set({ bortle: Number(e.target.value) })}>
                {BORTLE_SQM.map((v, i) => <option key={v} value={i + 1}>{i + 1} (about {v} SQM)</option>)}
              </select>
            </label>
          ) : field('SQM (mag/arcsec²)', 'sqm', { min: 16, max: 22 })}
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="ghost" onClick={useMyLocation}>Use my location</button>
        </div>
      </section>

      <section className="card">
        <h2>Equipment</h2>
        <div className="grid">
          <label className="field" style={{ gridColumn: 'span 2' }}>Camera (sets the frame size)
            <select value={form.camera} onChange={(e) => set({ camera: e.target.value })}>
              {cameras.map((c) => <option key={c.id} value={c.id}>{c.id}</option>)}
            </select>
          </label>
          {field('Focal length (mm)', 'focal_mm')}
          {field('Aperture (mm, optional)', 'aperture_mm')}
          <label className="field">Camera type
            <select value={form.cameraType} onChange={(e) => set({ cameraType: e.target.value })}>
              <option value="osc">Colour (OSC)</option>
              <option value="mono">Mono</option>
            </select>
          </label>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <span className="muted">Filters you have:</span>
          {CAMERA_FILTERS[form.cameraType].map((key) => (
            <label key={key} className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <input type="checkbox" checked={chosen.includes(key)}
                onChange={(e) => set({ filters: { ...form.filters,
                  [form.cameraType]: e.target.checked ? [...chosen, key] : chosen.filter((k) => k !== key) } })} />
              {FILTERS[key].label}
            </label>
          ))}
        </div>
        {frame && <p className="muted" style={{ marginBottom: 0 }}>
          Frame {frame.width_deg.toFixed(2)}° × {frame.height_deg.toFixed(2)}°{frame.f_ratio ? ` · f/${frame.f_ratio.toFixed(1)}` : ''}
        </p>}
        <div className="row" style={{ marginTop: 12, justifyContent: 'flex-end' }}>
          <button className="primary" disabled={!targets || !cameras.length} onClick={run}>Find targets</button>
        </div>
        {error && <div className="error">{error}</div>}
      </section>

      {plan && (
        <>
          <section className="card">
            <h2>The night</h2>
            <div className="facts">
              <span>Dark <b>{time(plan.night.darkStart)} – {time(plan.night.darkEnd)}</b> ({plan.night.darkHours.toFixed(1)} h)</span>
              <span>Moon <b>{plan.night.moonPercent}% lit</b></span>
              <span>Moonrise <b>{time(plan.night.moonrise)}</b></span>
              <span>Moonset <b>{time(plan.night.moonset)}</b></span>
              <span>Dark and moonless <b>{plan.night.moonlessHours.toFixed(1)} h</b></span>
            </div>
            {!plan.ranked.length && <p className="warn">No targets pass tonight. Try a lower altitude limit or another date.</p>}
          </section>
          {TIERS.map(([tier, title]) => {
            const list = plan.ranked.filter((r) => r.tier === tier).slice(0, 10)
            return list.length > 0 && (
              <section className="card" key={tier}>
                <h2>{title}</h2>
                <ol className="picks">
                  {list.map((r) => (
                    <li key={r.name}>
                      <div className="result-head">
                        <h3>{r.label}</h3>
                        <span className="muted">{r.kind} · score <b>{r.score}</b></span>
                      </div>
                      <div className="facts">
                        <span>Use <b>{r.filters.join(', ')}</b></span>
                        <span>{time(r.start)} – {time(r.end)} ({r.hours.toFixed(1)} h, up to {r.maxAlt.toFixed(0)}°)</span>
                        <span>{r.moonSeparation === null ? 'Moon down' : `Moon ${r.moonSeparation.toFixed(0)}° away`}</span>
                        <span>{r.framing}</span>
                      </div>
                      {r.waitFor.length > 0 && <div className="muted">Best saved for when the Moon is down: {r.waitFor.join(', ')}</div>}
                      <button className="link" onClick={() => openInSatfov(form, r)}>Check satellite trails</button>
                    </li>
                  ))}
                </ol>
              </section>
            )
          })}
          <p className="muted">Scores are estimates for comparing targets. Which objects count as common or rare is a judgement call.</p>
        </>
      )}
      <footer className="muted">
        Object data: <a href="https://github.com/mattiaverga/OpenNGC">OpenNGC</a> by Mattia Verga,{' '}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.
      </footer>
    </div>
  )
}
