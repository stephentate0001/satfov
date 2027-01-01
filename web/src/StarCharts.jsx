// The Star charts page: three charts for an object, one tab and one page each.
import { useEffect, useRef, useState } from 'react'
import { getCameras, getTargets } from './api'
import { loadConstellations, loadDoubles, loadMilkyWay, loadNames, loadStars, loadVariables } from './chartData'
import { savePdf } from './chartPdf'
import { constellationAt, formatDec, formatRa, positionAngle, projector } from './chartProjection'
import { altAz, bestTime, compass, nightOf, PLANETS, planetAt, zenith } from './chartSky'
import { chartSpecs, eyepieceFor, FRAME_WIDTH } from './chartSpecs'
import { nightSamples } from './planner'
import { frameFor, loadSettings, skySqm } from './settings'
import SkyChart from './SkyChart'
import { lookupTarget } from './staticSearch'
import TargetPicker from './TargetPicker'

const stamp = (ms) => new Date(ms).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
// A date as the datetime-local box wants it.
const forInput = (ms) => {
  const d = new Date(ms)
  return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

// The extras on the charts, remembered between visits.
const OPTIONS = [['milkyWay', 'Milky Way'], ['marks', 'Double and variable stars'], ['hop', 'Star-hop route']]
// Room under the finder chart for the route in words.
const HOP_HEIGHT = 192
const KEY = 'chart-options'
function loadOptions() {
  const given = { milkyWay: true, marks: true, hop: false }
  try { return { ...given, ...JSON.parse(localStorage.getItem(KEY)) } } catch { return given }
}

// The area the finder chart covers, as points round its edge.
function outlineOf(finder, target) {
  const scale = FRAME_WIDTH / finder.width
  const { unproject } = projector({ ra: target.ra_deg, dec: target.dec_deg, scale, cx: 0, cy: 0, up: finder.up, mirror: finder.mirror })
  const x = FRAME_WIDTH / 2, y = finder.height / 2
  const corners = [[-x, -y], [x, -y], [x, y], [-x, y]]
  return corners.flatMap(([ax, ay], i) => {
    const [bx, by] = corners[(i + 1) % 4]
    return [0, 0.25, 0.5, 0.75].map((t) => unproject(ax + (bx - ax) * t, ay + (by - ay) * t))
  })
}

// Everything the three pages need. asked: {time, night}, either or neither.
async function makeChart(name, asked, use, { observer, setup, sky }) {
  if (name === 'Moon') throw new Error('The Moon needs no chart: you can’t miss it.')
  const where = observer.lat === '' || observer.lon === '' ? null
    : { lat: Number(observer.lat), lon: Number(observer.lon), alt_m: Number(observer.alt_m) || 0 }
  const [targets, constellations, names, cameras, milkyWay, doubles, variables] = await Promise.all([getTargets(), loadConstellations(),
    loadNames(), getCameras(), loadMilkyWay(), loadDoubles(), loadVariables()])
  const planet = PLANETS.includes(name)
  const found = planet ? null : lookupTarget(name, targets)
  let time = asked.time
  if (!time) {
    const night = asked.night || Date.now()
    const at = planet ? planetAt(name, night, where) : found
    time = where ? bestTime(where, night, at.ra_deg, at.dec_deg) : night
  }
  let target = found
  if (planet) {
    target = planetAt(name, time, where)
    target.constellation = constellationAt(constellations.bounds, target.ra_deg, target.dec_deg)
  }
  const place = where && altAz(where, time, target.ra_deg, target.dec_deg)
  const zenithAngle = where ? positionAngle([target.ra_deg, target.dec_deg], zenith(where, time)) : null
  const eyepiece = eyepieceFor({ target, targets, setup, sqm: skySqm(sky), samples: where && nightSamples(where, nightOf(time)) })
  const specs = chartSpecs({ setup, use, zenithAngle, eyepiece, frame: frameFor(setup, cameras) })
  const stars = await Promise.all(specs.map((s) => loadStars(target.ra_deg, target.dec_deg, s.radius, s.limit)))

  const when = !where ? 'Enter your location on the Setup tab to see the time, height and direction.'
    : `${stamp(time)} · ${place.alt < 0 ? 'below the horizon' : `${place.alt.toFixed(0)}° up in the ${compass(place.az)}`}`
  const mag = target.v_mag ?? target.b_mag
  const arcmin = (v) => Number(v.toFixed(1))
  const size = target.major_axis_arcmin
  const constellation = constellations.names[target.constellation] || (target.constellation?.startsWith('Se') ? 'Serpens' : '')
  const details = [target.type, constellation, `RA ${formatRa(target.ra_deg)}`, `Dec ${formatDec(target.dec_deg)}`,
    mag != null && `mag ${mag.toFixed(1)}`,
    size && `${arcmin(size)}′${target.minor_axis_arcmin ? ` × ${arcmin(target.minor_axis_arcmin)}′` : ''}`].filter(Boolean).join(' · ')
  return { target, targets, constellations, names, milkyWay, doubles, variables, where, time, when, details, specs, stars,
    low: place && place.alt < 0 }
}

export default function StarCharts({ hash }) {
  const [path, query] = hash.split('?')
  const name = decodeURIComponent(path.split('/')[2] || '')
  const [settings] = useState(loadSettings)
  const [asked, setAsked] = useState(() => {
    const given = new URLSearchParams(query)
    return { time: Number(given.get('t')) || null, night: Number(given.get('night')) || null }
  })
  const [use, setUse] = useState(new URLSearchParams(query).get('use') === 'imaging' ? 'imaging' : 'visual')
  const [tab, setTab] = useState(0)
  const [left, setLeft] = useState([]) // charts left out of printing
  const [options, setOptions] = useState(loadOptions)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const page = useRef(null)
  const [chart, setChart] = useState(null)
  const [error, setError] = useState('')
  const [text, setText] = useState(name)

  useEffect(() => {
    setError('')
    if (!name) return undefined
    let stale = false
    makeChart(name, asked, use, settings).then((made) => !stale && setChart(made))
      .catch((e) => { if (!stale) { setError(e.message); setChart(null) } })
    return () => { stale = true }
  }, [name, asked, use, settings])

  function choose(key, on) {
    const next = { ...options, [key]: on }
    setOptions(next)
    localStorage.setItem(KEY, JSON.stringify(next))
  }
  async function save() {
    setSaving(true)
    setSaveError('')
    try {
      const sheets = page.current.querySelectorAll('.chart-sheet:not(.skip) svg.chart-page')
      await savePdf([...sheets], settings.setup.paper, `${name} star charts.pdf`)
    } catch (e) {
      setSaveError(e.message)
    }
    setSaving(false)
  }
  function show(e) {
    e.preventDefault()
    if (text.trim()) window.location.hash = `#/charts/${encodeURIComponent(text.trim())}`
  }
  const specs = chart ? chart.specs.map((s) => (s.id === 'finder' && options.hop ? { ...s, height: HOP_HEIGHT, hop: true } : s)) : []
  const printing = specs.filter((s) => !left.includes(s.id))

  return (
    <div className="charts" ref={page}>
      {/* Only while this page is open, so other pages print as before. */}
      <style>{`@page { size: ${settings.setup.paper === 'a4' ? 'A4' : 'letter'} portrait; margin: 10mm }`}</style>
      <div className="charts-bar">
        <form onSubmit={show}>
          <TargetPicker value={name} onChange={setText} />
          <button type="submit">Show charts</button>
        </form>
        <button className="primary" onClick={() => window.print()} disabled={!printing.length}>
          Print {printing.length === 1 ? '1 page' : `${printing.length} pages`}
        </button>
        <button onClick={save} disabled={!printing.length || saving}>{saving ? 'Making the PDF…' : 'Download PDF'}</button>
      </div>
      {(error || saveError) && <div className="error">{error || saveError}</div>}
      {!name && <p className="muted">Choose an object to make its charts.</p>}
      {name && !chart && !error && <p className="muted">Drawing the charts…</p>}
      {chart && (<>
        <div className="charts-bar">
          <label className="muted">Chart time{' '}
            <input type="datetime-local" value={forInput(chart.time)}
              onChange={(e) => e.target.value && setAsked({ time: new Date(e.target.value).getTime() })} />
          </label>
          <button onClick={() => setAsked({ night: chart.time })}>Best time that night</button>
          <div className="seg">
            <button className={use === 'visual' ? 'on' : ''} onClick={() => setUse('visual')}>Eyepiece</button>
            <button className={use === 'imaging' ? 'on' : ''} onClick={() => setUse('imaging')}>Camera</button>
          </div>
        </div>
        <div className="charts-bar">
          <span className="muted">Show:</span>
          {OPTIONS.map(([key, label]) => (
            <label key={key} className="chart-option">
              <input type="checkbox" checked={options[key]} onChange={(e) => choose(key, e.target.checked)} /> {label}
            </label>
          ))}
        </div>
        {chart.low && <p className="warn">{chart.target.label} is below your horizon at this time.</p>}
        <div className="charts-bar" role="tablist">
          {specs.map((s, i) => (
            <span key={s.id} className="chart-tab">
              <button role="tab" aria-selected={tab === i} onClick={() => setTab(i)}>{i + 1}. {s.title}</button>
              <label title="Include when printing">
                <input type="checkbox" checked={!left.includes(s.id)}
                  onChange={(e) => setLeft(e.target.checked ? left.filter((id) => id !== s.id) : [...left, s.id])} />
                print
              </label>
            </span>
          ))}
        </div>
        {specs.map((s, i) => (
          <div key={s.id} className={`chart-sheet${tab === i ? '' : ' away'}${left.includes(s.id) ? ' skip' : ''}`}>
            <SkyChart spec={s} number={i + 1} total={specs.length} target={chart.target} when={chart.when} details={chart.details}
              where={chart.where} time={chart.time} outline={s.id === 'wide' ? outlineOf(specs[1], chart.target) : null} stars={chart.stars[i]}
              names={chart.names} constellations={chart.constellations} targets={chart.targets}
              milkyWay={options.milkyWay ? chart.milkyWay : null} doubles={options.marks ? chart.doubles : null}
              variables={options.marks ? chart.variables : null} />
          </div>
        ))}
        <p className="muted">
          Finder and telescope type are set on the <a href="#/setup">Setup</a> tab. In the print window, turn off headers and footers.
        </p>
      </>)}
    </div>
  )
}
