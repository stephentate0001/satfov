import { useMemo, useState } from 'react'
import { CrossingsChart, ElevationChart } from './Charts'
import FieldView from './FieldView'

const fmtTime = (iso, withSeconds = true) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', ...(withSeconds && { second: '2-digit' }) })
const fmtDateTime = (iso) =>
  new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

const lightText = (c) => {
  if (!c.sunlit_fraction) return 'shadow'
  return c.sunlit_fraction === 1 ? 'sunlit' : 'part sunlit'
}
const countLit = (crossings, darkEl) =>
  crossings.filter((c) => c.sunlit_fraction > 0 && c.sun_el_deg <= darkEl).length

const COLUMNS = [
  ['entry', 'Entry', (c) => fmtTime(c.entry) + (c.entry_clipped ? ' ‹' : '')],
  ['sunlit_fraction', 'Light', lightText],
  ['name', 'Satellite', (c) => c.name],
  ['norad_id', 'NORAD', (c) => c.norad_id],
  ['duration_s', 'Duration s', (c) => c.duration_s.toFixed(1) + (c.exit_clipped ? ' ›' : '')],
  ['min_offaxis_deg', 'From centre °', (c) => c.min_offaxis_deg.toFixed(2)],
  ['el_deg', 'Elevation °', (c) => c.el_deg.toFixed(1)],
  ['range_km', 'Range km', (c) => Math.round(c.range_km).toLocaleString()],
  ['angular_speed_deg_s', 'Speed °/s', (c) => c.angular_speed_deg_s.toFixed(2)],
]

function downloadCsv(results) {
  const head = ['target', 'norad_id', 'name', 'entry_utc', 'exit_utc', 'duration_s',
    'min_offaxis_deg', 'az_deg', 'el_deg', 'range_km', 'angular_speed_deg_s', 'epoch_age_days', 'sunlit_fraction', 'sun_el_deg']
  const rows = results.targets.flatMap((t) => t.crossings.map((c) => [
    t.target.label, c.norad_id, c.name, c.entry, c.exit, c.duration_s, c.min_offaxis_deg,
    c.az_deg, c.el_deg, c.range_km, c.angular_speed_deg_s, c.epoch_age_days,
    c.sunlit_fraction, c.sun_el_deg]))
  const esc = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v)
  const csv = [head, ...rows].map((r) => r.map(esc).join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  a.download = 'satellite-crossings.csv'
  a.click()
  URL.revokeObjectURL(a.href)
}

