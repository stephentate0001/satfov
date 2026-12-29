import { useMemo, useState } from 'react'
import { day } from './nights'
import { quantile, replay } from './season'
import SeasonHeader from './SeasonHeader'
import { useSeason } from './useSeason'

const date = (d) => d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })
const WHICH = { any: ['Any clear night', null], weekend: ['Fridays and Saturdays', [5, 6]] }

export default function Odds() {
  const [first, setFirst] = useState(() => day(new Date()))
  const [goal, setGoal] = useState(1)
  const [which, setWhich] = useState('any')
  const season = useSeason(first)
  const { nights, history, chances } = season
  const trials = useMemo(() => chances && replay(nights, history, { goal, weekdays: WHICH[which][1] }),
    [chances, goal, which])

  const possible = nights?.filter((n) => n.progress > 0) || []
  // The planner's figure on the best kind of night.
  const hours = possible.length ? Math.min(...possible.map((n) => n.wanted)) * goal : null
  const finished = trials?.filter((t) => t.finish !== null) || []
  // Unfinished years count as later than any date.
  const at = (p) => {
    const i = quantile(trials.map((t) => t.finish ?? Infinity), p)
    return Number.isFinite(i) ? date(nights[i].date) : 'Over a year'
  }
  const stat = (label, value) => <div className="tile card"><div className="label">{label}</div><div className="value" style={{ fontSize: 22 }}>{value}</div></div>

  return (
    <div className="app">
      <SeasonHeader title="Clear-night odds" season={season}
        intro="When will you realistically finish a target? The coming year is replayed with the cloud of past years.">
        <label className="field">Starting
          <input type="date" value={first} onChange={(e) => e.target.value && setFirst(e.target.value)} />
        </label>
        <label className="field">How deep
          <select value={goal} onChange={(e) => setGoal(Number(e.target.value))}>
            <option value={0.5}>Quick (half the planner’s time)</option>
            <option value={1}>The planner’s time</option>
            <option value={2}>Deep (twice the time)</option>
          </select>
        </label>
        <label className="field">You go out on
          <select value={which} onChange={(e) => setWhich(e.target.value)}>
            {Object.entries(WHICH).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
      </SeasonHeader>

      {trials && !possible.length && <p className="warn">This target never gets high enough, for long enough, in your hours.</p>}
      {trials && possible.length > 0 && trials.length > 0 && (<>
        <div className="tiles" style={{ marginTop: 16 }}>
          {stat('Time needed', `about ${hours < 10 ? hours.toFixed(1) : Math.round(hours)} h`)}
          {stat('Even odds of finishing by', at(0.5))}
          {stat('8 years in 10, by', at(0.8))}
          {stat('Finished within a year', `${finished.length} of ${trials.length} years`)}
        </div>
        <section className="card">
          <h2>With each year’s weather</h2>
          <div className="bars">
            {trials.map((t) => (
              <Row key={t.year} label={`${t.year}`} share={t.finish === null ? t.done : (t.finish + 1) / nights.length}
                text={t.finish === null ? `${Math.round(100 * t.done)}% done after a year` : `done ${date(nights[t.finish].date)}, ${t.shot} nights`}
                faded={t.finish === null} />
            ))}
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>
            A longer bar means a later finish. A faded bar did not finish. A night counts if the cloud model had it at
            least 60% clear in your hours, and every such night is used. Moonlight and altitude change how much each night
            is worth. The time needed is a rule of thumb.
          </p>
        </section>
      </>)}
    </div>
  )
}

const Row = ({ label, share, text, faded }) => (<>
  <span>{label}</span>
  <span><i style={{ width: `${Math.max(1, share * 100)}%`, opacity: faded ? 0.35 : 1 }} /></span>
  <span className="muted">{text}</span>
</>)
