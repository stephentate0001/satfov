import { useState } from 'react'

const CUTOUT = 'https://alasky.cds.unistra.fr/hips-image-services/hips2fits'
const PIXELS = 480

// A sky-survey picture of the object: either as your frame would hold it
// (north up), or zoomed to the object itself.
export function SkyImage({ r, frame, closeUp }) {
  const aspect = closeUp ? 1.5 : frame.width_deg / frame.height_deg
  const wide = closeUp ? Math.max(0.15, ((r.size || 10) * 1.5) / 60) : frame.width_deg
  // hips2fits takes the field along the longer side of the picture.
  const [width, height] = aspect >= 1 ? [PIXELS, Math.round(PIXELS / aspect)] : [Math.round(PIXELS * aspect), PIXELS]
  const query = new URLSearchParams({ hips: 'CDS/P/DSS2/color', ra: r.ra.toFixed(4), dec: r.dec.toFixed(4),
    fov: wide.toFixed(3), width, height, projection: 'TAN', format: 'jpg' })
  const src = `${CUTOUT}?${query}`
  const [failed, setFailed] = useState('')
  return (
    <div className="sky-image">
      {failed === src ? <span className="muted">Picture unavailable</span>
        : <img key={src} src={src} width={width} height={height} loading="lazy" onError={() => setFailed(src)}
            alt={closeUp ? `${r.label}, close-up` : `${r.label} as framed by your camera`} />}
    </div>
  )
}

// Altitude of the target and the Moon from dusk to dawn.
export function AltitudeChart({ curve, minAlt }) {
  if (curve.length < 2) return null
  const x = (i) => (i / (curve.length - 1)) * 300
  const y = (alt) => 60 - (Math.max(0, alt) / 90) * 60
  const line = (key) => curve.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join('')
  return (
    <svg className="alt-chart" viewBox="0 0 300 60" preserveAspectRatio="none" role="img"
      aria-label="Altitude of the target and the Moon overnight">
      <rect className="low" x="0" width="300" y={y(minAlt)} height={60 - y(minAlt)} />
      <path className="moon" d={line('moon')} />
      <path className="object" d={line('alt')} />
    </svg>
  )
}

// litRight: a waxing Moon seen from the north, or a waning one from the south.
export function MoonPhase({ percent, litRight }) {
  // The terminator is half an ellipse whose width follows the lit fraction.
  const k = percent / 100
  const rx = Math.abs(1 - 2 * k) * 14
  return (
    <svg width="32" height="32" viewBox="-16 -16 32 32" role="img" transform={litRight ? undefined : 'scale(-1 1)'} aria-label={`Moon ${percent}% lit`}>
      <circle r="14" fill="#3a3f4b" />
      <path d={`M0,-14 A14,14 0 0 1 0,14 A${rx},14 0 0 ${k > 0.5 ? 1 : 0} 0,-14Z`} fill="#f2ecd8" />
    </svg>
  )
}
