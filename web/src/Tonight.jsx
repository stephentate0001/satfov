import { useEffect, useMemo, useState } from 'react'
import { getCameras, getTargets } from './api'
import { clearShare, combineNights, day, getCloud, nightDates, planNights } from './nights'
import { FILTERS } from './planner'
import { frameFor, loadSettings, missing, setTarget, skySqm } from './settings'
import ImagingPlan from './ImagingPlan'
import { AltitudeChart, MoonPhase, SkyImage } from './TargetGraphics'

const TIERS = [['common', 'Commonly imaged'], ['less', 'Less often imaged'], ['rare', 'Rarely imaged']]

const pad = (n) => String(n).padStart(2, '0')
const dayName = (date) => new Date(`${date}T12:00:00`).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
const percent = (share) => `${Math.round(share * 100)}% clear`
const time = (d) => (d ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '–')
const localInput = (d) => `${day(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`

// Carries a target and its window over to the satellite search.
function openInSatfov(r, minAlt) {
  const end = new Date(Math.min(r.end.getTime(), r.start.getTime() + 7 * 3600000))
  setTarget({ id: crypto.randomUUID(), name: r.name, start: localInput(r.start), end: localInput(end), angle: '', minEl: minAlt })
  window.location.hash = '#/satfov'
}

function TargetCard({ r, frame, closeUp, minAlt, nightCount }) {
  return (
    <article className="card pick">
      <SkyImage r={r} frame={frame} closeUp={closeUp} />
      <h3>{r.label}</h3>
      <div className="muted">{r.kind}</div>
      <div className="score" title="Estimated score out of 100">
        <span style={{ width: `${r.score}%` }} /><b>{r.score}</b>
      </div>
      <div className="chips">{r.filters.map((f) => <span key={f} className="chip">{f}</span>)}</div>
      {nightCount > 1 && r.date && (
        <div className="best-night">
          Best on <b>{dayName(r.date)}</b> · possible on {r.nightsUsable} of {nightCount} nights
          · up to {r.totalHours.toFixed(0)} h if all are clear
        </div>
      )}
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
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [closeUp, setCloseUp] = useState(false)
  const [picked, setPicked] = useState('') // one night, or '' for the best of each
  const [cloud, setCloud] = useState(null)
  const [cloudError, setCloudError] = useState('')
  const { observer, setup, sky } = settings
  const hours = useMemo(() => ({ start: sky.startTime, end: sky.endTime }), [sky])

  useEffect(() => {
    Promise.all([getCameras(), getTargets()]).then(([cameras, targets]) => setData({ cameras, targets }))
      .catch((e) => setError(e.message))
  }, [])
  useEffect(() => {
    if (observer.lat === '' || observer.lon === '') return
    getCloud(observer.lat, observer.lon).then(setCloud).catch(() => setCloudError('The cloud forecast is unavailable.'))
  }, [observer])

  const frame = useMemo(() => data && frameFor(setup, data.cameras), [data, setup])
  const problem = data ? missing(settings, frame) : ''
  const nights = useMemo(() => {
    if (!data || problem) return null
    const today = day(new Date())
    return planNights(nightDates(sky.firstNight > today ? sky.firstNight : today, sky.nights),
      { lat: Number(observer.lat), lon: Number(observer.lon), alt_m: Number(observer.alt_m) || 0 },
      { targets: data.targets, sqm: skySqm(sky), cameraType: sky.cameraType, filters: sky.filters[sky.cameraType],
        frame, fRatio: frame.f_ratio, minAlt: Number(sky.minAlt) || 0, readNoise: Number(sky.readNoise) || 1.5,
        window: hours })
  }, [data, problem, frame, observer, sky, hours])
  const clear = useMemo(() => nights?.map((n) => clearShare(cloud, n.samples, hours)), [nights, cloud, hours])
  const chosen = nights?.find((n) => n.date === picked)
  const ranked = useMemo(() => nights && (chosen ? chosen.ranked : combineNights(nights, clear)), [nights, chosen, clear])
  const shown = chosen || nights?.[0]

  return (
    <div className="app wide">
      <header className="top">
        <h1>Tonight's Targets</h1>
        <a href="#/">Change setup</a>
      </header>

      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="muted">
            {observer.lat}°, {observer.lon}° · SQM {skySqm(sky)} · {setup.camera === '__custom__' ? 'Other camera' : setup.camera}
            {' '}at {setup.focal_mm} mm · {sky.filters[sky.cameraType].map((f) => FILTERS[f].label).join(', ')}
            {' · '}{sky.startTime || 'dusk'} to {sky.endTime || 'dawn'}
          </span>
          <div className="seg">
            <button className={closeUp ? '' : 'on'} onClick={() => setCloseUp(false)}>In my frame</button>
            <button className={closeUp ? 'on' : ''} onClick={() => setCloseUp(true)}>Close-up</button>
          </div>
        </div>
        {nights && (
          <div className="nights">
            {nights.length > 1 && (
              <button className={chosen ? '' : 'on'} onClick={() => setPicked('')}><b>All nights</b><span>best of each</span></button>
            )}
            {nights.map((n, i) => (
              <button key={n.date} className={picked === n.date ? 'on' : ''} onClick={() => setPicked(n.date)}>
                <b>{dayName(n.date)}</b>
                <MoonPhase percent={n.summary.moonPercent}
                  litRight={n.summary.moonWaxing === (Number(observer.lat) >= 0)} />
                <span>{n.summary.moonPercent}% Moon</span>
                <span>{n.summary.moonlessHours.toFixed(1)} h moonless</span>
                <span className={clear[i] === null ? '' : clear[i] >= 0.6 ? 'good' : 'poor'}>
                  {clear[i] === null ? 'no forecast' : percent(clear[i])}
                </span>
              </button>
            ))}
          </div>
        )}
        {shown && (chosen || nights.length === 1) && (
          <div className="facts night">
            <span>Dark <b>{time(shown.summary.darkStart)} – {time(shown.summary.darkEnd)}</b></span>
            <span>Moonrise <b>{time(shown.summary.moonrise)}</b></span>
            <span>Moonset <b>{time(shown.summary.moonset)}</b></span>
          </div>
        )}
        {cloudError && <p className="muted">{cloudError}</p>}
        {ranked && !ranked.length && <p className="warn">Nothing is possible in these hours. Widen the times, add nights or lower the altitude limit.</p>}
        {(error || problem) && <div className="error">{error || problem}</div>}
        {!data && !error && <p className="muted">Loading…</p>}
      </section>

      {ranked && (
        <>
          <div className="columns">
            {TIERS.map(([tier, title]) => {
              const list = ranked.filter((r) => r.tier === tier).slice(0, 10)
              return (
                <section key={tier}>
                  <h2>{title}</h2>
                  {list.map((r) => <TargetCard key={r.name} r={r} frame={frame} closeUp={closeUp} minAlt={Number(sky.minAlt) || 0}
                    nightCount={chosen ? 1 : nights.length} />)}
                  {!list.length && <p className="muted">Nothing in this group.</p>}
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
        Cloud forecast: <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0), up to 16 days ahead. Object data: <a href="https://github.com/mattiaverga/OpenNGC">OpenNGC</a> by Mattia Verga,{' '}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.
      </footer>
    </div>
  )
}
