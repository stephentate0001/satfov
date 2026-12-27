import { useEffect, useMemo, useState } from 'react'
import { getCameras, getFov, getStatus, runSearch } from './api'
import Results from './Results'
import { DEFAULT_SETUP } from './settings'
import TargetPicker from './TargetPicker'
import ThemeToggle from './ThemeToggle'

// ---- helpers ---------------------------------------------------------------

const pad = (n) => String(n).padStart(2, '0')
// Value for <input type="datetime-local"> in the browser's own time zone.
const toLocalInput = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`

function tonight(startHour = 20, hours = 7) {
  const s = new Date()
  s.setHours(startHour, 0, 0, 0)
  const e = new Date(s.getTime() + hours * 3600000)
  return [toLocalInput(s), toLocalInput(e)]
}

function newTarget(name = '') {
  const [start, end] = tonight()
  return { id: crypto.randomUUID(), name, start, end, angle: '', minEl: 0 }
}

const DEFAULTS = {
  observer: { lat: '', lon: '', alt_m: 0 },
  fieldKind: 'camera',
  radius: 1,
  setup: DEFAULT_SETUP,
  targets: [newTarget('M42')],
  maxHours: 7,
}

function useStored(key, initial) {
  const [v, setV] = useState(() => {
    try { return { ...initial, ...JSON.parse(localStorage.getItem(key)) } } catch { return initial }
  })
  useEffect(() => { localStorage.setItem(key, JSON.stringify(v)) }, [key, v])
  return [v, setV]
}

const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v))

function setupBody(setup) {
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

// A card that opens and closes; when closed its header shows the current setting.
function Panel({ title, summary, startOpen = false, children }) {
  const [open, setOpen] = useState(startOpen)
  return (
    <details className="card panel" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <h2>{title}</h2>
        {!open && <span className="muted">{summary}</span>}
      </summary>
      {children}
    </details>
  )
}

// ---- component -------------------------------------------------------------

export default function App() {
  const [form, setForm] = useStored('satfov-form', DEFAULTS)
  const [cameras, setCameras] = useState([])
  const [status, setStatus] = useState(null)
  const [fov, setFov] = useState(null)
  const [fovError, setFovError] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [results, setResults] = useState(null)
  const [geoMsg, setGeoMsg] = useState('')

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const setSetup = (patch) => setForm((f) => ({ ...f, setup: { ...f.setup, ...patch } }))
  const setObs = (patch) => setForm((f) => ({ ...f, observer: { ...f.observer, ...patch } }))
  const setTarget = (id, patch) =>
    setForm((f) => ({ ...f, targets: f.targets.map((t) => (t.id === id ? { ...t, ...patch } : t)) }))

  useEffect(() => {
    getCameras().then(setCameras).catch(() => {})
    getStatus().then(setStatus).catch(() => {})
  }, [])

  // Live field-of-view readout while editing the setup.
  useEffect(() => {
    if (form.fieldKind !== 'camera') return
    const id = setTimeout(() => {
      getFov(setupBody(form.setup)).then((r) => { setFov(r); setFovError('') })
        .catch((e) => { setFov(null); setFovError(e.message) })
    }, 250)
    return () => clearTimeout(id)
  }, [form.setup, form.fieldKind])

  const byMaker = useMemo(() => {
    const g = {}
    for (const c of cameras) (g[c.manufacturer] ||= []).push(c)
    return g
  }, [cameras])

  function useMyLocation() {
    if (!navigator.geolocation) { setGeoMsg('Location is not available in this browser.'); return }
    setGeoMsg('Finding your location…')
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setObs({ lat: +p.coords.latitude.toFixed(5), lon: +p.coords.longitude.toFixed(5),
          ...(p.coords.altitude != null && { alt_m: Math.round(p.coords.altitude) }) })
        setGeoMsg(`Located to within about ${Math.round(p.coords.accuracy)} m.`)
      },
      (e) => setGeoMsg(`Couldn't get your location: ${e.message}`),
      { enableHighAccuracy: true, timeout: 15000 },
    )
  }

  async function search() {
    setError(''); setResults(null)
    if (form.observer.lat === '' || form.observer.lon === '') {
      setError('Enter your latitude and longitude (or use your location).'); return
    }
    const targets = form.targets.filter((t) => t.name.trim())
    if (!targets.length) { setError('Add at least one target.'); return }
    const body = {
      observer: { lat: Number(form.observer.lat), lon: Number(form.observer.lon),
        alt_m: Number(form.observer.alt_m) || 0 },
      field: form.fieldKind === 'camera'
        ? { kind: 'camera', setup: setupBody(form.setup) }
        : { kind: 'circle', radius_deg: Number(form.radius) },
      targets: targets.map((t) => ({
        name: t.name.trim(),
        start: new Date(t.start).toISOString(),
        end: new Date(t.end).toISOString(),
        angle_deg: t.angle === '' ? null : Number(t.angle),
        min_el_deg: Number(t.minEl) || 0,
      })),
      max_hours: Number(form.maxHours) || 7,
    }
    setBusy(true); setProgress(0)
    try { setResults(await runSearch(body, setProgress)) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  const s = form.setup

  const hasLocation = form.observer.lat !== '' && form.observer.lon !== ''
  const locationSummary = hasLocation ? `${form.observer.lat}°, ${form.observer.lon}°` : 'Not set'
  const fieldSummary = form.fieldKind === 'circle'
    ? `Circle, radius ${form.radius}°`
    : [s.camera === '__custom__' ? 'Other camera' : s.camera, `${s.focal_mm} mm`, fov?.summary]
      .filter(Boolean).join(' · ')

  return (
    <div className="app">
      <header className="top">
        <h1>Satellite FOV counter</h1>
        <span className="muted sub">
          {status ? `${status.objects.toLocaleString()} active satellites loaded` : 'Loading orbit data…'}
          {' · '}Times in your time zone ({tz})
        </span>
        <a href="#/">Setup</a>
        <ThemeToggle />
      </header>

      <Panel title="Where you are" summary={locationSummary} startOpen={!hasLocation}>
        <div className="grid">
          <label className="field">Latitude (°, + north)
            <input type="number" step="any" value={form.observer.lat} onChange={(e) => setObs({ lat: e.target.value })} />
          </label>
          <label className="field">Longitude (°, + east)
            <input type="number" step="any" value={form.observer.lon} onChange={(e) => setObs({ lon: e.target.value })} />
          </label>
          <label className="field">Altitude (m)
            <input type="number" step="any" value={form.observer.alt_m} onChange={(e) => setObs({ alt_m: e.target.value })} />
          </label>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="ghost" onClick={useMyLocation}>Use my location</button>
          <span className="muted">{geoMsg}</span>
        </div>
      </Panel>

      <Panel title="Field of view" summary={fieldSummary}>
        <div className="row">
          <div className="seg">
            <button className={form.fieldKind === 'camera' ? 'on' : ''} onClick={() => set({ fieldKind: 'camera' })}>Camera frame</button>
            <button className={form.fieldKind === 'circle' ? 'on' : ''} onClick={() => set({ fieldKind: 'circle' })}>Circle</button>
          </div>
        </div>
        {form.fieldKind === 'circle' ? (
          <div className="grid" style={{ marginTop: 12 }}>
            <label className="field">Radius (°)
              <input type="number" step="any" min="0" value={form.radius} onChange={(e) => set({ radius: e.target.value })} />
            </label>
          </div>
        ) : (
          <>
            <div className="grid" style={{ marginTop: 12 }}>
              <label className="field" style={{ gridColumn: 'span 2' }}>Camera
                <select value={s.camera} onChange={(e) => setSetup({ camera: e.target.value })}>
                  {Object.entries(byMaker).map(([maker, list]) => (
                    <optgroup key={maker} label={maker}>
                      {list.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.model} — {c.width_px}×{c.height_px}, {c.pixel_um} µm{c.user ? ' (yours)' : ''}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  <option value="__custom__">Other camera (enter sensor)…</option>
                </select>
              </label>
              {s.camera === '__custom__' && (<>
                <label className="field">Sensor pixels (W×H)
                  <input placeholder="6000x4000" value={s.sensor_px} onChange={(e) => setSetup({ sensor_px: e.target.value })} />
                </label>
                <label className="field">Pixel size (µm)
                  <input type="number" step="any" value={s.pixel_um} onChange={(e) => setSetup({ pixel_um: e.target.value })} />
                </label>
              </>)}
              <label className="field">Focal length (mm)
                <input type="number" step="any" value={s.focal_mm} onChange={(e) => setSetup({ focal_mm: e.target.value })} />
              </label>
              <label className="field">Aperture (mm, optional)
                <input type="number" step="any" value={s.aperture_mm} onChange={(e) => setSetup({ aperture_mm: e.target.value })} />
              </label>
              <label className="field">Reducer / Barlow (×)
                <input type="number" step="any" placeholder="none" value={s.reducer} onChange={(e) => setSetup({ reducer: e.target.value })} />
              </label>
              <label className="field">Binning
                <select value={s.binning} onChange={(e) => setSetup({ binning: Number(e.target.value) })}>
                  {[1, 2, 3, 4].map((b) => <option key={b} value={b}>{b}×{b}</option>)}
                </select>
              </label>
              <label className="field" title="Position angle of the image's up edge, from north through east — as reported by plate solvers">
                Rotation angle (°)
                <input type="number" step="any" value={s.angle_deg} onChange={(e) => setSetup({ angle_deg: e.target.value })} />
              </label>
              <label className="field">Typical seeing (″)
                <input type="number" step="any" value={s.seeing_arcsec} onChange={(e) => setSetup({ seeing_arcsec: e.target.value })} />
              </label>
            </div>
            <div className="fovbox">
              {fov ? (<>
                <b>{fov.width_deg >= 1 ? `${fov.width_deg.toFixed(2)}° × ${fov.height_deg.toFixed(2)}°`
                  : `${(fov.width_deg * 60).toFixed(1)}′ × ${(fov.height_deg * 60).toFixed(1)}′`}</b>
                {' · '}{fov.scale_arcsec_px.toFixed(2)}″/px · effective focal length {fov.effective_focal_mm.toFixed(0)} mm
                {fov.f_ratio ? ` · f/${fov.f_ratio.toFixed(1)}` : ''}
                <div className="muted" style={{ marginTop: 4 }}>Sampling: {fov.sampling}</div>
              </>) : <span className="error" style={{ margin: 0 }}>{fovError || 'Calculating…'}</span>}
            </div>
          </>
        )}
      </Panel>

      <section className="card">
        <h2>Targets</h2>
        <div className="targets-scroll">
        <table className="targets">
          <thead>
            <tr><th style={{ width: '28%' }}>Object</th><th>Start</th><th>End</th>
              {form.fieldKind === 'camera' && <th style={{ width: 90 }} title="Leave blank to use the setup's angle">Angle °</th>}
              <th style={{ width: 80 }}>Min el °</th><th /></tr>
          </thead>
          <tbody>
            {form.targets.map((t) => (
              <tr key={t.id}>
                <td data-label="Object"><TargetPicker value={t.name} onChange={(v) => setTarget(t.id, { name: v })} /></td>
                <td data-label="Start"><input type="datetime-local" value={t.start} onChange={(e) => setTarget(t.id, { start: e.target.value })} /></td>
                <td data-label="End"><input type="datetime-local" value={t.end} onChange={(e) => setTarget(t.id, { end: e.target.value })} /></td>
                {form.fieldKind === 'camera' && (
                  <td data-label="Angle °"><input type="number" step="any" placeholder={String(s.angle_deg)} value={t.angle}
                    onChange={(e) => setTarget(t.id, { angle: e.target.value })} /></td>
                )}
                <td data-label="Min el °"><input type="number" step="any" value={t.minEl} onChange={(e) => setTarget(t.id, { minEl: e.target.value })} /></td>
                <td>
                  {form.targets.length > 1 && (
                    <button className="ghost" aria-label="Remove target"
                      onClick={() => set({ targets: form.targets.filter((x) => x.id !== t.id) })}>✕</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        <div className="row" style={{ marginTop: 10, justifyContent: 'space-between' }}>
          <div className="row">
            <button className="ghost" onClick={() => {
              const last = form.targets[form.targets.length - 1]
              const t = newTarget()
              if (last) { t.start = last.end; t.end = toLocalInput(new Date(new Date(last.end).getTime() + 3 * 3600000)) }
              set({ targets: [...form.targets, t] })
            }}>+ Add target</button>
            <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              Longest window (h)
              <input type="number" step="any" min="0.5" style={{ width: 70 }} value={form.maxHours}
                onChange={(e) => set({ maxHours: e.target.value })} />
            </label>
          </div>
          <button className="primary" disabled={busy} onClick={search}>
            {busy ? `Searching… ${Math.round(progress * 100)}%` : 'Find satellites'}
          </button>
        </div>
        {error && <div className="error">{error}</div>}
      </section>

      {results && <Results results={results} />}

      <footer className="muted">
        Object data: <a href="https://github.com/mattiaverga/OpenNGC">OpenNGC</a> by Mattia Verga,{' '}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>. Orbits: CelesTrak.
      </footer>
    </div>
  )
}
