const time = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
const COLOURS = { L: '#8a909c', R: '#d9483b', G: '#3f9e58', B: '#3b74d9', Ha: '#b3261e', OIII: '#138f8a',
  SII: '#8c3a62', stars: '#c9a227', colour: '#8a909c', HaOIII: '#b5562b', SIIOIII: '#6a4fb3' }
const length = (s) => (s >= 60 && s % 60 === 0 ? `${s / 60} min` : `${s} s`)

export default function ImagingPlan({ plan, assumedOptics }) {
  const total = plan.blocks.reduce((sum, b) => sum + (b.end - b.start), 0)
  return (
    <details className="plan">
      <summary>Imaging plan: {plan.tonightHours.toFixed(1)} h on the target</summary>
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
      {assumedOptics && <div className="muted">No aperture entered, so f/5 is assumed.</div>}
    </details>
  )
}
