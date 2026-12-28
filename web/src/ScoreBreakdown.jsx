const pct = (x) => `${Math.round(x * 100)}%`

// How one target's score on one night was worked out.
export default function ScoreBreakdown({ r, night, ranked }) {
  const p = r.parts
  const rows = [
    ['Time above your altitude limit, in your session', `${p.time.toFixed(1)} h`],
    ['Light pollution keeps', pct(p.pollution)],
    ['Moonlight keeps', pct(p.moon)],
    ['Altitude keeps (lower is dimmer)', pct(p.altitude)],
    [`Signal through ${p.filter}, your best filter`, pct(p.signal)],
    ['Useful hours', `${p.hours.toFixed(1)} h`, true],
    [`Aperture ${Math.round(p.aperture)} mm`, `× ${p.grasp.toFixed(2)}`],
    ['Points for those hours (more hours help less and less)', p.points.toFixed(0), true],
    [`Framing: ${r.framing}`, `× ${p.framing.toFixed(2)}`],
    ['Score', r.score, true],
  ]
  return (
    <div className="breakdown">
      <table>
        <tbody>
          {rows.map(([label, value, total]) => (
            <tr key={label} className={total ? 'total' : ''}><td>{label}</td><td>{value}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="muted">
        For {night}. A rule of thumb for comparing targets: it uses neither the cloud forecast nor the object's own brightness.
        {ranked && ' In "All", each target shows its best night, and cloud affects which night that is.'}
      </p>
    </div>
  )
}
