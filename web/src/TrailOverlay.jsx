// Satellite tracks over the framed sky picture. Track points are in half-frame
// units with x towards east and y towards north; the picture is north up with
// east on the left, so both are flipped.
export default function TrailOverlay({ crossings, isLit }) {
  const path = (lit) => crossings.filter((c) => isLit(c) === lit)
    .map((c) => c.track.map(([x, y], i) => `${i ? 'L' : 'M'}${(-x).toFixed(3)},${(-y).toFixed(3)}`).join(''))
    .join('')
  return (
    <svg className="trail-overlay" viewBox="-1 -1 2 2" preserveAspectRatio="none" role="img"
      aria-label="Satellite tracks across the frame">
      {/* Fainter when there are many, so the picture stays visible. */}
      <path className="shadow" d={path(false)} style={{ strokeOpacity: Math.max(0.04, Math.min(0.25, 1.5 / Math.sqrt(crossings.length || 1))) }} />
      <path className="lit" d={path(true)} />
    </svg>
  )
}
