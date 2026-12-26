import { useEffect, useMemo, useRef, useState } from 'react'

// Two aligned single-series charts sharing one time axis (no dual axis):
//   1. crossings per bin (bars)   2. target elevation (line)
// Times are shown in the browser's local time zone.

const M = { top: 10, right: 12, bottom: 24, left: 36 }
const fmtTime = (ms) =>
  new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function useWidth() {
  const ref = useRef(null)
  const [w, setW] = useState(600)
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width)))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

function timeTicks(t0, t1, width) {
  const span = t1 - t0
  const steps = [15, 30, 60, 120, 180].map((m) => m * 60000)
  const step = steps.find((s) => span / s <= Math.max(3, width / 90)) || 6 * 3600000
  const first = Math.ceil(t0 / step) * step
  const out = []
  for (let t = first; t <= t1; t += step) out.push(t)
  return out
}

function niceMax(v) {
  if (v <= 4) return 4
  const p = 10 ** Math.floor(Math.log10(v))
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((k) => k * p).find((n) => n >= v)
}

// Bar with 4px rounded top, square at the baseline.
function barPath(x, y, w, h) {
  const r = Math.min(4, w / 2, h)
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
}

export function CrossingsChart({ start, end, crossings, binMinutes = 10 }) {
  const [ref, width] = useWidth()
  const [hover, setHover] = useState(null)
  const height = 150
  const t0 = Date.parse(start)
  const t1 = Date.parse(end)
  const binMs = binMinutes * 60000

  const bins = useMemo(() => {
    const n = Math.max(1, Math.ceil((t1 - t0) / binMs))
    const out = Array.from({ length: n }, (_, i) => ({ t: t0 + i * binMs, n: 0 }))
    for (const c of crossings) {
      const i = Math.floor((Date.parse(c.entry) - t0) / binMs)
      if (i >= 0 && i < n) out[i].n += 1
    }
    return out
  }, [crossings, t0, t1, binMs])

  const iw = width - M.left - M.right
  const ih = height - M.top - M.bottom
  const ymax = niceMax(Math.max(...bins.map((b) => b.n), 1))
  const x = (t) => M.left + ((t - t0) / (t1 - t0)) * iw
  const y = (v) => M.top + ih - (v / ymax) * ih
  const bw = Math.max(1, (iw / bins.length) - 2) // 2px gap between bars
  const yTicks = [0, ymax / 2, ymax]

  return (
    <div className="chart-wrap" ref={ref}>
      <svg className="chart" width={width} height={height} role="img"
        aria-label={`Satellite crossings per ${binMinutes} minutes`}>
        {yTicks.map((v) => (
          <g key={v}>
            <line className={v === 0 ? 'baseline' : 'gridline'} x1={M.left} x2={width - M.right} y1={y(v)} y2={y(v)} />
            <text x={M.left - 6} y={y(v) + 4} textAnchor="end">{v}</text>
          </g>
        ))}
        {timeTicks(t0, t1, iw).map((t) => (
          <text key={t} x={x(t)} y={height - 6} textAnchor="middle">{fmtTime(t)}</text>
        ))}
        {bins.map((b, i) => b.n > 0 && (
          <path key={i} className={`bar${hover === i ? ' hover' : ''}`}
            d={barPath(x(b.t) + 1, y(b.n), bw, y(0) - y(b.n))} />
        ))}
        {/* Hit targets: full-height columns, larger than the bars. */}
        {bins.map((b, i) => (
          <rect key={`h${i}`} x={x(b.t)} y={M.top} width={iw / bins.length} height={ih}
            fill="transparent" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
        ))}
      </svg>
      {hover !== null && (
        <div className="tooltip" style={{ left: x(bins[hover].t + binMs / 2), top: y(bins[hover].n) }}>
          {fmtTime(bins[hover].t)}–{fmtTime(bins[hover].t + binMs)} · <b>{bins[hover].n}</b> crossing{bins[hover].n === 1 ? '' : 's'}
        </div>
      )}
    </div>
  )
}

export function ElevationChart({ start, end, elevation, minEl }) {
  const [ref, width] = useWidth()
  const [hover, setHover] = useState(null)
  const height = 130
  const t0 = Date.parse(start)
  const t1 = Date.parse(end)
  const pts = elevation.map(([t, e]) => [Date.parse(t), e])
  const lo = Math.max(-30, Math.min(0, Math.floor(Math.min(...pts.map((p) => p[1])) / 10) * 10))
  const iw = width - M.left - M.right
  const ih = height - M.top - M.bottom
  const x = (t) => M.left + ((t - t0) / (t1 - t0)) * iw
  const y = (v) => M.top + ih - ((v - lo) / (90 - lo)) * ih
  const d = pts.map(([t, e], i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)},${y(e).toFixed(1)}`).join('')
  const yTicks = [lo, 0, 30, 60, 90].filter((v, i, a) => v >= lo && a.indexOf(v) === i)

  function onMove(ev) {
    const rect = ev.currentTarget.getBoundingClientRect()
    const t = t0 + ((ev.clientX - rect.left - M.left) / iw) * (t1 - t0)
    let best = 0
    pts.forEach((p, i) => { if (Math.abs(p[0] - t) < Math.abs(pts[best][0] - t)) best = i })
    setHover(best)
  }

  return (
    <div className="chart-wrap" ref={ref}>
      <svg className="chart" width={width} height={height} role="img"
        aria-label="Target elevation over the window"
        onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <rect className="below" x={M.left} width={iw} y={y(Math.max(minEl, lo))}
          height={Math.max(0, y(lo) - y(Math.max(minEl, lo)))} />
        {yTicks.map((v) => (
          <g key={v}>
            <line className={v === 0 ? 'baseline' : 'gridline'} x1={M.left} x2={width - M.right} y1={y(v)} y2={y(v)} />
            <text x={M.left - 6} y={y(v) + 4} textAnchor="end">{v}°</text>
          </g>
        ))}
        {timeTicks(t0, t1, iw).map((t) => (
          <text key={t} x={x(t)} y={height - 6} textAnchor="middle">{fmtTime(t)}</text>
        ))}
        <path className="line" d={d} />
        {hover !== null && (
          <g>
            <line className="crosshair" x1={x(pts[hover][0])} x2={x(pts[hover][0])} y1={M.top} y2={M.top + ih} />
            <circle className="dot" r={5} cx={x(pts[hover][0])} cy={y(pts[hover][1])} />
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className="tooltip" style={{ left: x(pts[hover][0]), top: y(pts[hover][1]) - 6 }}>
          {fmtTime(pts[hover][0])} · <b>{pts[hover][1].toFixed(1)}°</b>
          {pts[hover][1] < minEl ? ' (below limit)' : ''}
        </div>
      )}
    </div>
  )
}
