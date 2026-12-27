import { useEffect, useMemo, useState } from 'react'
import { getCameras, getTargets } from './api'
import { FILTERS, nightSamples, rankTargets, summariseNight } from './planner'
import { frameFor, loadSettings, missing, setTarget, skySqm } from './settings'
import ImagingPlan from './ImagingPlan'
import { AltitudeChart, MoonPhase, SkyImage } from './TargetGraphics'

const TIERS = [['common', 'Commonly imaged'], ['less', 'Less often imaged'], ['rare', 'Rarely imaged']]

const pad = (n) => String(n).padStart(2, '0')
const day = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const time = (d) => (d ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '–')
const localInput = (d) => `${day(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`

// Carries a target and its window over to the satellite search.
function openInSatfov(r, minAlt) {
  const end = new Date(Math.min(r.end.getTime(), r.start.getTime() + 7 * 3600000))
  setTarget({ id: crypto.randomUUID(), name: r.name, start: localInput(r.start), end: localInput(end), angle: '', minEl: minAlt })
  window.location.hash = '#/satfov'
}

function TargetCard({ r, frame, closeUp, minAlt }) {
  return (
    <article className="card pick">
      <SkyImage r={r} frame={frame} closeUp={closeUp} />
      <h3>{r.label}</h3>
      <div className="muted">{r.kind}</div>
      <div className="score" title="Estimated score out of 100">
        <span style={{ width: `${r.score}%` }} /><b>{r.score}</b>
      </div>
      <div className="chips">{r.filters.map((f) => <span key={f} className="chip">{f}</span>)}</div>
      <AltitudeChart curve={r.curve} minAlt={minAlt} />
      <div className="muted">{time(r.start)} – {time(r.end)} · up to {r.maxAlt.toFixed(0)}°</div>
      <div className="muted">{r.moonSeparation === null ? 'Moon down' : `Moon ${r.moonSeparation.toFixed(0)}° away`} · {r.framing}</div>
      {r.waitFor.length > 0 && <div className="muted">Wait for moonless sky: {r.waitFor.join(', ')}</div>}
      {r.plan && <ImagingPlan plan={r.plan} assumedOptics={!frame.f_ratio} />}
      <button className="link" onClick={() => openInSatfov(r, minAlt)}>Check satellite trails</button>
    </article>
  )
}

export default function Tonight() {
  const [settings] = useState(loadSettings)
  const [date, setDate] = useState(() => day(new Date()))
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [closeUp, setCloseUp] = useState(false)
  const { observer, setup, sky } = settings

  useEffect(() => {
    Promise.all([getCameras(), getTargets()]).then(([cameras, targets]) => setData({ cameras, targets }))
      .catch((e) => setError(e.message))
  }, [])

  const frame = useMemo(() => data && frameFor(setup, data.cameras), [data, setup])
  const problem = data ? missing(settings, frame) : ''
  const plan = useMemo(() => {
    if (!data || problem || !date) return null
    const samples = nightSamples({ lat: Number(observer.lat), lon: Number(observer.lon), alt_m: Number(observer.alt_m) || 0 }, date)
    return {
      night: summariseNight(samples),
      ranked: rankTargets({ samples, targets: data.targets, sqm: skySqm(sky), cameraType: sky.cameraType,
        filters: sky.filters[sky.cameraType], frame, fRatio: frame.f_ratio, minAlt: Number(sky.minAlt) || 0,
        readNoise: Number(sky.readNoise) || 1.5 }),
    }
  }, [data, problem, date, frame, observer, sky])

  return (
    <div className="app wide">
      <header className="top">
        <h1>Tonight's Targets</h1>
        <a href="#/">Change setup</a>
      </header>

      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <label className="field">Evening of
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <span className="muted">
            {observer.lat}°, {observer.lon}° · SQM {skySqm(sky)} · {setup.camera === '__custom__' ? 'Other camera' : setup.camera}
            {' '}at {setup.focal_mm} mm · {sky.filters[sky.cameraType].map((f) => FILTERS[f].label).join(', ')}
          </span>
          <div className="seg">
            <button className={closeUp ? '' : 'on'} onClick={() => setCloseUp(false)}>In my frame</button>
            <button className={closeUp ? 'on' : ''} onClick={() => setCloseUp(true)}>Close-up</button>
          </div>
        </div>
        {plan && (
          <div className="facts night">
            <MoonPhase percent={plan.night.moonPercent} />
            <span>Moon <b>{plan.night.moonPercent}% lit</b></span>
            <span>Dark <b>{time(plan.night.darkStart)} – {time(plan.night.darkEnd)}</b></span>
            <span>Moonrise <b>{time(plan.night.moonrise)}</b></span>
            <span>Moonset <b>{time(plan.night.moonset)}</b></span>
            <span>Dark and moonless <b>{plan.night.moonlessHours.toFixed(1)} h</b></span>
          </div>
        )}
        {(error || problem) && <div className="error">{error || problem}</div>}
        {!data && !error && <p className="muted">Loading…</p>}
      </section>

      {plan && (
        <>
          <div className="columns">
            {TIERS.map(([tier, title]) => {
              const list = plan.ranked.filter((r) => r.tier === tier).slice(0, 10)
              return (
                <section key={tier}>
                  <h2>{title}</h2>
                  {list.map((r) => <TargetCard key={r.name} r={r} frame={frame} closeUp={closeUp} minAlt={Number(sky.minAlt) || 0} />)}
                  {!list.length && <p className="muted">Nothing in this group tonight.</p>}
                </section>
              )
            })}
          </div>
          <p className="muted">
            Charts: blue is the target, dashed grey is the Moon. Scores are estimates, and which objects count as
            common or rare is a judgement call.
          </p>
        </>
      )}
      <footer className="muted">
        Images: <a href="https://alasky.cds.unistra.fr/hips-image-services/hips2fits">hips2fits</a> (CDS, Strasbourg),
        from the Digitized Sky Survey (STScI), DSS2 colour composite by CDS. Survey pictures look different from your own.
        Object data: <a href="https://github.com/mattiaverga/OpenNGC">OpenNGC</a> by Mattia Verga,{' '}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.
      </footer>
    </div>
  )
}
