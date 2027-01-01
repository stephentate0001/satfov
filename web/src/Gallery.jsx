import { lazy, Suspense, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { observingDay } from './nights'
import { MoonPhase, skyImageUrl } from './TargetGraphics'
import { TARGET_MODES } from './skyLinks'
import { groupOf, GROUPS } from './tonightCatalog'

// The report and its Markdown reader are only fetched when asked for.
const Report = lazy(() => import('./Report'))

export const PLANET_COLOUR = { Moon: '#cfcabc', Jupiter: '#d8b58a', Saturn: '#d9c58b', Mars: '#c96a45', Venus: '#eee6c8',
  Mercury: '#a8a29a', Uranus: '#8fd0d0', Neptune: '#6f93d8' }
export const dayName = (date) => new Date(`${date}T12:00:00`).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
export const pct = (share) => `${Math.round(share * 100)}%`
export const time = (d) => (d ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '–')

// The kind of object a page is narrowed to, remembered between visits.
export function useGroup(page) {
  const key = `satfov-group-${page}`
  const [group, setGroup] = useState(() => {
    const saved = localStorage.getItem(key)
    return GROUPS.some(([g]) => g === saved) ? saved : 'all'
  })
  return [group, (next) => { localStorage.setItem(key, next); setGroup(next) }]
}

// The night the plans start from, kept up to date, so a tab left open overnight
// lists the right night without being reloaded.
export function useToday() {
  const [today, setToday] = useState(observingDay)
  useEffect(() => {
    const look = () => setToday((was) => { const now = observingDay(); return now === was ? was : now })
    const timer = setInterval(look, 60000)
    document.addEventListener('visibilitychange', look)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', look) }
  }, [])
  return today
}

// The one switch between the two ways of observing. It sits in the page header,
// and the Sky Explorer's "Opens" switch is the same setting.
export function ModeSwitch({ mode, onMode }) {
  return (
    <div className="mode-switch">
      <span className="mode-label">Plan for</span>
      <div className="seg" role="group" aria-label="Plan for">
        {TARGET_MODES.map(([key, label]) => (
          <button key={key} type="button" className={key === mode ? 'on' : ''}
            aria-pressed={key === mode} onClick={() => onMode(key)}>{label}</button>
        ))}
      </div>
    </div>
  )
}

// A note that the page is showing what a click in the Sky Explorer asked for.
export function FromSky({ object, night, today, onClear }) {
  if (!object && !night) return null
  const when = night && night !== today ? dayName(night) : 'tonight'
  return (
    <div className="from-sky">
      <span>From the Sky Explorer: <b>{object || 'this night'}</b>, for {when}.</span>
      <button onClick={onClear}>Back to tonight</button>
    </div>
  )
}

// An object this page cannot rank: what it is, why not, and where it is that
// night, so the visit is not wasted.
export function NotRanked({ label, kind, page, night, why, facts, links, onLow }) {
  const highest = !facts ? null
    : facts.darkAlt > 0 ? `${facts.darkAlt.toFixed(0)}° up at ${time(facts.darkTime)}`
    : facts.maxAlt > 0 ? `${facts.maxAlt.toFixed(0)}° up at ${time(facts.maxTime)}, in daylight`
    : 'never above the horizon'
  return (
    <div className="detail-body not-ranked">
      {links}
      <div className="detail-head">
        <div>
          <h2>{label}</h2>
          <span className="muted">{kind ? kind[0].toUpperCase() + kind.slice(1) : ''}</span>
        </div>
      </div>
      <p className="warn">{page} cannot plan it for {night}: {why}.</p>
      {onLow && <p><button className="ghost" onClick={onLow}>List it anyway, from 10°</button></p>}
      {facts && (
        <div className="detail-stats">
          <div className="dstat"><span className="dstat-l">Highest that night</span><span className="dstat-v">{highest}</span></div>
          {facts.darkAlt > 0 && <div className="dstat"><span className="dstat-l">In the dark</span><span className="dstat-v">{facts.darkHours.toFixed(1)} h above your limit</span></div>}
        </div>
      )}
      <p className="muted">It is still in the Sky Explorer, and on the star charts.</p>
    </div>
  )
}

// Whether objects too low for the altitude limit are listed too, remembered
// between visits and shared by both target pages.
export function useShowLow() {
  const [show, setShow] = useState(() => localStorage.getItem('satfov-low') === '1')
  return [show, (next) => { localStorage.setItem('satfov-low', next ? '1' : ''); setShow(next) }]
}

// The Messier objects that are up but not among the tiles, and why. left: what
// leftOut() gave. faint: why an object that is high enough has no tile.
export function LeftOut({ left, ranked, group, showLow, setShowLow, minAlt, faint }) {
  const tiles = new Set(ranked.map((r) => r.name))
  const names = (entries) => entries.filter((e) => group === 'all' || groupOf(e.kind) === group)
    .map((e) => e.name).sort((a, b) => a.slice(1) - b.slice(1))
  const low = names(left.low.filter((e) => !showLow || tiles.has(e.name)))
  const others = names([...left.other, ...(showLow ? left.low : [])].filter((e) => !tiles.has(e.name)))
  if (!low.length && !others.length) return null
  const one = low.length === 1
  return (
    <div className="left-out">
      {low.length > 0 && (
        <div className="left-out-low">
          <button aria-pressed={showLow} onClick={() => setShowLow(!showLow)}>{showLow ? 'Hide low objects' : 'Show low objects'}</button>
          <span>{showLow ? `Listed and marked Low: ${low.join(', ')}. ${one ? 'It is' : 'They are'} too low from here for your ${minAlt}° limit.`
            : `${low.length} Messier ${one ? 'object is' : 'objects are'} up but too low from here for your ${minAlt}° limit: ${low.join(', ')}.`}</span>
        </div>
      )}
      {others.length > 0 && (
        <details>
          <summary>{others.length} {low.length ? 'more ' : ''}Messier {others.length === 1 ? 'object is' : 'objects are'} up but {faint}</summary>
          <p>{others.join(', ')}</p>
        </details>
      )}
    </div>
  )
}

// The row above the gallery and detail: kind of object, tier tabs, search.
export function TierBar({ tiers, counts, tier, setTier, group, chooseGroup, query, setQuery, placeholder }) {
  return (
    <div className="tier-bar">
      <div className="seg group-seg" role="group" aria-label="Kind of object">
        {GROUPS.map(([key, title]) => (
          <button key={key} className={group === key ? 'on' : ''} aria-pressed={group === key}
            onClick={() => chooseGroup(key)}>{title}</button>
        ))}
      </div>
      <div className="tier-tabs" role="tablist">
        {tiers.map(([key, title]) => (
          <button key={key} role="tab" aria-selected={!query && tier === key} onClick={() => { setTier(key); setQuery('') }}>
            {title}<em>{counts[key] || 0}</em>
          </button>
        ))}
      </div>
      <input id="target-search" className="search" type="search" value={query} placeholder={placeholder}
        aria-label="Search targets" onChange={(e) => setQuery(e.target.value)} />
    </div>
  )
}

// What can be done with the chosen target, with anything one of them opens below.
export function ActionBar({ children, panel }) {
  return (
    <div className="actions">
      <div className="seg action-seg" role="group" aria-label="For this target">{children}</div>
      {panel}
    </div>
  )
}

export function Modal({ title, onClose, wide, children }) {
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])
  // In <body>, so no animated or scrolling ancestor can trap it.
  return createPortal(
    <div className="modal-back" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className={wide ? 'modal wide' : 'modal'} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-hd">
          <b>{title}</b>
          <button onClick={onClose} autoFocus>Close</button>
        </div>
        {children}
      </div>
    </div>, document.body
  )
}

