import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { MoonPhase, skyImageUrl } from './TargetGraphics'

export const PLANET_COLOUR = { Moon: '#cfcabc', Jupiter: '#d8b58a', Saturn: '#d9c58b', Mars: '#c96a45', Venus: '#eee6c8',
  Mercury: '#a8a29a', Uranus: '#8fd0d0', Neptune: '#6f93d8' }
export const dayName = (date) => new Date(`${date}T12:00:00`).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
export const pct = (share) => `${Math.round(share * 100)}%`
export const time = (d) => (d ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '–')

// The row above the gallery and detail: tier tabs on the left, search on the right.
export function TierBar({ tiers, counts, tier, setTier, query, setQuery, placeholder }) {
  return (
    <div className="tier-bar">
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

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])
  // In <body>, so no animated or scrolling ancestor can trap it.
  return createPortal(
    <div className="modal-back" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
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
      <span className="gtile-info">
        <span className="gtile-name">{r.label.replace(/\((NGC|IC) \d+, /, '(')}</span>
        <span className="gtile-score">{r.score}</span>
      </span>
    </button>
  )
}

// The session times, the nights to choose from, and the chosen night's facts.
export function SessionNights({ sky, setTimes, nights, chosen, picked, setPicked, clear, lat }) {
  const shown = chosen || nights?.[0]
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
    </>
  )
}
