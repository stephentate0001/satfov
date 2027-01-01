import TargetPicker from './TargetPicker'

export default function SeasonHeader({ title, intro, season, children }) {
  const { name, setName, entry, target, status, problem } = season
  return (<>
    <header className="top"><h1>{title}</h1></header>
    <p className="muted">{intro} Your location, equipment and filters come from <a href="#/setup">Setup</a>.</p>
    <section className="card">
      <div className="grid">
        <label className="field" style={{ gridColumn: 'span 2' }}>Target
          <TargetPicker value={name} onChange={setName} />
        </label>
        {children}
      </div>
      {entry && target && <p className="muted" style={{ marginBottom: 0 }}>{target.label}
        {entry.guessed && ' · not on the planner’s list, so its filters are guessed from its type'}</p>}
    </section>
    {status && <p className={problem ? 'error' : 'muted'}>{status}</p>}
  </>)
}
