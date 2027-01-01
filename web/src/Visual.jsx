import { useEffect, useMemo, useState } from 'react'
import { getTargets } from './api'
import LogButton from './LogButton'
import { explainMiss } from './searchMiss'
import { ActionBar, dayName, FromSky, GalleryTile, LeftOut, Modal, ModeSwitch, NotRanked, PLANET_COLOUR, SessionNights, TierBar, time, useGroup, useShowLow, useToday } from './Gallery'
import { combineNights, getCloud, nightDates, nightOutlook } from './nights'
import { anyDark, askedEntry, inWindow, leftOut, LOW_ALT, missReason, nightFacts, nightSamples, searchEntries, summariseNight } from './planner'
import { loadSettings, saveSettings, skySqm } from './settings'
import { AltitudeChart, ScoreGauge, SkyImage } from './TargetGraphics'
import { addressName, askedFor, chartAddress } from './skyLinks'
import { GROUPS } from './tonightCatalog'
import { BODIES, canJudge, missingVisual, PLANET_SUN_DEG, rankVisual, telescope } from './visualPlanner'
import { planetAt } from './chartSky'

const TIERS = [['common', 'Common'], ['less', 'Less often'], ['rare', 'Rare']]
const BATCH = 10
const PHONE = '(max-width: 760px)' // the same width as in styles.css
const squash = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '')
function missing({ observer, sky, setup }) {
  if (observer.lat === '' || observer.lon === '') return 'Enter your latitude and longitude on the Setup tab.'
  const sqm = skySqm(sky)
  if (!(sqm >= 16 && sqm <= 22)) return 'SQM should be between 16 and 22.'
  return missingVisual(setup)
}

// A planet drawn to scale in the eyepiece's field: survey pictures can't show it.
function PlanetView({ r, trueField }) {
  const radius = Math.max(0.4, (r.size / 60 / trueField) * 100)
  return (
    <svg viewBox="-100 -100 200 200" role="img" aria-label={`${r.label} to scale in the field of view`}>
      <circle r="100" fill="#05060a" />
      <circle r={radius} fill={PLANET_COLOUR[r.name]} />
      {r.name === 'Saturn' && <ellipse rx={radius * 2.2} ry={radius * 0.7} fill="none" stroke={PLANET_COLOUR.Saturn} strokeWidth={radius * 0.25} />}
    </svg>
  )
}

