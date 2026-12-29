import SeasonHeader from './SeasonHeader'
import { useSeason } from './useSeason'

const mean = (values) => values.reduce((a, b) => a + b, 0) / (values.length || 1)

// The next twelve months, from tonight.
function months(nights, chances) {
  const groups = new Map()
  nights.forEach((n, i) => {
    const key = `${n.date.getFullYear()}-${n.date.getMonth()}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push({ ...n, clear: chances[i] ?? 0 })
  })
  return [...groups.values()].map((list) => ({
    label: list[0].date.toLocaleDateString([], { month: 'short', year: 'numeric' }),
    count: list.length,
    hours: mean(list.map((n) => n.hours)),
    maxAlt: Math.max(...list.map((n) => n.maxAlt)),
    clear: list.reduce((sum, n) => sum + n.clear, 0),
    // Share of the project an average month like this gets done.
    progress: list.reduce((sum, n) => sum + n.clear * n.progress, 0),
  }))
}

export default function Calendar() {
  const season = useSeason()
  const { nights, chances } = season
  const rows = chances ? months(nights, chances) : null
  const best = rows && Math.max(...rows.map((r) => r.progress))

  return (
    <div className="app">
      <SeasonHeader title="Target calendar" season={season}
        intro="Which months suit a target, allowing for altitude, darkness, the Moon and typical cloud?" />
      {rows && best === 0 && <p className="warn">This target never gets high enough, for long enough, in your hours.</p>}
      {rows && best > 0 && (<>
        <section className="card">
          <h2>How much of the project each month usually gets done</h2>
          <div className="bars">
            {rows.map((r) => (<Month key={r.label} r={r} best={best} />))}
          </div>
        </section>
        <section className="card">
          <h2>Why</h2>
          <div className="table-scroll"><table className="crossings">
            <thead><tr><th>Month</th><th>Nights</th><th>Usually clear</th><th>Hours on target per clear night</th><th>Highest</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.label}><td>{r.label}</td><td>{r.count}</td><td>{r.clear.toFixed(0)}</td><td>{r.hours.toFixed(1)}</td>
                <td>{r.maxAlt ? `${r.maxAlt.toFixed(0)}°` : '–'}</td></tr>
            ))}</tbody>
          </table></div>
          <p className="muted" style={{ marginBottom: 0 }}>
            Clear nights are the ten-year average from a cloud model. Over 100% means a typical month can finish it.
            The first and last months may be partial.
          </p>
        </section>
      </>)}
    </div>
  )
}

const Month = ({ r, best }) => (<>
  <span>{r.label}</span>
  <span><i style={{ width: `${(100 * r.progress) / best}%` }} /></span>
  <span className="muted">{Math.round(100 * r.progress)}%</span>
</>)
