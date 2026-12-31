// The Star charts page: choose an object, see its chart, print it.
import { useEffect, useState } from 'react'
import { getTargets } from './api'
import { FINDER_CHART, loadConstellations, loadNames, loadStars } from './chartData'
import SkyChart from './SkyChart'
import { lookupTarget } from './staticSearch'
import TargetPicker from './TargetPicker'

export default function StarCharts({ hash }) {
  const name = decodeURIComponent(hash.split('/')[2] || '')
  const [chart, setChart] = useState(null)
  const [error, setError] = useState('')
  const [text, setText] = useState(name)

  useEffect(() => {
    setChart(null)
    setError('')
    if (!name) return undefined
    let stale = false
    getTargets().then(async (targets) => {
      const target = lookupTarget(name, targets)
      const [stars, names, constellations] = await Promise.all([
        loadStars(target.ra_deg, target.dec_deg, FINDER_CHART.radius, FINDER_CHART.limit), loadNames(), loadConstellations(),
      ])
      if (!stale) setChart({ target, targets, stars, names, constellations })
    }).catch((e) => !stale && setError(e.message))
    return () => { stale = true }
  }, [name])

  function show(e) {
    e.preventDefault()
    if (text.trim()) window.location.hash = `#/charts/${encodeURIComponent(text.trim())}`
  }

  return (
    <div className="charts">
      {/* Only while this page is open, so other pages print as before. */}
      <style>{'@page { size: letter portrait; margin: 10mm }'}</style>
      <div className="charts-bar">
        <form onSubmit={show}>
          <TargetPicker value={name} onChange={setText} />
          <button type="submit">Show chart</button>
        </form>
        <button className="primary" onClick={() => window.print()} disabled={!chart}>Print</button>
      </div>
      {error && <div className="error">{error}</div>}
      {!name && <p className="muted">Choose an object to make its finder chart.</p>}
      {name && !chart && !error && <p className="muted">Drawing the chart…</p>}
      {chart && <SkyChart {...chart} />}
      {chart && <p className="muted">Prints on one Letter page. In the print window, turn off headers and footers.</p>}
    </div>
  )
}
