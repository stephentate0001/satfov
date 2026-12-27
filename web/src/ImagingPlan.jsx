const time = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
const COLOURS = { L: '#8a909c', R: '#d9483b', G: '#3f9e58', B: '#3b74d9', Ha: '#b3261e', OIII: '#138f8a',
  SII: '#8c3a62', stars: '#c9a227', colour: '#8a909c', HaOIII: '#b5562b', SIIOIII: '#6a4fb3' }
const length = (s) => (s >= 60 && s % 60 === 0 ? `${s / 60} min` : `${s} s`)

// What to shoot against the user's maximum, with the ideal underneath.
const Exposure = ({ r }) => (r.ideal === undefined ? length(r.seconds) : (
  <>
    {length(r.seconds)} <span className="muted">/ {r.max ? `max ${length(r.max)}` : 'no max'}</span>
    <div className="muted">ideal {length(r.ideal)}</div>
  </>
))

export default function ImagingPlan({ plan, assumedOptics, title }) {
  const total = plan.blocks.reduce((sum, b) => sum + (b.end - b.start), 0)
  return (
    <details className="plan" open>
      <summary>{title}: {plan.tonightHours.toFixed(1)} h of exposures in {plan.sessionHours.toFixed(1)} h on the target</summary>
      <div className="timeline">
        {plan.blocks.map((b) => (
          <span key={b.start.getTime()} style={{ flexGrow: (b.end - b.start) / total, background: COLOURS[b.key] }}
            title={`${b.label} ${time(b.start)} – ${time(b.end)}`} />
        ))}
      </div>
      <ul className="muted blocks">
        {plan.blocks.map((b) => (
          <li key={b.start.getTime()}>
            <i style={{ background: COLOURS[b.key] }} />{time(b.start)} – {time(b.end)} {b.label}
          </li>
        ))}
      </ul>
      <table>
        <thead><tr><th>Filter</th><th>Exposure</th><th>Number</th><th>Total</th></tr></thead>
        <tbody>
          {plan.rows.map((r) => (
            <tr key={r.key}>
              <td>{r.label}</td><td><Exposure r={r} /></td><td>{r.count}</td><td>{(r.minutes / 60).toFixed(1)} h</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="muted">
        For a clean result, aim for about {Math.round(plan.wantedHours)} h in total
        {plan.nights > 1 ? `: about ${plan.nights} sessions like this one. See the multi-night plan.` : ': this session is enough.'}
      </div>
      {plan.dropped.length > 0 && <div className="muted">Too short to also fit {plan.dropped.join(', ')}; they are in the multi-night plan.</div>}
      {assumedOptics && <div className="muted">No aperture entered, so f/5 is assumed.</div>}
    </details>
  )
}

export function ProjectPlan({ project, slot, dayName }) {
  if (!project || !project.nights.length) return <p className="muted">No night in your range suits this target in your session hours.</p>
  const short = project.wantedHours - project.hours
  const count = project.nights.length
  return (
    <details className="plan" open>
      <summary>Multi-night plan, {slot}: {project.hours.toFixed(1)} of {Math.round(project.wantedHours)} h over {count} night{count === 1 ? '' : 's'}</summary>
      {!project.forecastClear && <div className="warn">No night is forecast at least 60% clear. This is how to split the time if the sky clears.</div>}
      <table className="project">
        <thead><tr><th>Night</th><th>Time</th><th>Filter</th><th>Exposures</th><th>Total</th></tr></thead>
        <tbody>
          {project.nights.flatMap((n) => n.rows.map((r, i) => (
            <tr key={n.date + r.start.getTime()}>
              <td>{i === 0 ? `${dayName(n.date)} (${n.clear === null ? 'no forecast' : `${Math.round(n.clear * 100)}% clear`})` : ''}</td>
              <td>{time(r.start)} – {time(r.end)}</td>
              <td><i className="dot" style={{ background: COLOURS[r.key] }} />{r.label}</td>
              <td>{r.count} × <Exposure r={r} /></td><td>{r.hours.toFixed(1)} h</td>
            </tr>
          )))}
        </tbody>
      </table>
      {short > 0.5 && <div className="muted">About {Math.round(short)} h still to go. Add more nights in setup, or come back when the forecast updates.</div>}
    </details>
  )
}