function CrossingsTable({ crossings: all, sunlitOnly }) {
  const crossings = useMemo(
    () => (sunlitOnly ? all.filter((c) => c.sunlit_fraction > 0) : all), [all, sunlitOnly])
  const [sort, setSort] = useState(['entry', 1])
  const [showAll, setShowAll] = useState(false)
  const sorted = useMemo(() => {
    const [k, dir] = sort
    return [...crossings].sort((a, b) => (a[k] > b[k] ? dir : a[k] < b[k] ? -dir : 0))
  }, [crossings, sort])
  const rows = showAll ? sorted : sorted.slice(0, 25)
  if (!crossings.length) return sunlitOnly && all.length ? <p className="muted">No sunlit crossings.</p> : null
  return (
    <>
      <div className="table-scroll">
        <table className="crossings">
          <thead>
            <tr>
              {COLUMNS.map(([k, label]) => (
                <th key={k} onClick={() => setSort(([sk, d]) => [k, sk === k ? -d : 1])}>
                  {label}{sort[0] === k ? (sort[1] > 0 ? ' ▲' : ' ▼') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((c, i) => (
              <tr key={`${c.norad_id}-${c.entry}-${i}`}>
                {COLUMNS.map(([k, , f]) => <td key={k}>{f(c)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        {crossings.length > 25 && (
          <button className="link" onClick={() => setShowAll((s) => !s)}>
            {showAll ? 'Show first 25' : `Show all ${crossings.length}`}
          </button>
        )}
        {crossings.some((c) => c.entry_clipped || c.exit_clipped) && (
          <span className="muted">‹ already in frame when the search started · › still in frame when it ended</span>
        )}
      </div>
    </>
  )
}

function TargetResult({ r, darkEl, sunlitOnly }) {
  const t = r.target
  return (
    <section className="card">
      <div className="result-head">
        <h3>{t.label}</h3>
        <span className="muted">{[t.type, t.constellation].filter(Boolean).join(' in ')}</span>
      </div>
      <div className="facts">
        <span>Window <b>{fmtDateTime(r.start)} – {fmtTime(r.end, false)}</b></span>
        <span>Field <b>{r.field}</b></span>
        {r.up_windows.length > 0
          ? <span>Above {r.min_el_deg}° for <b>{r.hours_up.toFixed(1)} h</b> (max {r.el_max_deg.toFixed(0)}°)</span>
          : <span className="warn">Never above {r.min_el_deg}° in this window (highest {r.el_max_deg.toFixed(1)}°)</span>}
      </div>
      {r.fov && <div className="facts"><span>{r.fov.summary}</span></div>}
      {r.framing && <div className="facts"><span>Framing: {r.framing}</span></div>}

      <div className="tiles" style={{ marginTop: 8 }}>
        <div className="tile"><div className="value">{r.unique_satellites}</div><div className="label">satellites</div></div>
        <div className="tile"><div className="value">{r.total_crossings}</div><div className="label">crossings</div></div>
        <div className="tile"><div className="value">{countLit(r.crossings, darkEl)}</div><div className="label">sunlit in a dark sky</div></div>
        <div className="tile">
          <div className="value">{r.hours_up > 0 ? (r.total_crossings / r.hours_up).toFixed(0) : '–'}</div>
          <div className="label">crossings per hour up</div>
        </div>
      </div>

      <div className="chart-title">Satellite tracks across your field, whole window</div>
      <FieldView frame={r.frame} crossings={r.crossings} />
      <div className="chart-title">Crossings per 10 minutes (your local time)</div>
      <CrossingsChart start={r.start} end={r.end} crossings={r.crossings} />
      <div className="chart-title">Target elevation (shaded: below your {r.min_el_deg}° limit)</div>
      <ElevationChart start={r.start} end={r.end} elevation={r.elevation} minEl={r.min_el_deg} />

      <CrossingsTable crossings={r.crossings} sunlitOnly={sunlitOnly} />
    </section>
  )
}

export default function Results({ results }) {
  const n = results.night
  const [darkEl, setDarkEl] = useState(-12)
  const [sunlitOnly, setSunlitOnly] = useState(false)
  const lit = countLit(results.targets.flatMap((t) => t.crossings), darkEl)
  return (
    <>
      <section className="card">
        <div className="result-head">
          <h2 style={{ margin: 0 }}>Results</h2>
          <button className="ghost" onClick={() => downloadCsv(results)}>Download CSV</button>
        </div>
        <div className="tiles" style={{ marginTop: 12 }}>
          <div className="tile"><div className="value">{n.unique_satellites}</div><div className="label">unique satellites{results.targets.length > 1 ? ' tonight' : ''}</div></div>
          <div className="tile"><div className="value">{n.total_crossings}</div><div className="label">crossings</div></div>
          <div className="tile"><div className="value">{lit}</div><div className="label">sunlit in a dark sky</div></div>
          <div className="tile"><div className="value">{results.targets.length}</div><div className="label">target{results.targets.length === 1 ? '' : 's'}</div></div>
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>
          Searched {results.catalog.objects.toLocaleString()} active satellites
          {results.catalog.downloaded_at && ` (orbits downloaded ${fmtDateTime(results.catalog.downloaded_at)})`}.
          Crossings include satellites in Earth's shadow. A sunlit satellite is not
          necessarily bright enough to see.
        </p>
        <div className="row">
          <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            Sky is dark when the Sun is at or below (°)
            <input type="number" step="1" style={{ width: 70 }} value={darkEl}
              onChange={(e) => setDarkEl(Number(e.target.value))} />
          </label>
          <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <input type="checkbox" checked={sunlitOnly} onChange={(e) => setSunlitOnly(e.target.checked)} />
            List only sunlit crossings
          </label>
        </div>
        {n.max_epoch_age_days > 3 && (
          <p className="warn">Some orbit data is {n.max_epoch_age_days.toFixed(1)} days old; those times may be off by seconds or more.</p>
        )}
      </section>
      {results.targets.map((r, i) => <TargetResult key={i} r={r} darkEl={darkEl} sunlitOnly={sunlitOnly} />)}
    </>
  )
}
