import { useCallback, useEffect, useState } from 'react'
import { darkerSpots, ROAD_FACTOR } from './darkSpots'
import DriveMap, { EVEN, GAIN, LOSS, rgb } from './DriveMap'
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
  // What a session at this distance and sky is worth, in hours at home.
  const valueOf = useCallback((km, sqm) => {
    const drive = (2 * km * ROAD_FACTOR) / speed
    const worth = session * speedup(home, sqm, kind, filter)
    return { drive, worth, net: worth - session - drive }
  }, [home, session, speed, kind, filter])
  const rows = found && found.spots.map((s) => ({ ...s, ...valueOf(s.km, s.sqm) }))
  // The ends of the colour scale: the farthest drive for nothing, and the
  // darkest spot found.
  const range = rows && [-(2 * radius * ROAD_FACTOR) / speed, Math.max(0.1, ...rows.map((r) => r.net))]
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
      {found && (
        <section className="card">
          <h2>Net hours gained or lost by driving</h2>
          <DriveMap home={{ lat: Number(observer.lat), lon: Number(observer.lon) }} radius={radius}
            valueOf={valueOf} range={range} best={best.km ? best : null} />
          <div className="net-scale" style={{ background: `linear-gradient(to right, ${rgb(LOSS)}, ${rgb(EVEN)} ${(100 * -range[0]) / (range[1] - range[0])}%, ${rgb(GAIN)})` }} />
          <div className="row muted" style={{ justifyContent: 'space-between' }}>
            <span>Lose {(-range[0]).toFixed(1)} h</span><span>Grey: break even</span><span>Gain {range[1].toFixed(1)} h</span>
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>
            Point at or tap the map for the figures. The black dot is home and the gold dot the best value. Distances are
            straight lines with 30% added for roads, so places across water are closer on the map than by car.
          </p>
        </section>
      )}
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