export function GalleryTile({ r, active, onSelect }) {
  const fov = Math.max(0.15, ((r.size || 10) * 1.5) / 60)
  const src = skyImageUrl(r.ra, r.dec, fov, 1, 200)
  const [bad, setBad] = useState('')
  return (
    <button className={`gtile${active ? ' active' : ''}`} onClick={onSelect}>
      {r.planet ? <span className="gtile-ph"><i className="disc" style={{ background: PLANET_COLOUR[r.name] }} /></span>
        : bad === src
        ? <span className="gtile-ph">{r.name}</span>
        : <img key={src} src={src} alt={r.label} loading="lazy" onError={() => setBad(src)} />}
      <span className="gtile-grad" />
      {r.low && <span className="gtile-low">Low</span>}
      <span className="gtile-info">
        <span className="gtile-name">{r.label.replace(/\((NGC|IC) \d+, /, '(')}</span>
        <span className="gtile-score">{r.score}</span>
      </span>
    </button>
  )
}

// The score for one night, where the sky score covers it.
function SkyScore({ date, outlook, session }) {
  const [explain, setExplain] = useState(false)
  const score = Math.round(outlook.clear * 100)
  const go = score >= 60
  const verdict = outlook.rough ? (go ? 'may be worth it' : 'probably not') : (go ? 'worth going out' : 'not worth it')
  return (
    <div className="sky-score">
      <b className={go ? 'clr-ok' : 'clr-bad'}>{score}</b>
      <div>
        <strong>{date === observingDay() ? 'Tonight' : dayName(date)}: {verdict}</strong>
        <span>Sky score: the share of {session ? 'your session' : 'the dark hours'} expected to be clear. 0 means do not go, 100 no cloud at all.</span>
        {outlook.range && <span>The weather models on their own say {pct(outlook.range[0])} to {pct(outlook.range[1])} clear.</span>}
        {outlook.rough && <span>This far ahead the score is {outlook.weak ? 'little better than the usual odds' : 'less reliable'}.</span>}
        <button className="link" aria-haspopup="dialog" onClick={() => setExplain(true)}>How we created the score</button>
      </div>
      {explain && (
        <Modal title="How we created the score" wide onClose={() => setExplain(false)}>
          <Suspense fallback={<p className="muted">Loading…</p>}><Report /></Suspense>
        </Modal>
      )}
    </div>
  )
}

// The session times, the nights to choose from, and the chosen night's facts.
export function SessionNights({ sky, setTimes, nights, chosen, picked, setPicked, outlooks, lat }) {
  const shown = chosen || nights?.[0]
  const outlook = shown && outlooks?.[nights.indexOf(shown)]
  return (
    <>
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
              <MoonPhase percent={n.summary.moonPercent} litRight={n.summary.moonWaxing === (Number(lat) >= 0)} />
              <small>{n.summary.moonPercent}% Moon</small>
              <small>{n.summary.moonlessHours.toFixed(1)} h dark</small>
              <small className={!outlooks[i] ? '' : Math.round(outlooks[i].clear * 100) >= 60 ? 'clr-ok' : 'clr-bad'}>
                {!outlooks[i] ? 'no forecast' : `${pct(outlooks[i].clear)} clear`}
              </small>
              {outlooks[i]?.rough && <small className="outlook">{outlooks[i].weak ? 'little better than the usual odds' : 'rough outlook'}</small>}
            </button>
          ))}
        </nav>
      )}

      {outlook?.scored && <SkyScore date={shown.date} outlook={outlook} session={Boolean(sky.startTime || sky.endTime)} />}

      {shown && (chosen || nights.length === 1) && (
        <div className="night-info">
          <span>Dark <b>{time(shown.summary.darkStart)} – {time(shown.summary.darkEnd)}</b></span>
          <span>Moonrise <b>{time(shown.summary.moonrise)}</b></span>
          <span>Moonset <b>{time(shown.summary.moonset)}</b></span>
        </div>
      )}
    </>
  )
}
