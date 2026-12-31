// One printable chart page, drawn in millimetres on white paper.
import { FINDER_CHART } from './chartData'
import { placeLabels, textWidth } from './chartLabels'
import { along, constellationAt, formatDec, formatRa, gridSteps, projector, unblended } from './chartProjection'
import { separationDeg } from './planner'

export const PAGE = { width: 195.9, height: 259.4 } // Letter less 10 mm margins
const FRAME = { x: 0.3, y: 21, width: 186, height: 213 }
const BOX = [FRAME.x, FRAME.y, FRAME.x + FRAME.width, FRAME.y + FRAME.height]
const CENTRE = [FRAME.x + FRAME.width / 2, FRAME.y + FRAME.height / 2]
const TELRAD = [0.5, 2, 4]
const INK = '#111', GREY = '#666'

const GREEK = { Alp: 'α', Bet: 'β', Gam: 'γ', Del: 'δ', Eps: 'ε', Zet: 'ζ', Eta: 'η', The: 'θ', Iot: 'ι', Kap: 'κ',
  Lam: 'λ', Mu: 'μ', Nu: 'ν', Xi: 'ξ', Omi: 'ο', Pi: 'π', Rho: 'ρ', Sig: 'σ', Tau: 'τ', Ups: 'υ', Phi: 'φ',
  Chi: 'χ', Psi: 'ψ', Ome: 'ω' }
const greek = (bayer) => {
  const [letter, number] = bayer.split('-')
  return (GREEK[letter] || letter) + (number ? '¹²³⁴⁵⁶⁷⁸⁹'[number - 1] || number : '')
}

// Deep-sky symbols: [shape, fill, outline].
const NEBULA = ['square', '#d6efc4', '#2f6b17']
const GALAXY = ['ellipse', '#c4def5', '#1b5e96']
const SYMBOLS = {
  galaxy: GALAXY, 'galaxy pair': GALAXY, 'galaxy triplet': GALAXY, 'galaxy group': GALAXY,
  'open cluster': ['open', '#fdf0a6', '#7a6000'], 'stellar association': ['open', '#fdf0a6', '#7a6000'],
  'globular cluster': ['globular', '#ffcb80', '#8a4b00'], 'planetary nebula': ['planetary', '#d6efc4', '#2f6b17'],
  'cluster + nebula': ['cluster', '#d6efc4', '#2f6b17'], 'HII region': NEBULA, 'emission nebula': NEBULA,
  'reflection nebula': NEBULA, 'supernova remnant': NEBULA, nebula: NEBULA, 'dark nebula': ['dark', 'none', '#444'],
}
const LEGEND = { ellipse: 'Galaxy', open: 'Open cluster', globular: 'Globular', planetary: 'Planetary',
  cluster: 'Cluster + nebula', square: 'Nebula', dark: 'Dark nebula' }

const starRadius = (mag, limit) => 0.3 + 2.1 * Math.max(0, Math.min(1, (limit - mag) / (limit - 1)))

function Symbol({ shape, fill, stroke, x, y, a, b = a, angle = 0 }) {
  const line = { stroke, strokeWidth: 0.3, fill }
  const dash = '1 0.7'
  if (shape === 'ellipse') return <ellipse cx={x} cy={y} rx={a} ry={b} transform={`rotate(${angle} ${x} ${y})`} {...line} />
  if (shape === 'open') return <circle cx={x} cy={y} r={a} strokeDasharray={dash} {...line} />
  if (shape === 'globular') {
    return <g><circle cx={x} cy={y} r={a} {...line} /><path d={`M${x - a},${y}H${x + a}M${x},${y - a}V${y + a}`} {...line} /></g>
  }
  if (shape === 'planetary') {
    const t = a * 1.7
    return (
      <g>
        <path d={`M${x - t},${y}H${x + t}M${x},${y - t}V${y + t}`} {...line} />
        <circle cx={x} cy={y} r={a} {...line} />
      </g>
    )
  }
  const square = <rect x={x - a} y={y - b} width={2 * a} height={2 * b} rx={Math.min(a, b) / 3} transform={`rotate(${angle} ${x} ${y})`}
    {...line} strokeDasharray={shape === 'dark' ? dash : undefined} />
  return shape === 'cluster'
    ? <g>{square}<circle cx={x} cy={y} r={b * 0.75} stroke={stroke} strokeWidth="0.3" strokeDasharray={dash} fill="none" /></g>
    : square
}

