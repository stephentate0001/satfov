import { useEffect, useState } from 'react'
import { Observer, Equator, Horizon, Body } from 'astronomy-engine'
import { getTargets } from './api'
import { moonlight, nanolambert, NATURAL_SQM, separationDeg, skySample } from './planner'
import { LABELS, SKY_OVER_READ, skyElectrons, skyMagnitude } from './schedule'
import { loadSettings, skySqm } from './settings'
import { lookupTarget } from './staticSearch'
import { frameInfo, readFrame } from './subFile'
import { compare, measure, mismatches } from './subStats'
import TargetPicker from './TargetPicker'

const BROAD = ['L', 'R', 'G', 'B', 'colour']
const COLOURS = { mono: 'Mono', G: 'Green', R: 'Red', B: 'Blue' }
const FIELDS = [['seconds', 'Exposure (s)'], ['focal', 'Focal length (mm)'], ['aperture', 'Aperture (mm)'], ['pixel', 'Pixel size (µm)']]

async function load(file) {
  const frame = readFrame(await file.arrayBuffer())
  const info = frameInfo(frame)
  return { info, stats: measure(frame, info.bayerPattern), name: file.name }
}

const pct = (share) => `${Math.round(share * 100)}%`
const digits = (v, n = 1) => (v === null || v === undefined || !Number.isFinite(v) ? '–' : v.toFixed(n))

function verdict(ratio, seconds) {
  if (ratio === null) return null
  const wanted = ratio > 0.02 ? (seconds * SKY_OVER_READ) / ratio : null
  const about = wanted && `about ${wanted < 20 ? Math.max(1, Math.round(wanted)) : Math.round(wanted / 5) * 5} s`
  if (ratio < 0.02) return { title: 'Far too short to tell', text: 'The sky adds no measurable noise over the dark or bias frame. Try a much longer exposure and check it again.' }
  if (ratio < SKY_OVER_READ / 2) return { title: 'Too short', text: `Read noise is costing you. For this sky and filter, shoot ${about}.` }
  if (ratio < SKY_OVER_READ * 3) return { title: 'Good', text: `The sky swamps the read noise well enough. The target figure is ${about}.` }
  return { title: 'Longer than needed', text: `${about} would be enough against read noise. Shorter subs keep more star colour and lose less to a bad frame.` }
}

// What the planner expects for the sky at this moment and place.
function predict(info, target, observer, settings) {
  if (!info.time || !target || observer.lat === null || observer.lon === null) return null
  const place = new Observer(observer.lat, observer.lon, 0)
  const s = skySample(place, info.time)
  const alt = Horizon(info.time, place, target.ra / 15, target.dec, 'normal').altitude
  const natural = nanolambert(NATURAL_SQM)
  const pollution = Math.max(0, nanolambert(skySqm(settings.sky)) - natural)
  const separation = separationDeg(target.ra, target.dec, s.moonRa, s.moonDec)
  const moon = moonlight(s.phaseAngle, s.moonAlt, alt, separation)
  const sun = Equator(Body.Sun, info.time, place, true, true)
  return { alt, separation, moonAlt: s.moonAlt, sunAlt: Horizon(info.time, place, sun.ra, sun.dec, 'normal').altitude,
    moonPercent: Math.round(50 * (1 + Math.cos(s.phaseAngle * Math.PI / 180))), sky: natural + pollution + moon }
}