function Breakdown({ r, night }) {
  const p = r.parts
  if (!p) {
    return (
      <div className="breakdown">
        <p>Planets and the Moon are bright enough to see from anywhere. Their score reflects how high they get, how much
          detail your eyepieces can show, and how rewarding they are.</p>
      </div>
    )
  }
  const rows = [
    ['Sky brightness behind it, with any moonlight', `${p.sky.toFixed(2)} mag/arcsec²`],
    ['Object’s surface brightness', p.mu === undefined ? 'judged by its stars' : `${p.mu.toFixed(1)} mag/arcsec²${r.estimated ? ' (estimate)' : ''}`],
    ['Height at the best time', `${p.altitude.toFixed(0)}°`],
    ['Margin above what your eye can detect', `${p.margin.toFixed(1)} mag`],
    ['Points for visibility', Math.round(100 * p.visibility)],
    ['How rewarding it is', `× ${p.reward.toFixed(2)}`],
    ['Height', `× ${p.height.toFixed(2)}`],
    ['Fit in the eyepiece field', `× ${p.fit.toFixed(2)}`],
    ...(p.weight < 1 ? [['Nebula, so ranked below galaxies and clusters', `× ${p.weight.toFixed(2)}`]] : []),
    ['Score', r.score],
  ]
  return (
    <div className="breakdown">
      <table><tbody>{rows.map(([k, v]) => <tr key={k} className={k === 'Score' ? 'total' : ''}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>
      <p>For {night}. The detection threshold follows Crumey (2014). How rewarding an object is, and the brightness of
        nebulae, are judgements and estimates. Your own observations are the real test.</p>
    </div>
  )
}

function Detail({ r, minAlt, closeUp, setCloseUp, nightCount, sessionTitle, session }) {
  const [explain, setExplain] = useState(false)
  if (!r) return <div className="detail-empty"><p>Select a target from the gallery</p></div>
  const best = r.best
  const close = closeUp && !r.planet
  return (
    <div className="detail-body" key={r.name}>
      <ActionBar>
        {r.name !== 'Moon' ? <a href={`#/charts/${encodeURIComponent(r.name)}?t=${r.bestTime.getTime()}`} target="_blank" rel="noreferrer">Star charts ↗</a>
          : <span className="off" title="There is no star chart for the Moon">Star charts</span>}
        <LogButton label={r.label} when={r.start} />
      </ActionBar>
      <div className="detail-top">
        <div className="detail-hero" style={{ '--aspect': close ? 1.5 : 1 }}>
          <div className={close ? 'sky-wrap' : 'sky-wrap eyepiece'}>
            {r.planet ? <PlanetView r={r} trueField={best.trueField} />
              : <SkyImage r={r} frame={{ width_deg: best.trueField, height_deg: best.trueField }} closeUp={close} pixels={1200}
                  alt={close ? `${r.label}, close-up` : `${r.label} in the eyepiece field`} />}
          </div>
          {!r.planet && (
            <div className="detail-bar">
              <div className="seg">
                <button className={close ? '' : 'on'} onClick={() => setCloseUp(false)}>Eyepiece field</button>
                <button className={close ? 'on' : ''} onClick={() => setCloseUp(true)}>Close-up</button>
              </div>
            </div>
          )}
          <p className="muted hero-note">{r.planet ? 'Size to scale in the field of view.'
            : 'The size of the view is right, but a photograph shows far more than your eye will.'}</p>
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
              <Breakdown r={r} night={r.date ? dayName(r.date) : sessionTitle} />
            </Modal>
          )}
          <div className="detail-chips">
            <span className="fchip" style={{ background: '#3b6ea5' }}>{best.difficulty}</span>
            <span className="fchip" style={{ background: '#5f6675' }}>{best.eyepiece.focal} mm · {best.power.toFixed(0)}×</span>
            {best.filter && <span className="fchip" style={{ background: '#138f8a' }}>{best.filter}</span>}
          </div>
          <div className="detail-stats">
            <div className="dstat"><span className="dstat-l">Visible</span><span className="dstat-v">{time(r.start)} – {time(r.end)}</span></div>
            <div className="dstat"><span className="dstat-l">Best at</span><span className="dstat-v">{time(r.bestTime)}</span></div>
            <div className="dstat"><span className="dstat-l">Peak</span><span className="dstat-v">{r.maxAlt.toFixed(0)}°</span></div>
            <div className="dstat"><span className="dstat-l">Moon</span><span className="dstat-v">{r.moonSeparation === null ? (r.planet ? '–' : 'Below horizon') : `${r.moonSeparation.toFixed(0)}° away`}</span></div>
            <div className="dstat"><span className="dstat-l">Size</span><span className="dstat-v">{r.sizeText || `${r.size.toFixed(r.size < 3 ? 1 : 0)}′`}</span></div>
            {r.mag != null && !r.planet && <div className="dstat"><span className="dstat-l">Magnitude</span><span className="dstat-v">{r.mag.toFixed(1)}</span></div>}
            {nightCount > 1 && r.date && <div className="dstat"><span className="dstat-l">Best night</span><span className="dstat-v">{dayName(r.date)}</span></div>}
          </div>
          {r.low && <div className="detail-wait">Low in the sky: too low from here for your {minAlt}° limit.</div>}
          <div className="detail-alt"><AltitudeChart curve={r.curve} minAlt={minAlt} /></div>
        </div>
      </div>
      <div className="detail-plans">
        {r.note && <p className="look-for"><b>What to look for.</b> {r.note}</p>}
        {session ? (
          <table className="eyepieces">
            <thead><tr><th>Eyepiece</th><th>Power</th><th>Field</th><th>Exit pupil</th><th>{sessionTitle}</th></tr></thead>
            <tbody>
              {session.views.map((v, i) => (
                <tr key={i} className={v.eyepiece === session.best.eyepiece ? 'best' : ''}>
                  <td>{v.eyepiece.focal} mm</td><td>{v.power.toFixed(0)}×</td><td>{v.trueField.toFixed(2)}°</td>
                  <td>{v.exit.toFixed(1)} mm</td><td>{v.difficulty}{v.filter ? `, ${v.filter}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="muted">{sessionTitle}: not visible with your telescope in your hours.</p>}
      </div>
    </div>
  )
}

export default function Visual({ hash = '', mode = 'visual', onMode }) {
  const [settings, setSettings] = useState(loadSettings)
  const [targets, setTargets] = useState(null)
  const [error, setError] = useState('')
  const [cloud, setCloud] = useState(null)
  const [picked, setPicked] = useState('')
  const [closeUp, setCloseUp] = useState(false)
  const [sel, setSel] = useState(null)
  const [tier, setTier] = useState('common')
  const [group, setGroup] = useGroup('visual')
  const [showLow, setShowLow] = useShowLow()
  const [query, setQuery] = useState('')
  // Whether the page is still showing what the address asked for. Choosing
  // anything else puts it away, panel and all.
  const [showAsked, setShowAsked] = useState(false)
  const [shownCount, setShownCount] = useState({})
  const [sheet, setSheet] = useState(false)
  const { observer, setup, sky } = settings
  const today = useToday()
  // What a click in the Sky Explorer asked to see.
  const asked = useMemo(() => askedFor(hash), [hash])

  useEffect(() => {
    if (!sheet) return
    const close = () => setSheet(false)
    window.addEventListener('popstate', close)
    document.body.classList.add('sheet-open')
    return () => { window.removeEventListener('popstate', close); document.body.classList.remove('sheet-open') }
  }, [sheet])
  useEffect(() => { saveSettings(settings) }, [settings])
  useEffect(() => { getTargets().then(setTargets).catch((e) => setError(e.message)) }, [])
  useEffect(() => {
    if (observer.lat === '' || observer.lon === '') return
    getCloud(observer.lat, observer.lon).then(setCloud).catch(() => {})
  }, [observer])

  const setTimes = (change) => setSettings((s) => ({ ...s, sky: { ...s.sky, ...change } }))
  const hours = useMemo(() => ({ start: sky.startTime, end: sky.endTime }), [sky])
  const problem = missing(settings)
  // A night asked for is planned on its own, and leaves the saved dates alone.
  const first = asked.night || (sky.firstNight > today ? sky.firstNight : today)
  const nightsWanted = asked.night ? 1 : sky.nights
  const where = useMemo(() => ({ lat: Number(observer.lat), lon: Number(observer.lon), alt_m: Number(observer.alt_m) || 0 }), [observer])
  const listedNights = useMemo(() => {
    if (!targets || problem) return null
    return nightDates(first, nightsWanted).map((date) => {
      const samples = nightSamples(where, date)
      return { date, samples, summary: summariseNight(samples), ranked: rankVisual({ samples, targets, sqm: skySqm(sky),
        setup, minAlt: Number(sky.minAlt) || 0, window: hours }) }
    })
  }, [targets, problem, where, setup, sky, hours, first, nightsWanted])
  // The Messier objects that have no place on the list, though they are up.
  const minAlt = Number(sky.minAlt) || 0
  const left = useMemo(() => listedNights && leftOut({ nights: listedNights, targets, lat: Number(observer.lat), minAlt,
    window: hours, listed: new Set(listedNights.flatMap((n) => n.ranked.map((r) => r.name))) }), [listedNights])
  const withLow = useMemo(() => listedNights && (!showLow || !left.low.length ? listedNights : listedNights.map((n) => ({ ...n,
    ranked: [...n.ranked, ...rankVisual({ samples: n.samples, targets, sqm: skySqm(sky), setup, minAlt: LOW_ALT, window: hours,
      entries: left.low }).map((r) => ({ ...r, low: true }))] }))), [listedNights, showLow])
  const dark = listedNights && anyDark(listedNights, hours)
  // Searched objects outside the list are judged on top, for the same nights.
  const extra = useMemo(() => targets && searchEntries(query, sel, targets), [targets, query, sel])
  const extraKey = extra?.entries.map((e) => e.name).join()
  const nights = useMemo(() => withLow && (!extraKey ? withLow : withLow.map((n) => ({ ...n,
    ranked: [...n.ranked, ...rankVisual({ samples: n.samples, targets, sqm: skySqm(sky), setup,
      minAlt: Number(sky.minAlt) || 0, window: hours, entries: extra.entries })] }))), [withLow, extraKey])
  // Clouds matter for any hour you look, so this uses the same session times.
  const outlooks = useMemo(() => nights?.map((n) => nightOutlook(cloud, n.date, n.samples.filter((s) => inWindow(s.time, hours)), hours)), [nights, cloud, hours])
  const clear = useMemo(() => outlooks?.map((o) => o?.clear ?? null), [outlooks])
  const chosen = nights?.find((n) => n.date === picked)
  const ranked = useMemo(() => nights && (chosen ? chosen.ranked : combineNights(nights, clear)), [nights, chosen, clear])
  const shown = chosen || nights?.[0]
  // Planets have their own section; tiers and the kind of object sort the rest.
  const planets = ranked?.filter((r) => r.planet) || []
  const deep = ranked?.filter((r) => !r.planet) || []
  const pool = deep.filter((r) => group === 'all' || r.group === group)
  // The object asked for, whether or not this page's list holds it. The Moon
  // and the planets are in no catalogue, and are asked for by name.
  const body = asked.object && BODIES.includes(asked.object) ? asked.object : null
  const fromSky = useMemo(() => (asked.object && !body && targets ? askedEntry(asked.object, targets) : null), [asked.object, body, targets])
  const askedName = body || fromSky?.name || null
  const current = showAsked && askedName ? askedName
    : ranked?.find((r) => r.name === sel) ? sel
      : (pool.find((r) => r.tier === 'common') || pool[0] || planets[0])?.name
  const target = ranked?.find((r) => r.name === current)
  const session = shown?.ranked.find((r) => r.name === current)
  const clock = (text, blank) => (text ? time(new Date(`2000-01-01T${text}`)) : blank)
  const sessionTitle = !shown ? '' : `${shown.date === today ? 'Tonight' : dayName(shown.date)}, ${clock(sky.startTime, 'dusk')} to ${clock(sky.endTime, 'dawn')}`

  function choose(name) {
    setShowAsked(false)
    setSel(name)
    if (!sheet && window.matchMedia(PHONE).matches) { window.history.pushState({ sheet: true }, ''); setSheet(true) }
  }
  useEffect(() => {
    setShowAsked(Boolean(asked.object))
    if (!asked.object) return
    if (askedName) { setSel(askedName); setQuery('') }
    if (window.matchMedia(PHONE).matches) { window.history.pushState({ sheet: true }, ''); setSheet(true) }
  }, [asked.object, askedName])
  // Show the tab the asked object is on, so its tile can be seen.
  useEffect(() => {
    const r = askedName && deep.find((x) => x.name === askedName)
    if (r && (group === 'all' || r.group === group)) setTier(r.tier)
  }, [askedName, ranked])

  // An object asked for that this page cannot judge: why, and where it is that
  // night, so that arriving from the sky still tells you something.
  const miss = useMemo(() => {
    if (!showAsked || target || !shown) return null
    const night = shown.date === today ? 'tonight' : dayName(shown.date)
    const at = new Date(`${shown.date}T22:00:00`).getTime()
    if (body) {
      const facts = nightFacts(planetAt(body, at, where), shown.samples, hours, minAlt, PLANET_SUN_DEG)
      return { label: body, kind: body === 'Moon' ? 'The Moon' : 'Planet', night, name: body, at, chart: body !== 'Moon', facts,
        why: missReason(facts, minAlt) || 'it is too low or too small to be worth looking at that night' }
    }
    if (!fromSky) return { label: asked.object, kind: '', night, why: 'no deep-sky object is known by that name', facts: null }
    const facts = nightFacts(fromSky.target, shown.samples, hours, minAlt)
    const judged = fromSky.entry && canJudge(fromSky.entry, fromSky.target)
    return {
      label: fromSky.target.label, kind: fromSky.target.type, night, facts, at, chart: true, name: addressName(fromSky.target),
      why: missReason(facts, minAlt)
        || (!fromSky.entry ? `there is no rule of thumb here for a ${fromSky.target.type || 'point'}`
          : !judged ? 'it has no brightness figure to judge it by, so it cannot be scored'
            : 'it is too faint for your telescope and this sky'),
    }
  }, [showAsked, target, shown, today, hours, minAlt, fromSky, body, where, asked.object])

  function chooseGroup(next) {
    const has = (t) => deep.some((r) => r.tier === t && (next === 'all' || r.group === next))
    setGroup(next)
    setQuery('')
    setSel(null)
    if (!has(tier)) setTier(TIERS.find(([t]) => has(t))?.[0] || tier)
  }

  const wanted = squash(query)
  const matched = new Set(wanted ? extra?.entries.map((e) => e.name) : [])
  const found = wanted && ranked ? ranked.filter((r) => matched.has(r.name) || squash(`${r.name} ${r.label}`).includes(wanted)) : []
  const missed = wanted && ranked && !found.length ? explainMiss(query, extra, targets,
    'not visible with your telescope, sky and hours, or there is no brightness figure to judge it by') : ''
  const counts = {}
  pool.forEach((r) => { counts[r.tier] = (counts[r.tier] || 0) + 1 })
  const list = pool.filter((r) => r.tier === tier)
  const kinds = group === 'all' ? 'objects' : GROUPS.find(([g]) => g === group)[1].toLowerCase()
  const count = shownCount[tier] || BATCH
  const show = (n) => setShownCount((c) => ({ ...c, [tier]: n }))
  const tile = (r) => <GalleryTile key={r.name} r={r} active={current === r.name} onSelect={() => choose(r.name)} />
  const scope = telescope(setup)

  return (
    <div className="astro">
      <header className="astro-hd">
        <h1>Targets</h1>
        <ModeSwitch mode={mode} onMode={onMode} />
        <span className="astro-sum">
          {observer.lat}°, {observer.lon}° · SQM {skySqm(sky)} · {scope.aperture || '?'} mm at {scope.focal || '?'} mm ·{' '}
          {scope.eyepieces.map((e) => `${e.focal} mm`).join(', ')} · <a href="#/setup">change</a>
        </span>
      </header>

      <SessionNights sky={sky} setTimes={setTimes} nights={nights} chosen={chosen} picked={picked} setPicked={setPicked}
        outlooks={outlooks} lat={observer.lat} />

      <FromSky object={showAsked && (fromSky?.target.label || asked.object)} night={asked.night} today={today}
        onClear={() => { window.location.hash = '#/targets' }} />
      {(error || problem) && <div className="error">{error || problem}</div>}
      {!targets && !error && <p className="muted">Loading…</p>}
      {dark === false && <p className="warn">{sky.startTime || sky.endTime
        ? 'It isn’t dark enough for the deep sky in your session hours on these nights. Change the times above, or use dusk to dawn.'
        : 'The sky doesn’t get dark enough for the deep sky on these nights at your latitude.'}</p>}
      {dark && ranked && !ranked.length && <p className="warn">Nothing visible in these hours. Widen the times, add nights or lower the altitude limit.</p>}

      {ranked && ranked.length > 0 && (<>
        <section className="planet-row" aria-labelledby="planets-hd">
          <h2 id="planets-hd">Moon and planets</h2>
          {planets.length ? <div className="planet-tiles">{planets.map(tile)}</div>
            : <p className="muted">None are up in your hours.</p>}
        </section>

        <h2 className="deep-hd">Deep sky</h2>
        <TierBar tiers={TIERS} counts={counts} tier={tier} setTier={setTier} group={group} chooseGroup={chooseGroup}
          query={query} setQuery={setQuery} placeholder="Search targets, e.g. Saturn or M13" />
        <LeftOut left={left} ranked={ranked} group={group} showLow={showLow} setShowLow={setShowLow} minAlt={minAlt}
          faint="too faint for your telescope and sky" />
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
                {!list.length && <p className="muted">No {kinds} in this group are visible with your settings.</p>}
                <div className="more">
                  {count < list.length && <button onClick={() => show(count + BATCH)}>Show {Math.min(BATCH, list.length - count)} more</button>}
                  {count > BATCH && <button onClick={() => show(BATCH)}>Show fewer</button>}
                </div>
              </section>
            )}
          </aside>
          <section className={`detail${sheet ? ' sheet' : ''}`}>
            <button className="sheet-back" onClick={() => window.history.back()}>‹ Back to targets</button>
            {miss ? (
              <NotRanked label={miss.label} kind={miss.kind} page="The eyepiece list" night={miss.night} why={miss.why} facts={miss.facts}
                onLow={!showLow && left?.low.some((e) => e.name === miss.name) ? () => setShowLow(true) : null}
                links={miss.at && (
                  <ActionBar>
                    {miss.chart && <a href={chartAddress(miss.name, miss.at, 'night')} target="_blank" rel="noreferrer">Star charts ↗</a>}
                    {!body && <button type="button" onClick={() => onMode?.('imaging')}>Try the camera list</button>}
                  </ActionBar>
                )} />
            ) : (
              <Detail r={target} minAlt={Number(sky.minAlt) || 0} closeUp={closeUp} setCloseUp={setCloseUp}
                nightCount={chosen ? 1 : nights.length} sessionTitle={sessionTitle} session={session} />
            )}
          </section>
        </div>
      </>)}

      <footer className="astro-ft">
        Images: <a href="https://alasky.cds.unistra.fr/hips-image-services/hips2fits">hips2fits</a> (CDS, Strasbourg),
        from the Digitized Sky Survey (STScI), DSS2 colour composite by CDS.{' '}
        Visibility model: <a href="https://arxiv.org/abs/1405.4209">Crumey 2014</a>.{' '}
        Cloud forecast: <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0). Within 200 km of Barrie the next seven
        nights use a sky score, a blend of weather models fitted to satellite records.{' '}
        Object data: <a href="https://github.com/mattiaverga/OpenNGC">OpenNGC</a> by Mattia Verga, CC BY-SA 4.0.
      </footer>
    </div>
  )
}