const inBox = ([x, y], margin = 0) => x >= BOX[0] - margin && x <= BOX[2] + margin && y >= BOX[1] - margin && y <= BOX[3] + margin
const around = (x, y, r) => [x - r, y - r, x + r, y + r]
// A line broken where it leaves the projection.
const pathOf = (points) => points.map((p, i) => (p ? `${i && points[i - 1] ? 'L' : 'M'}${p[0].toFixed(2)},${p[1].toFixed(2)}` : '')).join('')

// Where a line crosses one edge of the frame, between low and high along it.
function crossing(points, axis, value, low, high) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i]
    if (a && b && (a[axis] - value) * (b[axis] - value) <= 0 && a[axis] !== b[axis]) {
      const at = a[1 - axis] + ((b[1 - axis] - a[1 - axis]) * (value - a[axis])) / (b[axis] - a[axis])
      if (at >= low && at <= high) return at
    }
  }
  return null
}

function grid(centre, project) {
  const step = gridSteps(FINDER_CHART.width, centre.dec)
  const reach = FINDER_CHART.radius + 2
  const polar = Math.abs(centre.dec) + reach >= 90
  const half = polar ? 180 : Math.asin(Math.sin((reach * Math.PI) / 180) / Math.cos((centre.dec * Math.PI) / 180)) * (180 / Math.PI)
  const range = (from, to, by) => Array.from({ length: Math.floor(to / by) - Math.ceil(from / by) + 1 }, (_, i) => (Math.ceil(from / by) + i) * by)
  const low = Math.max(-89.5, centre.dec - reach), high = Math.min(89.5, centre.dec + reach)
  const lines = []
  const ras = range(centre.ra - half, centre.ra + half - (polar ? step.ra : 0), step.ra)
  for (const ra of ras) {
    const points = range(low, high, 0.25).map((dec) => project(ra, dec))
    const x = crossing(points, 1, BOX[3], BOX[0] + 6, BOX[2] - 6)
    lines.push({ points, label: x === null ? null
      : { x, y: BOX[3] + 3.6, anchor: 'middle', text: formatRa((ra + 360) % 360).replace('.0m', 'm') } })
  }
  for (const dec of range(low, high, step.dec)) {
    const points = range(centre.ra - half, centre.ra + half, Math.max(0.1, half / 120)).map((ra) => project(ra, dec))
    const y = crossing(points, 0, BOX[2], BOX[1] + 2, BOX[3] - 2)
    lines.push({ points, label: y === null ? null
      : { x: BOX[2] + 0.8, y: y + 1, anchor: 'start', text: formatDec(dec).replace(' 00′', '') } })
  }
  return lines
}

const shortName = (t) => (t.messier ? `M${t.messier}` : t.label.split(' (')[0])

// Objects worth drawing on a finder chart, besides the target.
function deepSky(targets, centre, target) {
  return targets.filter((t) => {
    if (t.name === target.name || !SYMBOLS[t.type]) return false
    const mag = t.v_mag ?? t.b_mag
    const bright = t.messier || (mag !== null && mag <= 11) || (!t.type.startsWith('galaxy') && t.major_axis_arcmin >= 20)
    return bright && separationDeg(centre.ra, centre.dec, t.ra_deg, t.dec_deg) <= FINDER_CHART.radius
  })
}

