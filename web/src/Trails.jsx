import { useState } from 'react'
import { runSearch } from './api'
import { setupBody } from './settings'

const DARK_SUN_EL = -12 // the satellite page's default for a dark sky
export const isLit = (c) => c.sunlit_fraction > 0 && c.sun_el_deg <= DARK_SUN_EL
const time = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function summarise(found, frames) {
  const lit = found.crossings.filter(isLit)
  const hours = new Map()
  for (const c of lit) {
    const hour = new Date(c.entry).setMinutes(0, 0, 0)
    hours.set(hour, (hours.get(hour) || 0) + 1)
  }
  const busiest = [...hours].sort((a, b) => b[1] - a[1])[0]
  return { lit: lit.length, all: found.crossings.length,
    share: frames ? Math.min(100, Math.round((100 * lit.length) / frames)) : null,
    busiest: busiest && { from: new Date(busiest[0]), count: busiest[1] } }
}

// Sunlit satellite trails through the frame for one target's session. Run on
// request, because it works through every active satellite.
export default function Trails({ r, observer, setup, minAlt, done, onDone }) {
  const [state, setState] = useState({})
  const frames = r.plan?.rows.reduce((sum, row) => sum + row.count, 0) || 0
  const daysAhead = Math.floor((r.start - Date.now()) / 86400000)

  async function count() {
    setState({ busy: 0 })
    try {
      const results = await runSearch({
        observer: { lat: Number(observer.lat), lon: Number(observer.lon), alt_m: Number(observer.alt_m) || 0 },
        // The sky picture is north up, so the frame searched must be too.
        field: { kind: 'camera', setup: setupBody({ ...setup, angle_deg: 0 }) },
        targets: [{ name: r.name, start: r.start.toISOString(), end: r.end.toISOString(), angle_deg: null, min_el_deg: minAlt }],
        max_hours: Math.ceil((r.end - r.start) / 3600000) || 1,
      }, (p) => setState({ busy: p }))
      onDone({ ...summarise(results.targets[0], frames), crossings: results.targets[0].crossings })
      setState({})
    } catch (e) { setState({ error: e.message }) }
  }

  const { busy, error } = state
  return (
    <div className="trails">
      {!done && (
        <button className="sat-btn" disabled={busy !== undefined} onClick={count}>
          {busy !== undefined ? `Counting… ${Math.round(busy * 100)}%` : 'Count sunlit satellite trails in this session'}
        </button>
      )}
      {done && (
        <p>
          <b>{done.lit} sunlit trail{done.lit === 1 ? '' : 's'}</b> from {time(r.start)} to {time(r.end)}
          {done.share !== null && done.lit > 0 && `, in roughly ${done.share || 'under 1'}% of your ${frames} frames`}.
          {done.busiest && done.lit > 1 && ` Busiest hour starts ${time(done.busiest.from)} (${done.busiest.count}).`}
          <span className="muted"> {done.all} crossings in all, most of them in Earth's shadow. In the picture above, sunlit tracks are red.</span>
        </p>
      )}
      {daysAhead >= 3 && <div className="muted">This night is {daysAhead} days off. Orbits drift, so treat the count as rough.</div>}
      {error && <div className="error">{error}</div>}
    </div>
  )
}
