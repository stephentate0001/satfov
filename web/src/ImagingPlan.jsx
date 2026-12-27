const time = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
const COLOURS = { L: '#8a909c', R: '#d9483b', G: '#3f9e58', B: '#3b74d9', Ha: '#b3261e', OIII: '#138f8a',
  SII: '#8c3a62', stars: '#c9a227', colour: '#8a909c', HaOIII: '#b5562b', SIIOIII: '#6a4fb3' }
const length = (s) => (s >= 60 && s % 60 === 0 ? `${s / 60} min` : `${s} s`)

export default function ImagingPlan({ plan, assumedOptics, title }) {
  const total = plan.blocks.reduce((sum, b) => sum + (b.end - b.start), 0)
  return (
    <details className="plan" open>
      <summary>{title}: {plan.tonightHours.toFixed(1)} h on the target, from a {plan.sessionHours.toFixed(1)} h session</summary>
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
              <td>{r.label}</td><td>{length(r.seconds)}</td><td>{r.count}</td><td>{(r.minutes / 60).toFixed(1)} h</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="muted">
        For a clean result, aim for about {Math.round(plan.wantedHours)} h in total
        {plan.nights > 1 ? `, roughly ${plan.nights} nights like this one.` : ': one night like this is enough.'}
      </div>
      {plan.dropped.length > 0 && <div className="muted">Too short to also fit {plan.dropped.join(', ')}; they are in the multi-night plan.</div>}
      {assumedOptics && <div className="muted">No aperture entered, so f/5 is assumed.</div>}
    </details>
  )
}

export function ProjectPlan({ project, forecast, dayName }) {
  if (!forecast) return <p className="muted">No cloud forecast, so clear nights can't be picked.</p>
  if (!project) return <p className="muted">No night in your range has this target and at least 60% clear sky.</p>
  const short = project.wantedHours - project.hours
  return (
    <details className="plan" open>
      <summary>Multi-night plan: {project.hours.toFixed(1)} of {Math.round(project.wantedHours)} h over {project.nights.length} clear night{project.nights.length === 1 ? '' : 's'}</summary>
      <table>
        <thead><tr><th>Night</th><th>Filter</th><th>Exposures</th><th>Total</th></tr></thead>
        <tbody>
          {project.nights.flatMap((n) => n.rows.map((r, i) => (
            <tr key={n.date + r.key}>
              <td>{i === 0 ? `${dayName(n.date)} (${Math.round(n.clear * 100)}% clear)` : ''}</td>
              <td><i className="dot" style={{ background: COLOURS[r.key] }} />{r.label}</td>
              <td>{r.count} × {length(r.seconds)}</td><td>{r.hours.toFixed(1)} h</td>
            </tr>
          )))}
        </tbody>
      </table>
      {short > 0.5 && <div className="muted">About {Math.round(short)} h still to go. Add more nights in setup, or come back when the forecast updates.</div>}
    </details>
  )
}
