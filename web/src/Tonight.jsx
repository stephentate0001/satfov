import { useEffect, useMemo, useState } from 'react'
import { getCameras, getTargets } from './api'
import { clearShare, combineNights, day, getCloud, nightDates, planNights } from './nights'
import { FILTERS } from './planner'
import { lookupTarget } from './staticSearch'
import { CATALOG } from './tonightCatalog'
import { frameFor, loadSettings, missing, saveSettings, setTarget, skySqm, wellDepth } from './settings'
import ThemeToggle from './ThemeToggle'
import Trails, { isLit } from './Trails'
import TrailOverlay from './TrailOverlay'
import ScoreBreakdown from './ScoreBreakdown'
import ImagingPlan, { ProjectPlan } from './ImagingPlan'
import { CLEAR_ENOUGH, projectPlan } from './schedule'
import { AltitudeChart, MoonPhase, ScoreGauge, SkyImage, skyImageUrl } from './TargetGraphics'

const TIERS = [['common', 'Commonly imaged'], ['less', 'Less often imaged'], ['rare', 'Rarely imaged']]

const FCOLOUR = {
  L: '#8a909c', R: '#d9483b', G: '#3f9e58', B: '#3b74d9',
  Ha: '#b3261e', OIII: '#138f8a', SII: '#8c3a62', stars: '#c9a227',
  colour: '#8a909c', HaOIII: '#b5562b', SIIOIII: '#6a4fb3', RGB: '#a07820',
  'H-alpha': '#b3261e', 'No filter': '#5f6675', 'Dual-band Ha+OIII': '#b5562b', 'Dual-band SII+OIII': '#6a4fb3'
}

const BATCH = 10
// "NGC 1491" and "ngc1491" should both match.
const squash = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '')
const PHONE = '(max-width: 760px)' // the same width as in styles.css
const pad = (n) => String(n).padStart(2, '0')
const dayName = (date) => new Date(`${date}T12:00:00`).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
const pct = (share) => `${Math.round(share * 100)}%`
const time = (d) => (d ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '–')
const localInput = (d) => `${day(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`

function openInSatfov(r, minAlt) {
  const end = new Date(Math.min(r.end.getTime(), r.start.getTime() + 7 * 3600000))
  setTarget({ id: crypto.randomUUID(), name: r.name, start: localInput(r.start), end: localInput(end), angle: '', minEl: minAlt })
  window.location.hash = '#/satfov'
}

