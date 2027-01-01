import { useEffect, useMemo, useState } from 'react'
import { getCameras, getTargets } from './api'
import { combineNights, day, getCloud, nightDates, nightOutlook, planNights } from './nights'
import { anyDark, FILTERS, leftOut, LOW_ALT, rankTargets, searchEntries } from './planner'
import { frameFor, loadSettings, missing, saveSettings, skySqm, wellDepth } from './settings'
import Trails, { isLit } from './Trails'
import LogButton from './LogButton'
import { explainMiss } from './searchMiss'
import TrailOverlay from './TrailOverlay'
import ScoreBreakdown from './ScoreBreakdown'
import { dayName, GalleryTile, LeftOut, Modal, pct, SessionNights, TierBar, time, useGroup, useShowLow } from './Gallery'
import ImagingPlan, { ProjectPlan } from './ImagingPlan'
import { CLEAR_ENOUGH, projectPlan } from './schedule'
import { AltitudeChart, ScoreGauge, SkyImage } from './TargetGraphics'
import { GROUPS } from './tonightCatalog'

const TIERS = [['common', 'Common'], ['less', 'Less often'], ['rare', 'Rare']]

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

function Detail({ r, frame, closeUp, setCloseUp, minAlt, nightCount, session, sessionTitle, sessionClear, project, slot, onExtra, observer, setup, ranked }) {
  const [explain, setExplain] = useState(false)
  const [showTracks, setShowTracks] = useState(true)
  const [trails, setTrails] = useState(null) // the last count, kept with what it was for
  const trailKey = session && `${session.name}|${session.start.getTime()}|${session.end.getTime()}`
  const counted = trails?.key === trailKey ? trails : null
  const [satOpen, setSatOpen] = useState(false)
  useEffect(() => setSatOpen(false), [trailKey])
  if (!r) return <div className="detail-empty"><p>Select a target from the gallery</p></div>
  return (
    <div className="detail-body" key={r.name}>
      <Trails key={trailKey} r={session} observer={observer} setup={setup} minAlt={minAlt} done={counted}
        open={satOpen} onToggle={setSatOpen}
        onDone={(result) => { setTrails({ ...result, key: trailKey }); setCloseUp(false); setShowTracks(true) }}
        links={<>
          <a href={`#/charts/${encodeURIComponent(r.name)}?use=imaging&night=${r.start.getTime()}`} target="_blank" rel="noreferrer">Star charts ↗</a>
          <LogButton label={r.label} when={r.start} />
        </>}>
        {counted && !closeUp && (
          <label className="weak-line">
            <input type="checkbox" checked={showTracks} onChange={(e) => setShowTracks(e.target.checked)} />
            <span>Show the tracks on the picture</span>
          </label>
        )}
      </Trails>
      <div className="detail-top">
      <div className="detail-hero" style={{ '--aspect': closeUp ? 1.5 : frame.width_deg / frame.height_deg }}>
        <div className="sky-wrap">
          <SkyImage r={r} frame={frame} closeUp={closeUp} pixels={1200} />
          {counted && satOpen && showTracks && !closeUp && <TrailOverlay crossings={counted.crossings} isLit={isLit} />}
        </div>
        <div className="detail-bar">
        <div className="seg">
          <button className={closeUp ? '' : 'on'} onClick={() => setCloseUp(false)}>In my frame</button>
          <button className={closeUp ? 'on' : ''} onClick={() => setCloseUp(true)}>Close-up</button>
        </div>
      </div>
      </div>
      <div className="detail-info">
      <div className="detail-head">
        <div>
          <h2>{r.label}</h2>
          <span className="muted">{r.kind}</span>
        </div>
        <button className="score-btn" aria-haspopup="dialog" onClick={() => setExplain(true)}>
          <ScoreGauge score={r.score} />
          <span>Why?</span>
        </button>
      </div>
      {explain && (
        <Modal title={`Why ${r.score}? ${r.label}`} onClose={() => setExplain(false)}>
          <ScoreBreakdown r={r} night={r.date ? dayName(r.date) : sessionTitle} ranked={ranked} />
        </Modal>
      )}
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
      {r.low && <div className="detail-wait">Low in the sky: too low from here for your {minAlt}° limit.</div>}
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
        <ProjectPlan project={project} slot={slot} dayName={dayName} />
      </div>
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
  const [tier, setTier] = useState('common')
  const [group, setGroup] = useGroup('imaging')
  const [showLow, setShowLow] = useShowLow()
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
  const options = useMemo(() => (!data || problem ? null : { targets: data.targets, sqm: skySqm(sky), cameraType: sky.cameraType,
    filters: sky.filters[sky.cameraType], frame, fRatio: frame.f_ratio, minAlt: Number(sky.minAlt) || 0,
    readNoise: Number(sky.readNoise) || 1.5, window: hours, extraLines: sky.extraLines, maxSub: sky.maxSub, clipMag: sky.clipMag,
    wellE: wellDepth(setup, data.cameras), seeingArcsec: Number(setup.seeing_arcsec) || 2 }), [data, problem, frame, sky, setup, hours])
  const listedNights = useMemo(() => {
    if (!options) return null
    const today = day(new Date())
    return planNights(nightDates(sky.firstNight > today ? sky.firstNight : today, sky.nights),
      { lat: Number(observer.lat), lon: Number(observer.lon), alt_m: Number(observer.alt_m) || 0 }, options)
  }, [options, observer])
  // The Messier objects that have no place on the list, though they are up.
  const left = useMemo(() => listedNights && leftOut({ nights: listedNights, targets: data.targets, lat: Number(observer.lat),
    minAlt: options.minAlt, window: hours, listed: new Set(listedNights.flatMap((n) => n.ranked.map((r) => r.name))) }), [listedNights])
  const withLow = useMemo(() => listedNights && (!showLow || !left.low.length ? listedNights : listedNights.map((n) => ({ ...n,
    ranked: [...n.ranked, ...rankTargets({ ...options, minAlt: LOW_ALT, samples: n.samples, entries: left.low })
      .map((r) => ({ ...r, low: true }))] }))), [listedNights, showLow])
  const dark = listedNights && anyDark(listedNights, hours)
  // Searched objects outside the list are planned on top, for the same nights.
  const extra = useMemo(() => data && searchEntries(query, sel, data.targets), [data, query, sel])
  const extraKey = extra?.entries.map((e) => e.name).join()
  const nights = useMemo(() => withLow && (!extraKey ? withLow : withLow.map((n) => ({ ...n,
    ranked: [...n.ranked, ...rankTargets({ ...options, samples: n.samples, entries: extra.entries })] }))), [withLow, extraKey])
  const outlooks = useMemo(() => nights?.map((n) => nightOutlook(cloud, n.date, n.samples, hours)), [nights, cloud, hours])
  const clear = useMemo(() => outlooks?.map((o) => o?.clear ?? null), [outlooks])
  const chosen = nights?.find((n) => n.date === picked)
  const ranked = useMemo(() => nights && (chosen ? chosen.ranked : combineNights(nights, clear)), [nights, chosen, clear])
  const shown = chosen || nights?.[0]

  const fits = (r) => group === 'all' || r.group === group
  useEffect(() => {
    if (!ranked?.length) return
    setSel((prev) => {
      if (prev && ranked.find((r) => r.name === prev)) return prev
      const pool = ranked.filter(fits)
      return (pool.find((r) => r.tier === 'common') || pool[0])?.name ?? null
    })
  }, [ranked, group])

  function chooseGroup(next) {
    const has = (t) => ranked.some((r) => r.tier === t && (next === 'all' || r.group === next))
    setGroup(next)
    setQuery('')
    setSel(null)
    if (!has(tier)) setTier(TIERS.find(([t]) => has(t))?.[0] || tier)
  }

  const target = ranked?.find((r) => r.name === sel)
  const wanted = squash(query)
  const matched = new Set(wanted ? extra?.entries.map((e) => e.name) : [])
  const found = wanted && ranked ? ranked.filter((r) => matched.has(r.name) || squash(`${r.name} ${r.label}`).includes(wanted)) : []
  // Why a search shows nothing.
  const missed = wanted && ranked && !found.length ? explainMiss(query, extra, data.targets,
    `not possible with your hours, filters and altitude limit${chosen ? ' on this night' : ''}`) : ''
  const tile = (r) => <GalleryTile key={r.name} r={r} active={sel === r.name} onSelect={() => choose(r.name)} />
  const counts = {}
  const pool = ranked?.filter(fits) || []
  pool.forEach((r) => { counts[r.tier] = (counts[r.tier] || 0) + 1 })
  const list = pool.filter((r) => r.tier === tier)
  const kinds = group === 'all' ? 'objects' : GROUPS.find(([g]) => g === group)[1].toLowerCase()
  const count = shownCount[tier] || BATCH
  const show = (n) => setShownCount((c) => ({ ...c, [tier]: n }))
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
        <h1>Imaging Targets</h1>
        <span className="astro-sum">
          {observer.lat}°, {observer.lon}° · SQM {skySqm(sky)} ·{' '}
          {setup.camera === '__custom__' ? 'Custom' : setup.camera} at {setup.focal_mm} mm
        </span>
      </header>

      <SessionNights sky={sky} setTimes={setTimes} nights={nights} chosen={chosen} picked={picked} setPicked={setPicked}
        outlooks={outlooks} lat={observer.lat} />

      {cloudError && <p className="muted">{cloudError}</p>}
      {(error || problem) && <div className="error">{error || problem}</div>}
      {!data && !error && <p className="muted">Loading…</p>}
      {dark === false && <p className="warn">{sky.startTime || sky.endTime
        ? 'It isn’t dark in your session hours on these nights. Change the times above, or use dusk to dawn.'
        : 'The sky doesn’t get dark enough on these nights at your latitude.'}</p>}
      {dark && ranked && !ranked.length && <p className="warn">Nothing visible in these hours. Widen the times, add nights or lower the altitude limit.</p>}

      {ranked && ranked.length > 0 && (<>
        <TierBar tiers={TIERS} counts={counts} tier={tier} setTier={setTier} group={group} chooseGroup={chooseGroup}
          query={query} setQuery={setQuery}
          placeholder="Search targets, e.g. Rosette or 1491" />
        <LeftOut left={left} ranked={ranked} group={group} showLow={showLow} setShowLow={setShowLow} minAlt={options.minAlt}
          faint="not worth listing with your sky and equipment" />
        <div className="mission">
          <aside className="gallery">
            {wanted ? (
              <section>
                <div className="tiles-g">{found.map(tile)}</div>
                {missed && <p className="muted">{missed}</p>}
              </section>
            ) : (
              <section>
                <div className="tiles-g">{list.slice(0, count).map(tile)}</div>
                {!list.length && <p className="muted">No {kinds} in this group are possible with your settings.</p>}
                <div className="more">
                  {count < list.length && <button onClick={() => show(count + BATCH)}>Show {Math.min(BATCH, list.length - count)} more</button>}
                  {count > BATCH && <button onClick={() => show(BATCH)}>Show fewer</button>}
                </div>
              </section>
            )}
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
      </>)}

      <footer className="astro-ft">
        Images: <a href="https://alasky.cds.unistra.fr/hips-image-services/hips2fits">hips2fits</a> (CDS, Strasbourg),
        from the Digitized Sky Survey (STScI), DSS2 colour composite by CDS. Survey pictures look different from your own.{' '}
        Cloud forecast: <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0), up to 16 days ahead. Within 200 km of
        Barrie the next seven nights use a sky score, a blend of weather models fitted to satellite records.{' '}
        Object data: <a href="https://github.com/mattiaverga/OpenNGC">OpenNGC</a> by Mattia Verga, CC BY-SA 4.0.
      </footer>
    </div>
  )
}