export default function SubCheck() {
  const [settings] = useState(loadSettings)
  const [targets, setTargets] = useState([])
  const [sub, setSub] = useState(null)
  const [dark, setDark] = useState(null)
  const [values, setValues] = useState({})
  const [name, setName] = useState('')
  const [manual, setManual] = useState({ level: '', readNoise: '', egain: '' })
  const [busy, setBusy] = useState('')
  const [errors, setErrors] = useState({})

  useEffect(() => { getTargets().then(setTargets).catch((e) => setErrors((x) => ({ ...x, list: e.message }))) }, [])

  async function choose(which, file) {
    if (!file) return
    setBusy(which)
    setErrors((x) => ({ ...x, [which]: '' }))
    const set = which === 'sub' ? setSub : setDark
    try {
      const loaded = await load(file)
      set(loaded)
      if (which === 'sub') {
        const i = loaded.info
        setValues({ seconds: i.seconds, focal: i.focal, aperture: i.aperture, pixel: i.pixel, filter: i.filter })
        setName(i.object.replace(/_(mosaic|sub).*$/i, ''))
      }
    } catch (e) {
      set(null)
      setErrors((x) => ({ ...x, [which]: e.message }))
    }
    setBusy('')
  }

  const info = sub?.info
  // The catalogue object named, if there is one.
  let named = null
  if (name.trim() && targets.length) {
    try { named = lookupTarget(name.trim(), targets) } catch { named = null }
  }
  // Where the telescope pointed: the header's coordinates while the name is the
  // header's own, otherwise the object the user picked.
  const fromHeader = info && info.ra !== null && info.dec !== null
  const ownName = info && name === info.object.replace(/_(mosaic|sub).*$/i, '')
  const target = fromHeader && (ownName || !named) ? { ra: info.ra, dec: info.dec, from: 'the file’s coordinates' }
    : named ? { ra: named.ra_deg, dec: named.dec_deg, from: named.label } : null
  const apart = named && fromHeader && ownName ? separationDeg(info.ra, info.dec, named.ra_deg, named.dec_deg) : 0

  const home = settings.observer
  const observer = info && info.lat !== null && info.lon !== null ? { lat: info.lat, lon: info.lon }
    : { lat: home.lat === '' ? null : Number(home.lat), lon: home.lon === '' ? null : Number(home.lon) }
  const expected = info && predict(info, target, observer, settings)

  const wrong = sub && dark ? mismatches(info, dark.info) : []
  const typed = manual.level !== '' && manual.readNoise > 0 && manual.egain > 0
  // A dark cut off at zero has lost both its level and its noise.
  const cutOff = dark && dark.stats.zeros > 0.01
  const usable = dark && !wrong.length && !cutOff
  // EGAIN counts the camera's own steps, which the file may have multiplied up.
  const egain = info?.egain ? info.egain / sub.stats.step : ''
  const results = sub && (usable || typed) ? sub.stats.planes.map((p) => {
    const match = usable && dark.stats.planes.find((d) => d.colour === p.colour)
    const base = match ? { level: match.median, noise: match.noise }
      : { level: Number(manual.level), noise: manual.readNoise / manual.egain }
    return { ...p, ...compare(p, base, match ? egain : Number(manual.egain)) }
  }) : null
  const main = results?.[0] // green for a colour camera
  const seconds = Number(values.seconds)
  const advice = main && seconds > 0 ? verdict(main.ratio, seconds) : null

  const optics = values.pixel > 0 && values.focal > 0 && values.aperture > 0
    ? { scale: (206.265 * values.pixel) / values.focal, focalMm: Number(values.focal), fRatio: values.focal / values.aperture } : null
  const key = values.filter
  const predictedRate = expected && optics && key ? skyElectrons(key, expected.sky, optics) : null
  const measuredRate = main?.electrons && seconds > 0 ? main.electrons / seconds : null
  // Sky brightness that would give the measured rate. Only for broad filters.
  const sqm = measuredRate && predictedRate && BROAD.includes(key)
    ? skyMagnitude(expected.sky) - 2.5 * Math.log10(measuredRate / predictedRate) : null

  const picker = (which, label, hint) => (
    <label className="field">{label}
      <input type="file" accept=".fit,.fits,.fts,.xisf" onChange={(e) => choose(which, e.target.files[0])} />
      <span className="muted">{busy === which ? 'Reading…' : hint}</span>
      {errors[which] && <span className="error">{errors[which]}</span>}
    </label>
  )
  const stat = (label, value) => <div className="tile card"><div className="label">{label}</div><div className="value">{value}</div></div>

  return (
    <div className="app">
      <header className="top"><h1>Check my sub</h1></header>
      <p className="muted">Was your exposure long enough, and how bright was the sky? Your files are read in the browser and not uploaded.</p>

      <section className="card">
        <h2>1. Your files</h2>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
          {picker('sub', 'A single raw sub (FITS or XISF)', 'Straight from the camera, not calibrated or stacked.')}
          {picker('dark', 'A dark or bias frame', 'Same camera, gain and offset. A dark of the same length is best.')}
        </div>
        {wrong.length > 0 && <p className="warn">This dark or bias frame cannot be used: it differs from the sub in {wrong.join(', ')}.</p>}
        {cutOff && <p className="warn">This dark or bias frame cannot be used: {pct(dark.stats.zeros)} of its pixels are zero, so its level and noise are cut off. Raise the camera’s offset and take it, and your subs, at the same setting.</p>}
        {!usable && <details style={{ marginTop: 10 }}>
          <summary className="muted">No usable dark or bias frame? Enter the figures instead</summary>
          <div className="grid" style={{ marginTop: 8 }}>
            {[['level', 'Bias level (ADU, 16-bit)'], ['readNoise', 'Read noise (e⁻)'], ['egain', 'Electrons per ADU']].map(([k, label]) => (
              <label key={k} className="field">{label}
                <input type="number" step="any" value={manual[k]} onChange={(e) => setManual({ ...manual, [k]: e.target.value })} />
              </label>
            ))}
          </div>
        </details>}
      </section>

      {sub && <section className="card">
        <h2>2. What was shot</h2>
        <div className="grid">
          <label className="field" style={{ gridColumn: 'span 2' }}>Target (search, or type “ra 83.6 dec -5.4” in degrees)
            <TargetPicker value={name} onChange={setName} />
          </label>
          {FIELDS.map(([k, label]) => (
            <label key={k} className="field">{label}
              <input type="number" step="any" value={values[k] ?? ''} onChange={(e) => setValues({ ...values, [k]: e.target.value })} />
            </label>
          ))}
          <label className="field">Filter{info.filterName && ` (file says “${info.filterName}”)`}
            <select value={values.filter || ''} onChange={(e) => setValues({ ...values, filter: e.target.value })}>
              <option value="">Choose…</option>
              {Object.entries(LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>
          {info.time ? info.time.toLocaleString() : 'No capture time in the file, so there is no prediction.'}
          {info.camera && ` · ${info.camera}`}
          {target ? ` · position from ${target.from}` : ' · no position: search for the target above'}
          {expected && ` · target ${digits(expected.alt, 0)}° high · Moon ${expected.moonAlt > 0 ? `${expected.moonPercent}% lit, ${digits(expected.separation, 0)}° away` : 'down'}`}
        </p>
        {apart > 3 && <p className="warn">The file’s coordinates are {digits(apart, 0)}° from {named.label}. The coordinates are being used.</p>}
        {expected && expected.sunAlt > -15 && <p className="warn">The sky was not fully dark when this was taken (Sun at {digits(expected.sunAlt, 0)}°).</p>}
      </section>}

      {sub && !results && <p className="muted">Add a matching dark or bias frame to get the result.</p>}

      {results && <>
        {advice && <section className="card">
          <h2>Exposure: {advice.title}</h2>
          <p style={{ margin: 0 }}>{advice.text}</p>
        </section>}
        {sub.stats.clipped > 0.001 && <p className="warn">{digits(sub.stats.clipped * 100, 2)}% of pixels are at or near full. Check star cores and bright nebulosity; longer subs will make this worse.</p>}
        <div className="tiles">
          {stat('Sky noise ÷ read noise, squared', digits(main.ratio))}
          {stat('Measured sky (e⁻/pixel/s)', digits(measuredRate, 3))}
          {stat('Planner expects (e⁻/pixel/s)', digits(predictedRate, 3))}
          {sqm !== null && stat('Estimated sky (mag/arcsec²)', digits(sqm))}
        </div>
        <section className="card">
          <h2>Measurements</h2>
          <div className="table-scroll"><table className="crossings">
            <thead><tr><th>Pixels</th><th>Median (ADU)</th><th>Sky (ADU)</th><th>Noise (ADU)</th><th>Ratio</th></tr></thead>
            <tbody>{results.map((r) => (
              <tr key={r.colour}><td>{COLOURS[r.colour]}</td><td>{r.median}</td><td>{digits(r.signal, 0)}</td><td>{digits(r.noise)}</td><td>{digits(r.ratio)}</td></tr>
            ))}</tbody>
          </table></div>
          <p className="muted">
            {main.egain ? `${digits(main.egain, 3)} e⁻ per ADU (${main.egainMeasured ? 'worked out from the noise' : egain ? 'from the file' : 'as entered'}), read noise ${digits(main.readNoise)} e⁻.`
              : 'The sky is too faint in this sub to work out electrons per ADU, so there are no electron figures.'}
            {' '}The exposure verdict uses only the two files. The electron and sky brightness figures are estimates: the planner assumes a typical sensor sensitivity and filter width, and your sky setting from the Setup page.
          </p>
        </section>
      </>}
    </div>
  )
}