function GalleryTile({ r, active, onSelect }) {
  const fov = Math.max(0.15, ((r.size || 10) * 1.5) / 60)
  const src = skyImageUrl(r.ra, r.dec, fov, 1, 200)
  const [bad, setBad] = useState('')
  return (
    <button className={`gtile${active ? ' active' : ''}`} onClick={onSelect}>
      {bad === src
        ? <span className="gtile-ph">{r.name}</span>
        : <img key={src} src={src} alt={r.label} loading="lazy" onError={() => setBad(src)} />}
      <span className="gtile-grad" />
      <span className="gtile-info">
        <span className="gtile-name">{r.label.replace(/\((NGC|IC) \d+, /, '(')}</span>
        <span className="gtile-score">{r.score}</span>
      </span>
    </button>
  )
}

function Detail({ r, frame, closeUp, setCloseUp, minAlt, nightCount, session, sessionTitle, sessionClear, project, slot, onExtra, observer, setup, ranked }) {
  const [explain, setExplain] = useState(false)
  const [showTracks, setShowTracks] = useState(true)
  const [trails, setTrails] = useState(null) // the last count, kept with what it was for
  const trailKey = session && `${session.name}|${session.start.getTime()}|${session.end.getTime()}`
  const counted = trails?.key === trailKey ? trails : null
  if (!r) return <div className="detail-empty"><p>Select a target from the gallery</p></div>
  return (
    <div className="detail-body" key={r.name}>
      <div className="detail-bar">
        <div className="seg">
          <button className={closeUp ? '' : 'on'} onClick={() => setCloseUp(false)}>In my frame</button>
          <button className={closeUp ? 'on' : ''} onClick={() => setCloseUp(true)}>Close-up</button>
        </div>
      </div>
      <div className="detail-top">
      <div className="detail-hero" style={{ '--aspect': closeUp ? 1.5 : frame.width_deg / frame.height_deg }}>
        <div className="sky-wrap">
          <SkyImage r={r} frame={frame} closeUp={closeUp} pixels={1200} />
          {counted && showTracks && !closeUp && <TrailOverlay crossings={counted.crossings} isLit={isLit} />}
        </div>
      </div>
      <div className="detail-info">
      <div className="detail-head">
        <div>
          <h2>{r.label}</h2>
          <span className="muted">{r.kind}</span>
        </div>
        <button className="score-btn" aria-expanded={explain} onClick={() => setExplain((v) => !v)}>
          <ScoreGauge score={r.score} />
          <span>{explain ? 'Hide' : 'Why?'}</span>
        </button>
      </div>
      {explain && <ScoreBreakdown r={r} night={r.date ? dayName(r.date) : sessionTitle} ranked={ranked} />}
      <div className="detail-chips">
        {r.filters.map((f) => <span key={f} className="fchip" style={{ background: FCOLOUR[f] || '#555' }}>{f}</span>)}
      </div>
      <div className="detail-stats">
        <div className="dstat"><span className="dstat-l">Visible</span><span className="dstat-v">{time(r.start)} – {time(r.end)}</span></div>
        <div className="dstat"><span className="dstat-l">Peak</span><span className="dstat-v">{r.maxAlt.toFixed(0)}°</span></div>
        <div className="dstat"><span className="dstat-l">Moon</span><span className="dstat-v">{r.moonSeparation === null ? 'Below horizon' : `${r.moonSeparation.toFixed(0)}° away`}</span></div>
        <div className="dstat"><span className="dstat-l">Framing</span><span className="dstat-v">{r.framing}</span></div>
        {nightCount > 1 && r.date && (<>
          <div className="dstat"><span className="dstat-l">Best night</span><span className="dstat-v">{dayName(r.date)}</span></div>
          <div className="dstat"><span className="dstat-l">Usable</span><span className="dstat-v">{r.nightsUsable} of {nightCount} nights</span></div>
          <div className="dstat"><span className="dstat-l">If clear</span><span className="dstat-v">up to {r.totalHours.toFixed(0)} h</span></div>
        </>)}
      </div>
      {r.waitFor.length > 0 && <div className="detail-wait">Wait for moonless sky: {r.waitFor.join(', ')}</div>}
      <div className="detail-alt"><AltitudeChart curve={r.curve} minAlt={minAlt} /></div>
      </div>
      </div>
      <div className="detail-plans">
        {sessionClear !== null && sessionClear < CLEAR_ENOUGH && (
          <p className="warn">{sessionTitle} is forecast only {pct(sessionClear)} clear. See the multi-night plan below.</p>
        )}
        {r.weak.map((w) => (
          <label key={w.key} className="weak-line">
            <input type="checkbox" checked={w.on} onChange={(e) => onExtra(r.name, w.key, e.target.checked)} />
            <span><b>{w.label}</b> {w.percent ? `is weak here, about ${w.percent}% of the strongest line.` : 'has little or nothing to record here.'} Collect it anyway.</span>
          </label>
        ))}
        {session?.plan ? <ImagingPlan plan={session.plan} title={sessionTitle} assumedOptics={!frame.f_ratio} />
          : <p className="muted">{sessionTitle}: this target isn't possible in your hours.</p>}
        {session && <Trails key={trailKey} r={session} observer={observer} setup={setup} minAlt={minAlt} done={counted}
          onDone={(result) => { setTrails({ ...result, key: trailKey }); setCloseUp(false); setShowTracks(true) }} />}
        {counted && !closeUp && (
          <label className="weak-line">
            <input type="checkbox" checked={showTracks} onChange={(e) => setShowTracks(e.target.checked)} />
            <span>Show the tracks on the picture</span>
          </label>
        )}
        <ProjectPlan project={project} slot={slot} dayName={dayName} />
      </div>
      <button className="sat-btn" onClick={() => openInSatfov(r, minAlt)}>Check satellite trails →</button>
    </div>
  )
}

export default function Tonight() {
  const [settings, setSettings] = useState(loadSettings)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [closeUp, setCloseUp] = useState(false)
  const [picked, setPicked] = useState('')
  const [cloud, setCloud] = useState(null)
  const [cloudError, setCloudError] = useState('')
  const [sel, setSel] = useState(null)
  const [open, setOpen] = useState({ common: true })
  const [sheet, setSheet] = useState(false)
  const [shownCount, setShownCount] = useState({}) // per section, BATCH until more is asked for
  const [query, setQuery] = useState('')
  useEffect(() => {
    if (!sheet) return
    const close = () => setSheet(false)
    window.addEventListener('popstate', close)
    document.body.classList.add('sheet-open')
    return () => { window.removeEventListener('popstate', close); document.body.classList.remove('sheet-open') }
  }, [sheet])
  function choose(name) {
    setSel(name)
    if (!sheet && window.matchMedia(PHONE).matches) { window.history.pushState({ sheet: true }, ''); setSheet(true) }
  }
  const { observer, setup, sky } = settings
  const hours = useMemo(() => ({ start: sky.startTime, end: sky.endTime }), [sky])

  const setExtra = (name, key, on) => setSettings((s) => {
    const mine = (s.sky.extraLines?.[name] || []).filter((k) => k !== key)
    return { ...s, sky: { ...s.sky, extraLines: { ...s.sky.extraLines, [name]: on ? [...mine, key] : mine } } }
  })
  const setTimes = (change) => setSettings((s) => ({ ...s, sky: { ...s.sky, ...change } }))
  useEffect(() => { saveSettings(settings) }, [settings])
  const clock = (text, blank) => (text ? time(new Date(`2000-01-01T${text}`)) : blank)
  const slot = `${clock(sky.startTime, 'dusk')} to ${clock(sky.endTime, 'dawn')}`

  useEffect(() => {
    Promise.all([getCameras(), getTargets()]).then(([cameras, targets]) => setData({ cameras, targets }))
      .catch((e) => setError(e.message))
  }, [])
  useEffect(() => {
    if (observer.lat === '' || observer.lon === '') return
    getCloud(observer.lat, observer.lon).then(setCloud).catch(() => setCloudError('Cloud forecast unavailable'))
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
        window: hours, extraLines: sky.extraLines,
        maxSub: sky.maxSub, clipMag: sky.clipMag,
        wellE: wellDepth(sky, setup, data.cameras), seeingArcsec: Number(setup.seeing_arcsec) || 2 })
  }, [data, problem, frame, observer, sky, hours])
  const clear = useMemo(() => nights?.map((n) => clearShare(cloud, n.samples, hours)), [nights, cloud, hours])
  const chosen = nights?.find((n) => n.date === picked)
  const ranked = useMemo(() => nights && (chosen ? chosen.ranked : combineNights(nights, clear)), [nights, chosen, clear])
  const shown = chosen || nights?.[0]

  useEffect(() => {
    if (!ranked?.length) return
    setSel((prev) => (prev && ranked.find((r) => r.name === prev) ? prev : (ranked.find((r) => r.tier === 'common') || ranked[0]).name))
  }, [ranked])

  const target = ranked?.find((r) => r.name === sel)
  const wanted = squash(query)
  const found = wanted && ranked ? ranked.filter((r) => squash(`${r.name} ${r.label}`).includes(wanted)) : []
  // A listed object that didn't rank is one that can't be done as things stand.
  const impossible = wanted && ranked && !found.length
    ? CATALOG.map((c) => lookupTarget(c.name, data.targets)).filter((t) => squash(t.label).includes(wanted)) : []
  const tile = (r) => <GalleryTile key={r.name} r={r} active={sel === r.name} onSelect={() => choose(r.name)} />
  const session = shown?.ranked.find((r) => r.name === sel)
  const sessionTitle = !shown ? '' : `${shown.date === day(new Date()) ? 'Tonight' : dayName(shown.date)}, ${slot}`
  const project = useMemo(() => {
    if (!nights || !sel) return null
    const mine = nights.flatMap((n, i) => {
      const r = n.ranked.find((x) => x.name === sel)
      return r?.project ? [{ date: n.date, clear: clear[i], ...r.project }] : []
    })
    return projectPlan(mine, 10)
  }, [nights, clear, sel])

  return (
    <div className="astro">
      <header className="astro-hd">
        <h1>Tonight's Targets</h1>
        <span className="astro-sum">
          {observer.lat}°, {observer.lon}° · SQM {skySqm(sky)} ·{' '}
          {setup.camera === '__custom__' ? 'Custom' : setup.camera} at {setup.focal_mm} mm
        </span>
        <a href="#/" className="astro-back">Setup</a>
        <ThemeToggle />
      </header>

      <div className="session-bar">
        <b>Your session</b>
        <label>Start <input id="session-start" type="time" value={sky.startTime} onChange={(e) => setTimes({ startTime: e.target.value })} /></label>
        <label>End <input id="session-end" type="time" value={sky.endTime} onChange={(e) => setTimes({ endTime: e.target.value })} /></label>
        {sky.startTime || sky.endTime
          ? <button onClick={() => setTimes({ startTime: '', endTime: '' })}>Use dusk to dawn</button>
          : <span>Not set, so plans run from dusk to dawn.</span>}
      </div>

      {nights && (
        <nav className="night-strip">
          {nights.length > 1 && (
            <button className={`ncard${chosen ? '' : ' on'}`} onClick={() => setPicked('')}>
              <b>All</b><small>best of each</small>
            </button>
          )}
          {nights.map((n, i) => (
            <button key={n.date} className={`ncard${picked === n.date ? ' on' : ''}`} onClick={() => setPicked(n.date)}>
              <b>{dayName(n.date)}</b>
              <MoonPhase percent={n.summary.moonPercent} litRight={n.summary.moonWaxing === (Number(observer.lat) >= 0)} />
              <small>{n.summary.moonPercent}% Moon</small>
              <small>{n.summary.moonlessHours.toFixed(1)} h dark</small>
              <small className={clear[i] === null ? '' : clear[i] >= 0.6 ? 'clr-ok' : 'clr-bad'}>
                {clear[i] === null ? 'no forecast' : `${pct(clear[i])} clear`}
              </small>
            </button>
          ))}
        </nav>
      )}

      {shown && (chosen || nights.length === 1) && (
        <div className="night-info">
          <span>Dark <b>{time(shown.summary.darkStart)} – {time(shown.summary.darkEnd)}</b></span>
          <span>Moonrise <b>{time(shown.summary.moonrise)}</b></span>
          <span>Moonset <b>{time(shown.summary.moonset)}</b></span>
        </div>
      )}

      {cloudError && <p className="muted">{cloudError}</p>}
      {(error || problem) && <div className="error">{error || problem}</div>}
      {!data && !error && <p className="muted">Loading…</p>}
      {ranked && !ranked.length && <p className="warn">Nothing visible in these hours. Widen the times, add nights or lower the altitude limit.</p>}

      {ranked && ranked.length > 0 && (
        <div className="mission">
          <aside className="gallery">
            <input id="target-search" className="search" type="search" value={query} placeholder="Search targets, e.g. Rosette or 1491"
              aria-label="Search targets" onChange={(e) => setQuery(e.target.value)} />
            {wanted && (
              <section>
                <div className="tiles-g">{found.map(tile)}</div>
                {!found.length && <p className="muted">{impossible.length
                  ? `${impossible.slice(0, 3).map((t) => t.label).join(', ')}: in the list, but not possible with your hours, filters and altitude limit${chosen ? ' on this night' : ''}.`
                  : 'Not in the target list.'}</p>}
              </section>
            )}
            {!wanted && TIERS.map(([tier, title]) => {
              const list = ranked.filter((r) => r.tier === tier)
              if (!list.length) return null
              const count = shownCount[tier] || BATCH
              const show = (n) => setShownCount((c) => ({ ...c, [tier]: n }))
              return (
                <section key={tier}>
                  <button className="tier-hd" aria-expanded={!!open[tier]} onClick={() => setOpen((o) => ({ ...o, [tier]: !o[tier] }))}>
                    <span>{open[tier] ? '▾' : '▸'}</span>{title}<em>{list.length}</em>
                  </button>
                  {open[tier] && <>
                    <div className="tiles-g">{list.slice(0, count).map(tile)}</div>
                    <div className="more">
                      {count < list.length && <button onClick={() => show(count + BATCH)}>Show {Math.min(BATCH, list.length - count)} more</button>}
                      {count > BATCH && <button onClick={() => show(BATCH)}>Show fewer</button>}
                    </div>
                  </>}
                </section>
              )
            })}
            <p className="muted" style={{ padding: '8px 2px 0' }}>
              Charts: the solid line is the target, the dashed line the Moon. Scores are estimates; common vs. rare is a judgement call.
            </p>
          </aside>
          <section className={`detail${sheet ? ' sheet' : ''}`}>
            <button className="sheet-back" onClick={() => window.history.back()}>‹ Back to targets</button>
            <Detail r={target} frame={frame} closeUp={closeUp} setCloseUp={setCloseUp}
              minAlt={Number(sky.minAlt) || 0} nightCount={chosen ? 1 : nights.length}
              session={session} sessionTitle={sessionTitle}
              sessionClear={(shown && clear[nights.indexOf(shown)]) ?? null} project={project} slot={slot} onExtra={setExtra} observer={observer} setup={setup}
              ranked={!chosen && nights.length > 1} />
          </section>
        </div>
      )}

      <footer className="astro-ft">
        Images: <a href="https://alasky.cds.unistra.fr/hips-image-services/hips2fits">hips2fits</a> (CDS, Strasbourg),
        from the Digitized Sky Survey (STScI), DSS2 colour composite by CDS. Survey pictures look different from your own.{' '}
        Cloud forecast: <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0), up to 16 days ahead.{' '}
        Object data: <a href="https://github.com/mattiaverga/OpenNGC">OpenNGC</a> by Mattia Verga, CC BY-SA 4.0.
      </footer>
    </div>
  )
}
