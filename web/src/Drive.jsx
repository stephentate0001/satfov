import { useEffect, useState } from 'react'
import { darkerSpots, ROAD_FACTOR } from './darkSpots'
import { CAMERA_FILTERS, FILTERS, KINDS, speedup } from './planner'
import { loadSettings } from './settings'

export default function Drive() {
  const [{ observer, sky }] = useState(loadSettings)
  const [radius, setRadius] = useState(150)
  const [session, setSession] = useState(4)
  const [speed, setSpeed] = useState(70)
  const [kind, setKind] = useState('galaxy')
  const filters = CAMERA_FILTERS[sky.cameraType].filter((f) => sky.filters[sky.cameraType].includes(f) && f !== 'RGB')
  const [filter, setFilter] = useState(filters[0] || 'L')
  const [found, setFound] = useState(null)
  const [error, setError] = useState('')
  const known = observer.lat !== '' && observer.lon !== ''

  useEffect(() => {
    if (!known) return
    let stale = false
    setFound(null)
    darkerSpots(Number(observer.lat), Number(observer.lon), radius)
      .then((r) => { if (!stale) setFound(r) }).catch((e) => { if (!stale) setError(e.message) })
    return () => { stale = true }
  }, [radius])

  // Map against map: mixing in your own reading for home would skew the rest.
  const home = found?.home
  const rows = found && found.spots.map((s) => {
    const { sqm } = s
    const drive = (2 * s.km * ROAD_FACTOR) / speed
    const worth = session * speedup(home, sqm, kind, filter) // hours at home it equals
    return { ...s, sqm, drive, worth, net: worth - session - drive }
  })
  const best = rows?.reduce((a, b) => (b.net > a.net ? b : a), { net: 0 })

  const select = (label, value, set, options) => (
    <label className="field">{label}
      <select value={value} onChange={(e) => set(e.target.value)}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  )

  return (
    <div className="app">
      <header className="top"><h1>Is the drive worth it?</h1></header>
      <p className="muted">Darker places near you, and what a night there is worth in nights at home. Your location and filters come from <a href="#/">Setup</a>.</p>
      <section className="card">
        <div className="grid">
          {select('Look within', radius, (v) => setRadius(Number(v)), [50, 100, 150, 250, 400].map((v) => [v, `${v} km`]))}
          {select('Hours of imaging', session, (v) => setSession(Number(v)), [2, 3, 4, 6, 8].map((v) => [v, `${v} h`]))}
          {select('Average driving speed', speed, (v) => setSpeed(Number(v)), [50, 70, 90].map((v) => [v, `${v} km/h`]))}
          {select('What you are shooting', kind, setKind, Object.entries(KINDS).map(([k, v]) => [k, v.label]))}
          {select('With', filter, setFilter, filters.map((f) => [f, FILTERS[f].label]))}
        </div>
      </section>

      {!known && <p className="error">Enter your location on the Setup page.</p>}
      {error && <p className="error">{error}</p>}
      {known && !found && !error && <p className="muted">Reading the light pollution map…</p>}
      {rows && !rows.length && <p>Nowhere within {radius} km is noticeably darker than home ({home.toFixed(2)} mag/arcsec²).</p>}
      {rows?.length > 0 && (<>
        <section className="card">
          <h2>{best.km
            ? `Best value: ${best.km.toFixed(0)} km ${best.direction}. ${session} h there is worth ${best.worth.toFixed(1)} h at home.`
            : 'Stay home: no drive here pays for itself.'}</h2>
          <p className="muted" style={{ margin: 0 }}>Home is {home.toFixed(2)} mag/arcsec² on the same map. “Net” is the hours at home it is worth, less the session and the drive both ways.</p>
        </section>
        <section className="card">
          <div className="table-scroll"><table className="crossings">
            <thead><tr><th>Distance</th><th>Direction</th><th>Sky</th><th>Drive both ways</th><th>Worth at home</th><th>Net</th><th>Where</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={`${r.lat},${r.lon}`} style={{ fontWeight: r === best ? 700 : 400 }}>
                <td>{r.km.toFixed(0)} km</td><td>{r.direction}</td><td>{r.sqm.toFixed(2)}</td><td>{r.drive.toFixed(1)} h</td>
                <td>{r.worth.toFixed(1)} h</td><td>{r.net > 0 ? '+' : ''}{r.net.toFixed(1)} h</td>
                <td><a href={`https://www.openstreetmap.org/?mlat=${r.lat.toFixed(4)}&mlon=${r.lon.toFixed(4)}#map=13/${r.lat.toFixed(4)}/${r.lon.toFixed(4)}`} target="_blank" rel="noreferrer">map</a></td>
              </tr>
            ))}</tbody>
          </table></div>
          <p className="muted" style={{ marginBottom: 0 }}>
            These are points on a 2015 light pollution model, not observing sites: one may be a lake, a field or private land,
            so check the map. “Worth at home” rests on the planner’s rule of thumb for how much a bright sky hurts. Distances are straight lines, with 30% added for roads. Moonlight, cloud and setup time are not counted.
          </p>
        </section>
      </>)}
    </div>
  )
}