export default function SkyChart({ target, targets, stars, names, constellations }) {
  const { width, limit, finderField, radius } = FINDER_CHART
  const centre = { ra: target.ra_deg, dec: target.dec_deg }
  const scale = FRAME.width / width
  const { project, unproject } = projector({ ...centre, scale, cx: CENTRE[0], cy: CENTRE[1] })
  const near = (ra, dec) => separationDeg(centre.ra, centre.dec, ra, dec) <= radius + 4

  // Where an object's symbol goes and how big it is, to scale above a minimum.
  const place = (t, least) => {
    const [x, y] = project(t.ra_deg, t.dec_deg)
    const half = (arcmin) => ((arcmin || 0) / 60) * scale / 2
    const [shape, fill, stroke] = SYMBOLS[t.type] || ['square', 'none', INK]
    const a = Math.max(least, half(t.major_axis_arcmin))
    // Position angle runs from north through east, anticlockwise on the page.
    const [nx, ny] = project(t.ra_deg, t.dec_deg + 0.02)
    const angle = (Math.atan2(ny - y, nx - x) * 180) / Math.PI - (t.pos_angle ?? 90)
    const long = ['ellipse', 'square', 'cluster', 'dark'].includes(shape) && t.minor_axis_arcmin
    const b = long ? Math.max(Math.min(a, least), a * 0.3, half(t.minor_axis_arcmin)) : shape === 'ellipse' ? Math.max(a * 0.3, 0.7) : a
    return { x, y, a, b, shape, fill, stroke, angle }
  }

  const goal = place(target, 1.6)
  // How far the symbol reaches sideways and up, so the marker's ticks sit just outside it.
  const turned = (goal.angle * Math.PI) / 180
  const extent = (c, s) => Math.min(30, Math.hypot(goal.a * c, goal.b * s)) * (goal.shape === 'planetary' ? 1.7 : 1)
  const reachX = extent(Math.cos(turned), Math.sin(turned)), reachY = extent(Math.sin(turned), Math.cos(turned))
  const others = deepSky(targets, centre, target).map((t) => ({ t, ...place(t, 1.2) })).filter((o) => inBox([o.x, o.y]))
  const dots = unblended(stars.map((s) => ({ ...s, at: project(s.ra, s.dec), r: starRadius(s.mag, limit) })).filter((s) => inBox(s.at, 2)))

  const borders = constellations.borders.filter((line) => line.some(([ra, dec]) => near(ra, dec)))
    .map((line) => pathOf(line.slice(1).flatMap((p, i) => along(line[i], p)).map(([ra, dec]) => project(ra, dec)))).join('')
  const figures = constellations.lines.filter((line) => line.some(([ra, dec]) => near(ra, dec)))
    .map((line) => pathOf(line.slice(1).flatMap((p, i) => along(line[i], p)).map(([ra, dec]) => project(ra, dec)))).join('')

  // A constellation is named in the middle of what the chart shows of it.
  const seen = new Map()
  const samples = 120
  for (let i = 0; i < samples; i++) {
    const x = BOX[0] + ((i % 10) + 0.5) * (FRAME.width / 10)
    const y = BOX[1] + (Math.floor(i / 10) + 0.5) * (FRAME.height / 12)
    const id = constellationAt(constellations.bounds, ...unproject(x, y))
    if (id) seen.set(id, [...(seen.get(id) || []), [x, y]])
  }
  const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length
  const regions = [...seen].filter(([, points]) => points.length >= samples * 0.1).map(([id, points]) => {
    const name = (constellations.names[id] || id).toUpperCase()
    const half = textWidth(name, 5) * 0.6
    const x = Math.max(BOX[0] + half, Math.min(BOX[2] - half, mean(points.map((p) => p[0]))))
    let y = mean(points.map((p) => p[1]))
    // Not under the target: move below it, or above if that is off the chart.
    if (Math.abs(x - goal.x) < half + 14 && Math.abs(y - goal.y) < 24) y = goal.y + (goal.y + 36 < BOX[3] ? 30 : -30)
    return { id, name, x, y }
  })

  const compass = [BOX[0], BOX[1], BOX[0] + 17, BOX[1] + 17]
  const ruler = [BOX[0], BOX[3] - 9, BOX[0] + scale + 8, BOX[3]]
  const taken = [compass, ruler, [goal.x - reachX - 4, goal.y - reachY - 4, goal.x + reachX + 4, goal.y + reachY + 4],
    ...others.map((o) => around(o.x, o.y, Math.min(o.a, 6))),
    ...dots.filter((s) => s.r >= 0.8).map((s) => around(...s.at, s.r))]

  const starLabels = names.flatMap(([ra, dec, mag, proper, bayer, flam]) => {
    if (!near(ra, dec)) return []
    const letter = bayer ? greek(bayer) : ''
    const text = proper && mag <= 3.5 ? `${letter} ${proper}`.trim() : letter || (mag <= 6 ? flam : '')
    const at = project(ra, dec)
    return text && inBox(at) ? [{ x: at[0], y: at[1], gap: starRadius(mag, limit) + 0.6, text, size: 2.6,
      priority: (proper && mag <= 3.5 ? 1 : bayer ? 3 : 4) + mag / 100 }] : []
  })
  const labels = placeLabels([
    { x: goal.x, y: goal.y, gap: reachX + 4.5, text: shortName(target), size: 4.2, priority: 0, bold: true },
    ...starLabels,
    ...others.map((o) => ({ x: o.x, y: o.y, gap: Math.min(o.a, 8) + 0.8, text: shortName(o.t), size: 2.6,
      priority: o.t.messier ? 2 : 2.5 + (o.t.v_mag ?? o.t.b_mag ?? 12) / 100, colour: o.stroke })),
  ], taken, BOX)

  const lines = grid(centre, project)
  const kinds = [...new Set([goal, ...others].map((o) => o.shape))].filter((k) => LEGEND[k])
  const mag = target.v_mag ?? target.b_mag
  const size = target.major_axis_arcmin
  const arcmin = (v) => Number(v.toFixed(1))
  const details = [target.type, constellations.names[target.constellation] || (target.constellation?.startsWith('Se') ? 'Serpens' : ''),
    `RA ${formatRa(centre.ra)}`, `Dec ${formatDec(centre.dec)}`, mag != null && `mag ${mag.toFixed(1)}`,
    size && `${arcmin(size)}′${target.minor_axis_arcmin ? ` × ${arcmin(target.minor_axis_arcmin)}′` : ''}`].filter(Boolean).join(' · ')

  return (
    <svg className="chart-page" viewBox={`0 0 ${PAGE.width} ${PAGE.height}`} role="img" aria-label={`Finder chart for ${target.label}`}
      fontFamily="'Open Sans', 'Helvetica Neue', Arial, sans-serif" fill={INK}>
      <clipPath id="chart-frame"><rect x={FRAME.x} y={FRAME.y} width={FRAME.width} height={FRAME.height} /></clipPath>

      <text x="0" y="6" fontSize="6" fontWeight="700">{target.label}</text>
      <text x="0" y="12" fontSize="3.2">{details}</text>
      <text x="0" y="17.5" fontSize="3.2" fill={GREY}>Finder chart · {width}° across · stars to magnitude {limit} · north up, east left · J2000</text>

      <g clipPath="url(#chart-frame)">
        {regions.map((r) => (
          <text key={r.id} x={r.x} y={r.y} fontSize="5" fontWeight="700" letterSpacing="0.6" textAnchor="middle" fill="#c9d1dc">{r.name}</text>
        ))}
        <path d={borders} fill="none" stroke="#7d8fa8" strokeWidth="0.4" strokeDasharray="0.5 1" strokeLinecap="round" />
        <g fill="none" stroke="#b9bec6" strokeWidth="0.18">
          {lines.map((l, i) => <path key={i} d={pathOf(l.points)} />)}
        </g>
        <path d={figures} fill="none" stroke="#8ba0bd" strokeWidth="0.6" />
        {[goal, ...others].map((o, i) => <Symbol key={i} {...o} />)}
        <g stroke="#fff" strokeWidth="0.25">
          {dots.map((s, i) => <circle key={i} cx={s.at[0]} cy={s.at[1]} r={s.r + 0.12} />)}
        </g>
        <g fill="none" stroke="#555" strokeWidth="0.25">
          {TELRAD.map((d) => <circle key={d} cx={goal.x} cy={goal.y} r={(d / 2) * scale} strokeDasharray="1.6 1.2" />)}
          <circle cx={goal.x} cy={goal.y} r={(finderField / 2) * scale} strokeWidth="0.5" />
        </g>
        <path stroke={INK} strokeWidth="0.8" d={[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) =>
          `M${goal.x + dx * (reachX + 1)},${goal.y + dy * (reachY + 1)}l${dx * 3},${dy * 3}`).join('')} />
        {labels.map((l, i) => (
          <text key={i} x={l.tx} y={l.ty} fontSize={l.size} textAnchor={l.anchor} fontWeight={l.bold ? 700 : 400}
            fill={l.colour || INK} stroke="#fff" strokeWidth="0.7" paintOrder="stroke">{l.text}</text>
        ))}

        <rect x={compass[0]} y={compass[1]} width="17" height="17" fill="#fff" stroke={GREY} strokeWidth="0.2" />
        <path d={`M${BOX[0] + 13},${BOX[1] + 13}v-8m-1.2,2l1.2,-2l1.2,2M${BOX[0] + 13},${BOX[1] + 13}h-8m2,-1.2l-2,1.2l2,1.2`}
          fill="none" stroke={INK} strokeWidth="0.4" />
        <text x={BOX[0] + 13} y={BOX[1] + 4} fontSize="3" textAnchor="middle">N</text>
        <text x={BOX[0] + 3} y={BOX[1] + 14} fontSize="3" textAnchor="middle">E</text>
        <rect x={ruler[0]} y={ruler[1]} width={ruler[2] - ruler[0]} height="9" fill="#fff" stroke={GREY} strokeWidth="0.2" />
        <path d={`M${BOX[0] + 4},${BOX[3] - 3}h${scale}m0,-1.2v2.4M${BOX[0] + 4},${BOX[3] - 4.2}v2.4`} stroke={INK} strokeWidth="0.4" />
        <text x={BOX[0] + 4 + scale / 2} y={BOX[3] - 4.4} fontSize="3" textAnchor="middle">1°</text>
      </g>
      <rect x={FRAME.x} y={FRAME.y} width={FRAME.width} height={FRAME.height} fill="none" stroke={INK} strokeWidth="0.4" />
      {lines.map((l, i) => l.label && (
        <text key={i} x={l.label.x} y={l.label.y} fontSize="2.6" textAnchor={l.label.anchor} fill={GREY}>{l.label.text}</text>
      ))}

      <g fontSize="2.8" transform="translate(0 244)">
        <text x="0" y="1">Magnitude</text>
        {[2, 4, 6, 8].map((m, i) => (
          <g key={m}><circle cx={18 + i * 10} cy="0" r={starRadius(m, limit) + 0.12} /><text x={21 + i * 10} y="1">{m}</text></g>
        ))}
        <text x="62" y="1">Dashed rings: Telrad {TELRAD.join('°, ')}° · solid ring: {finderField}° finder field</text>
        {kinds.map((k, i) => {
          const [, fill, stroke] = Object.values(SYMBOLS).find(([shape]) => shape === k)
          return (
            <g key={k} transform={`translate(${i * 30} 6.5)`}>
              <Symbol shape={k} fill={fill} stroke={stroke} x={2.5} y={0} a={k === 'ellipse' ? 2.4 : 1.6} b={k === 'ellipse' ? 1 : 1.6} />
              <text x="6.5" y="1">{LEGEND[k]}</text>
            </g>
          )
        })}
      </g>
      <text x="0" y="258" fontSize="2.3" fill={GREY}>Stars: AT-HYG v3.2 (CC BY-SA 4.0) · Deep sky: OpenNGC by Mattia Verga (CC BY-SA 4.0) · Constellations: d3-celestial by Olaf Frohn (BSD-3)</text>
    </svg>
  )
}
