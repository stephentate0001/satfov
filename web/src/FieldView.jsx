import { useEffect, useRef, useState } from 'react'

// Every crossing in the search window, drawn on one picture of the camera's
// field. Grey: in Earth's shadow. Red: sunlit. Image up is at the top; at
// rotation 0 that is north, with east to the left, as on the sky.

const MAX_HEIGHT = 480
const PAD = 1 // keeps the border from being cut off

function draw(canvas, frame, crossings, width, height) {
  // Nothing to draw before the page has given the picture a size.
  if (width <= 2 * PAD || height <= 2 * PAD) return
  const ratio = window.devicePixelRatio || 1
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  const ctx = canvas.getContext('2d')
  ctx.scale(ratio, ratio)

  const cx = width / 2
  const cy = height / 2
  const rx = cx - PAD
  const ry = cy - PAD
  const outline = () => {
    ctx.beginPath()
    if (frame.shape === 'circle') ctx.ellipse(cx, cy, rx, ry, 0, 0, 2 * Math.PI)
    else ctx.rect(PAD, PAD, 2 * rx, 2 * ry)
  }
  outline()
  ctx.fillStyle = '#0b0e14'
  ctx.fill()

  ctx.save()
  ctx.clip()
  ctx.lineCap = 'round'
  // Strokes the segments of one colour. x is mirrored to put east on the left.
  const strokeTracks = (sunlit) => {
    for (const { track } of crossings) {
      ctx.beginPath()
      for (let i = 1; i < track.length; i++) {
        const [x0, y0, lit0] = track[i - 1]
        const [x1, y1, lit1] = track[i]
        if (Boolean(lit0 || lit1) !== sunlit) continue
        ctx.moveTo(cx - x0 * rx, cy - y0 * ry)
        ctx.lineTo(cx - x1 * rx, cy - y1 * ry)
      }
      ctx.stroke()
    }
  }
  // Fainter when there are many tracks, so a wide field does not turn solid.
  const alpha = Math.max(0.06, Math.min(0.3, 4 / Math.sqrt(crossings.length || 1)))
  ctx.strokeStyle = `rgba(170, 176, 188, ${alpha})`
  ctx.lineWidth = 1
  strokeTracks(false)
  // Sunlit last, so it is never hidden under grey.
  ctx.strokeStyle = '#ff2d2d'
  ctx.lineWidth = 1.75
  strokeTracks(true)
  ctx.restore()

  outline()
  ctx.strokeStyle = '#5a6272'
  ctx.lineWidth = 1
  ctx.stroke()
}

// Arrows showing where north and east point in the picture.
function Compass({ angle }) {
  const a = (angle * Math.PI) / 180
  const arrows = [['N', Math.sin(a), -Math.cos(a)], ['E', -Math.cos(a), -Math.sin(a)]]
  return (
    <svg className="compass" width="64" height="64" viewBox="-32 -32 64 64" aria-hidden="true">
      {arrows.map(([label, x, y]) => (
        <g key={label}>
          <line x1="0" y1="0" x2={x * 18} y2={y * 18} />
          <circle cx={x * 18} cy={y * 18} r="2" />
          <text x={x * 26} y={y * 26} textAnchor="middle" dominantBaseline="central">{label}</text>
        </g>
      ))}
    </svg>
  )
}

export default function FieldView({ frame, crossings }) {
  const wrap = useRef(null)
  const canvas = useRef(null)
  const [available, setAvailable] = useState(600)

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => {
      if (e.contentRect.width > 0) setAvailable(e.contentRect.width)
    })
    ro.observe(wrap.current)
    return () => ro.disconnect()
  }, [])

  const width = Math.max(1, Math.min(available, MAX_HEIGHT * frame.aspect))
  const height = width / frame.aspect

  useEffect(() => {
    draw(canvas.current, frame, crossings, width, height)
  }, [frame, crossings, width, height])

  const sunlit = crossings.filter((c) => c.sunlit_fraction > 0).length

  return (
    <div className="field-view" ref={wrap}>
      <canvas ref={canvas} style={{ width, height }} role="img"
        aria-label={`Field of view with ${crossings.length} satellite tracks, ${sunlit} of them sunlit`} />
      <div className="field-legend">
        <span><i className="swatch shadow" /> In Earth's shadow</span>
        <span><i className="swatch lit" /> Sunlit ({sunlit} of {crossings.length} crossings)</span>
        <Compass angle={frame.angle_deg} />
      </div>
    </div>
  )
}
