// One printable chart page, drawn in millimetres on white paper.
import { hopText, starHop } from './chartHop'
import { overlaps, placeLabels, textWidth } from './chartLabels'
import { along, constellationAt, formatDec, formatRa, frameCorners, gridSteps, projector, skyRegion, unblended } from './chartProjection'
import { compass, horizonLine } from './chartSky'
import { FRAME_WIDTH } from './chartSpecs'
import { separationDeg } from './planner'

export const PAGE = { width: 195.9, height: 259.4 } // Letter less 10 mm margins
const TOP = 23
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
  planet: ['planet', INK, INK],
}
const LEGEND = { ellipse: 'Galaxy', open: 'Open cluster', globular: 'Globular', planetary: 'Planetary',
  cluster: 'Cluster + nebula', square: 'Nebula', dark: 'Dark nebula', planet: 'Planet' }

// How each chart differs. bright: the magnitude drawn largest.
const STYLES = {
  wide: { bright: 0, small: 0.25, large: 1.9, legend: [1, 2, 3, 4, 5], bar: 10, names: 0.04, grid: '#dfe2e7' },
  finder: { bright: 1, small: 0.3, large: 2.4, legend: [2, 4, 6, 8], bar: 1, names: 0.1, grid: '#b9bec6' },
  eyepiece: { bright: 4, small: 0.35, large: 2.6, legend: [5, 7, 9, 11], bar: 0.5, grid: '#c4c8cf' },
  camera: { bright: 4, small: 0.3, large: 2.4, legend: [5, 7, 9, 11], bar: 0.5, grid: '#c4c8cf' },
}

function Symbol({ shape, fill, stroke, x, y, a, b = a, angle = 0 }) {
  const line = { stroke, strokeWidth: 0.3, fill }
  const dash = '1 0.7'
  if (shape === 'ellipse') return <ellipse cx={x} cy={y} rx={a} ry={b} transform={`rotate(${angle} ${x} ${y})`} {...line} />
  if (shape === 'open') return <circle cx={x} cy={y} r={a} strokeDasharray={dash} {...line} />
  if (shape === 'planet') {
    return <g><circle cx={x} cy={y} r={a * 0.6} fill={fill} /><circle cx={x} cy={y} r={a} stroke={stroke} strokeWidth="0.4" fill="none" /></g>
  }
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

// Double and variable stars, as atlases mark them.
const MARK = '#7a1f5c'
function Mark({ kind, x, y, r }) {
  return kind === 'double'
    ? <path d={`M${x - r - 1.1},${y}H${x + r + 1.1}`} stroke={MARK} strokeWidth="0.4" />
    : <circle cx={x} cy={y} r={r + 0.7} fill="none" stroke={MARK} strokeWidth="0.3" />
}
const MARKS = { double: 'Double star', variable: 'Variable star' }

const HOP = '#c2410c'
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

const range = (from, to, by) => Array.from({ length: Math.max(0, Math.floor(to / by) - Math.ceil(from / by) + 1) }, (_, i) => (Math.ceil(from / by) + i) * by)

// RA and Dec lines, each labelled where it leaves the bottom or right of the frame.
function grid(spec, centre, project, box) {
  const step = gridSteps(spec.width, centre.dec)
  const reach = spec.radius * 1.15
  const polar = Math.abs(centre.dec) + reach >= 90
  const half = polar ? 180 : Math.asin(Math.sin((reach * Math.PI) / 180) / Math.cos((centre.dec * Math.PI) / 180)) * (180 / Math.PI)
  const low = Math.max(-89.5, centre.dec - reach), high = Math.min(89.5, centre.dec + reach)
  const line = (points, text) => {
    const x = crossing(points, 1, box[3], box[0] + 6, box[2] - 6)
    if (x !== null) return { points, label: { x, y: box[3] + 3.6, anchor: 'middle', text } }
    const y = crossing(points, 0, box[2], box[1] + 2, box[3] - 2)
    return { points, label: y === null ? null : { x: box[2] + 0.6, y: y + 1, anchor: 'start', text: text.replace(' ', '') } }
  }
  return [
    ...range(centre.ra - half, centre.ra + half - (polar ? step.ra : 0), step.ra).map((ra) =>
      line(range(low, high, spec.width / 48).map((dec) => project(ra, dec)), formatRa((ra + 360) % 360).replace('.0m', 'm'))),
    ...range(low, high, step.dec).map((dec) =>
      line(range(centre.ra - half, centre.ra + half, Math.max(0.005, half / 120)).map((ra) => project(ra, dec)), formatDec(dec).replace(' 00′', ''))),
  ]
}

const shortName = (t) => (t.messier ? `M${t.messier}` : t.label.split(' (')[0])

// Objects worth drawing besides the target: none on the wide chart.
function deepSky(spec, targets, centre, target) {
  if (spec.id === 'wide') return []
  const close = spec.id !== 'finder'
  return targets.filter((t) => {
    if (t.name === target.name || !SYMBOLS[t.type]) return false
    const mag = t.v_mag ?? t.b_mag
    const bright = t.messier || (mag !== null && mag <= (close ? 14 : 11)) ||
      (!t.type.startsWith('galaxy') && t.major_axis_arcmin >= (close ? 1 : 20))
    return bright && separationDeg(centre.ra, centre.dec, t.ra_deg, t.dec_deg) <= spec.radius
  })
}

function starText(spec, mag, proper, bayer, flam) {
  if (spec.id === 'wide') return proper && mag <= 2.5 ? proper : ''
  const letter = bayer ? greek(bayer) : ''
  if (proper && mag <= 3.5) return `${letter} ${proper}`.trim()
  return letter || (mag <= (spec.id === 'finder' ? 6 : 6.5) ? flam : '')
}

const wrap = (text, length) => text.split(' ').reduce((lines, word) => {
  const last = lines[lines.length - 1]
  if (last && `${last} ${word}`.length <= length) lines[lines.length - 1] = `${last} ${word}`
  else lines.push(word)
  return lines
}, [])

// The foot of the third page: the eyepiece or frame, and room to write.
function Notes({ spec, top }) {
  const e = spec.eyepiece
  const lines = []
  if (e) {
    lines.push([`${e.focal} mm eyepiece`, `${e.power.toFixed(0)}×`, `field ${e.trueField.toFixed(2)}°`,
      e.filter || 'no filter', e.difficulty].filter(Boolean).join(' · '))
    if (e.note) lines.push(...wrap(`What to look for: ${e.note}`, 115))
  }
  if (spec.frame) lines.push(`Frame ${spec.frame.width_deg.toFixed(2)}° × ${spec.frame.height_deg.toFixed(2)}° · rotation ${spec.angle}°`)
  const writing = top + lines.length * 4.6 + 3
  return (
    <g fontSize="3.2">
      {lines.map((text, i) => <text key={text} x="0" y={top + i * 4.6}>{text}</text>)}
      <rect x="0" y={writing - 3} width="3.2" height="3.2" fill="none" stroke={INK} strokeWidth="0.3" />
      <text x="5" y={writing}>Seen</text>
      <text x="22" y={writing}>Notes</text>
      <path d={`M33,${writing + 0.5}H${PAGE.width}M0,${writing + 7}H${PAGE.width}`} stroke={GREY} strokeWidth="0.2" />
    </g>
  )
}

export default function SkyChart({ spec, number, total, target, when, details, where, time, outline, stars, names, constellations, targets,
  milkyWay, doubles, variables }) {
  const style = STYLES[spec.id]
  const frame = { x: 0.3, y: TOP, width: FRAME_WIDTH, height: spec.height }
  const box = [frame.x, frame.y, frame.x + frame.width, frame.y + frame.height]
  const middle = [frame.x + frame.width / 2, frame.y + frame.height / 2]
  const centre = { ra: target.ra_deg, dec: target.dec_deg }
  const scale = frame.width / spec.width
  const view = { ...centre, scale, cx: middle[0], cy: middle[1], up: spec.up, mirror: spec.mirror }
  const { project, unproject } = projector(view)
  const near = (ra, dec) => separationDeg(centre.ra, centre.dec, ra, dec) <= spec.radius + 4
  const inBox = (p, margin = 0) => p && p[0] >= box[0] - margin && p[0] <= box[2] + margin && p[1] >= box[1] - margin && p[1] <= box[3] + margin
  const starRadius = (mag) => style.small + (style.large - style.small) *
    Math.max(0, Math.min(1, (spec.limit - mag) / Math.max(0.5, spec.limit - style.bright)))
  const sky = (ra, dec) => project(ra, dec)
  const step = 0.02
  const shifted = (ra, dec, pa) => sky(ra + (step * Math.sin((pa * Math.PI) / 180)) / Math.max(0.01, Math.cos((dec * Math.PI) / 180)),
    dec + step * Math.cos((pa * Math.PI) / 180))

  // Where an object's symbol goes and how big it is, to scale above a minimum.
  const place = (t, least) => {
    const [x, y] = sky(t.ra_deg, t.dec_deg)
    const half = (arcmin) => ((arcmin || 0) / 60) * scale / 2
    const [shape, fill, stroke] = SYMBOLS[t.type] || ['square', 'none', INK]
    const a = Math.max(least, half(t.major_axis_arcmin))
    // Position angle runs from north through east, however the chart is turned.
    const [px, py] = shifted(t.ra_deg, t.dec_deg, t.pos_angle ?? 90)
    const angle = (Math.atan2(py - y, px - x) * 180) / Math.PI
    const long = ['ellipse', 'square', 'cluster', 'dark'].includes(shape) && t.minor_axis_arcmin
    const b = long ? Math.max(Math.min(a, least), a * 0.3, half(t.minor_axis_arcmin)) : shape === 'ellipse' ? Math.max(a * 0.3, 0.7) : a
    return { x, y, a, b, shape, fill, stroke, angle }
  }

  const goal = place(target, spec.id === 'wide' ? 1 : 1.6)
  // How far the symbol reaches sideways and up, so the marker's ticks sit just outside it.
  const turned = (goal.angle * Math.PI) / 180
  const extent = (c, s) => Math.min(30, Math.hypot(goal.a * c, goal.b * s)) * (goal.shape === 'planetary' ? 1.7 : 1)
  const reachX = extent(Math.cos(turned), Math.sin(turned)), reachY = extent(Math.sin(turned), Math.cos(turned))
  const others = deepSky(spec, targets, centre, target).map((t) => ({ t, ...place(t, 1.2) })).filter((o) => inBox([o.x, o.y]))
  const dots = unblended(stars.map((s) => ({ ...s, at: sky(s.ra, s.dec), r: starRadius(s.mag) })).filter((s) => inBox(s.at, 2)))

  // The Milky Way belongs to the naked-eye and finder views.
  const band = (style.names && milkyWay ? milkyWay : []).map((rings) => {
    const { shapes, turned } = skyRegion(rings, view)
    const all = turned ? [...shapes, [[-1e4, -1e4], [1e4, -1e4], [1e4, 1e4], [-1e4, 1e4]]] : shapes
    return all.map((ring) => `${pathOf(ring)}Z`).join('')
  })

  // Double and variable stars, on the pages used at the finder and eyepiece.
  const telescope = spec.id === 'finder' || spec.id === 'eyepiece'
  const mark = (kind, ra, dec, mag, text) => {
    const at = near(ra, dec) && sky(ra, dec)
    return at && inBox(at) && mag <= spec.limit ? [{ kind, x: at[0], y: at[1], r: starRadius(mag), text }] : []
  }
  const marks = telescope ? [
    ...(doubles || []).flatMap(([ra, dec, mag, , sep]) => mark('double', ra, dec, mag, `${sep < 10 ? sep.toFixed(1) : sep.toFixed(0)}″`)),
    ...(variables || []).flatMap(([ra, dec, high, low, letters]) =>
      mark('variable', ra, dec, high, `${letters ? `${letters} ` : ''}${high.toFixed(1)}–${low.toFixed(1)}`)),
  ] : []

  const skyPath = (points) => pathOf(points.slice(1).flatMap((p, i) => along(points[i], p)).map((p) => sky(...p)))
  const linesNear = (lines) => lines.filter((line) => line.some(([ra, dec]) => near(ra, dec))).map(skyPath).join('')
  // No constellations on the telescope pages: there are no such lines in the eyepiece.
  const borders = style.names ? linesNear(constellations.borders) : ''
  const figures = style.names ? linesNear(constellations.lines) : ''

  // A constellation is named in the middle of what the chart shows of it.
  const seen = new Map()
  const samples = style.names ? 120 : 0
  for (let i = 0; i < samples; i++) {
    const x = box[0] + ((i % 10) + 0.5) * (frame.width / 10)
    const y = box[1] + (Math.floor(i / 10) + 0.5) * (frame.height / 12)
    const id = constellationAt(constellations.bounds, ...unproject(x, y))
    if (id) seen.set(id, [...(seen.get(id) || []), [x, y]])
  }
  const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length
  const regions = [...seen].filter(([, points]) => points.length >= samples * style.names).map(([id, points]) => {
    const name = (constellations.names[id] || id).toUpperCase()
    const half = textWidth(name, 5) * 0.6
    const x = Math.max(box[0] + half, Math.min(box[2] - half, mean(points.map((p) => p[0]))))
    let y = mean(points.map((p) => p[1]))
    // Not under the target: move below it, or above if that is off the chart.
    if (Math.abs(x - goal.x) < half + 14 && Math.abs(y - goal.y) < 24) y = goal.y + (goal.y + 36 < box[3] ? 30 : -30)
    return { id, name, x, y }
  })

  // The wide chart: the horizon, and the area the finder chart covers.
  const horizon = spec.id === 'wide' && where ? horizonLine(where, time) : null
  const horizonPath = horizon && pathOf(horizon.map((p) => sky(...p)))
  // The zenith is up, so the ground is whatever lies below that line.
  const edge = (horizon || []).map((p) => sky(...p)).filter((p) => p && p[0] > box[0] - 40 && p[0] < box[2] + 40 &&
    p[1] > box[1] - 200 && p[1] < box[3] + 200).sort((a, b) => a[0] - b[0])
  const ground = edge.length > 1 ? `${pathOf(edge)}L${edge[edge.length - 1][0]},1000L${edge[0][0]},1000Z` : ''
  const directions = horizon ? horizon.slice(0, 360).flatMap((p, az) => {
    const at = az % 45 === 0 && sky(...p)
    return at && inBox(at, -8) ? [{ at, text: compass(az).split('-').map((w) => w[0].toUpperCase()).join('') }] : []
  }) : []
  const ring = (d) => <circle key={d} cx={goal.x} cy={goal.y} r={(d / 2) * scale} />

  // North and east as they fall on this chart.
  const arrow = (p) => {
    const [dx, dy] = [p[0] - goal.x, p[1] - goal.y]
    const length = Math.hypot(dx, dy)
    return [dx / length, dy / length]
  }
  const rose = [box[0] + 10, box[1] + 10]
  const arrows = [['N', arrow(shifted(centre.ra, centre.dec, 0))], ['E', arrow(shifted(centre.ra, centre.dec, 90))]]
  const bar = style.bar * scale
  // The star-hop route: numbered stars, joined up to the target.
  const route = spec.hop ? starHop({ ra: centre.ra, dec: centre.dec }, dots.filter((s) => inBox(s.at, -7)), spec.finderField) : null
  const hops = route ? [...route.map((s) => s.at), [goal.x, goal.y]] : []
  const called = (star) => {
    const found = names.find(([ra, dec]) => separationDeg(ra, dec, star.ra, star.dec) < 0.02)
    if (!found) return ''
    const [, , , proper, bayer, flam, con] = found
    const letter = bayer ? greek(bayer) : flam
    return letter ? `${letter} ${con}${proper ? ` (${proper})` : ''}` : proper
  }
  const hopLines = !spec.hop ? [] : wrap(route
    ? `Star-hop, as on this chart: ${hopText(route, { ra: centre.ra, dec: centre.dec, name: shortName(target) }, hops, called)}`
    : `Star-hop: no bright star on this chart leads to ${shortName(target)} in short steps. Aim from page 1, then match the star pattern.`, 118)
  const numbers = hops.slice(0, -1).map(([x, y]) => [x - 3.6, y - 3.6])

  const compassBox = [box[0], box[1], box[0] + 20, box[1] + 20]
  const ruler = [box[0], box[3] - 9, box[0] + bar + 8, box[3]]
  const taken = [compassBox, ruler, [goal.x - reachX - 4, goal.y - reachY - 4, goal.x + reachX + 4, goal.y + reachY + 4],
    ...others.map((o) => around(o.x, o.y, Math.min(o.a, 6))),
    ...numbers.map((n) => around(...n, 2.2)),
    ...dots.filter((s) => s.r >= 0.8).map((s) => around(...s.at, s.r))]

  const starLabels = names.flatMap(([ra, dec, mag, proper, bayer, flam]) => {
    if (mag > spec.limit || !near(ra, dec)) return []
    const text = starText(spec, mag, proper, bayer, flam)
    const at = sky(ra, dec)
    return text && inBox(at) ? [{ x: at[0], y: at[1], gap: starRadius(mag) + 0.6, text, size: 2.6,
      priority: (proper && mag <= 3.5 ? 1 : bayer ? 3 : 4) + mag / 100 }] : []
  })
  const labels = placeLabels([
    { x: goal.x, y: goal.y, gap: reachX + 4.5, text: shortName(target), size: 4.2, priority: 0, bold: true },
    ...starLabels,
    ...others.map((o) => ({ x: o.x, y: o.y, gap: Math.min(o.a, 8) + 0.8, text: shortName(o.t), size: 2.6,
      priority: o.t.messier ? 2 : 2.5 + (o.t.v_mag ?? o.t.b_mag ?? 12) / 100, colour: o.stroke })),
    ...marks.map((m) => ({ x: m.x, y: m.y, gap: m.r + 1.4, text: m.text, size: 2.3, priority: 5, colour: MARK })),
  ], taken, box)

  const lines = grid(spec, centre, project, box)
  // Grid figures share two edges: keep those that fit.
  const filled = []
  const figuresAt = spec.id === 'wide' ? [] : lines.flatMap(({ label }) => {
    if (!label) return []
    const width = textWidth(label.text, 2.6)
    const left = label.anchor === 'middle' ? label.x - width / 2 : label.x
    const area = [left - 0.5, label.y - 2.4, left + width + 0.5, label.y + 0.4]
    if (filled.some((other) => overlaps(area, other))) return []
    filled.push(area)
    return [label]
  })
  const horizonSeen = horizon && horizon.some((p) => inBox(sky(...p)))
  const kinds = [...new Set([goal, ...others].map((o) => o.shape))].filter((k) => LEGEND[k])
  const key = {
    wide: `Box: the area of the finder chart${horizonSeen ? ' · thick line: horizon' : ''}`,
    finder: `Dashed rings: Telrad ${TELRAD.join('°, ')}° · solid ring: ${spec.finderField}° finder field`,
    eyepiece: spec.eyepiece ? `Ring: the field of your ${spec.eyepiece.focal} mm eyepiece` : 'Add your telescope on the Setup tab for the eyepiece ring',
    camera: 'Outline: your camera’s frame',
  }[spec.id]
  const foot = box[3] + 10
  // The symbols used, set out along as many rows as they need.
  const symbols = [...kinds, ...Object.keys(MARKS).filter((k) => marks.some((m) => m.kind === k))]
  let across = 0, down = 0
  const places = symbols.map((k) => {
    const width = 6.5 + textWidth(LEGEND[k] || MARKS[k], 2.8) + 4
    if (across + width > PAGE.width) { across = 0; down += 4.5 }
    const at = [across, 6.5 + down]
    across += width
    return at
  })
  const stroke = INK

  return (
    <svg className="chart-page" viewBox={`0 0 ${PAGE.width} ${PAGE.height}`} role="img" aria-label={`${spec.title} chart for ${target.label}`}
      fontFamily="'Open Sans', 'Helvetica Neue', Arial, sans-serif" fill={INK}>
      <clipPath id={`clip-${spec.id}`}><rect x={frame.x} y={frame.y} width={frame.width} height={frame.height} /></clipPath>

      <text x="0" y="6" fontSize="6" fontWeight="700">{target.label}</text>
      <text x={PAGE.width} y="6" fontSize="4" textAnchor="end">{spec.title} · {number} of {total}</text>
      <text x="0" y="11.5" fontSize="3.4">{when}</text>
      {number === 1 && <text x="0" y="16" fontSize="3.2">{details}</text>}
      <text x="0" y="20.3" fontSize="3" fill={GREY}>
        {Number(spec.width.toFixed(1))}° across · stars to magnitude {spec.limit} · {spec.view} · J2000
      </text>

      <g clipPath={`url(#clip-${spec.id})`}>
        <path d={ground} fill="#efeae0" />
        <g fill="#5b82bd" fillOpacity="0.085" fillRule="evenodd">
          {band.map((d, i) => <path key={i} d={d} />)}
        </g>
        {regions.map((r) => (
          <text key={r.id} x={r.x} y={r.y} fontSize="5" fontWeight="700" letterSpacing="0.6" textAnchor="middle" fill="#c9d1dc">{r.name}</text>
        ))}
        <path d={borders} fill="none" stroke="#7d8fa8" strokeWidth="0.4" strokeDasharray="0.5 1" strokeLinecap="round" />
        <g fill="none" stroke={style.grid} strokeWidth="0.18">
          {lines.map((l, i) => <path key={i} d={pathOf(l.points)} />)}
        </g>
        <path d={figures} fill="none" stroke="#8ba0bd" strokeWidth={spec.id === 'wide' ? 0.5 : 0.6} />
        {[goal, ...others].map((o, i) => <Symbol key={i} {...o} />)}
        <g stroke="#fff" strokeWidth="0.25">
          {dots.map((s, i) => <circle key={i} cx={s.at[0]} cy={s.at[1]} r={s.r + 0.12} />)}
        </g>
        {marks.map((m, i) => <Mark key={i} {...m} />)}
        {spec.id === 'finder' && (
          <g fill="none" stroke="#555" strokeWidth="0.25">
            <g strokeDasharray="1.6 1.2">{TELRAD.map(ring)}</g>
            <g strokeWidth="0.5">{ring(spec.finderField)}</g>
          </g>
        )}
        {spec.eyepiece && <g fill="none" stroke="#555" strokeWidth="0.5">{ring(spec.eyepiece.trueField)}</g>}
        {outline && <path d={`${skyPath([...outline, outline[0]])}Z`} fill="none" stroke={INK} strokeWidth="0.5" />}
        {spec.frame && (
          <path d={skyPath([0, 1, 2, 3, 0].map((i) => frameCorners(centre.ra, centre.dec, spec.frame.width_deg, spec.frame.height_deg, spec.angle)[i]))}
            fill="none" stroke={INK} strokeWidth="0.5" />
        )}
        {horizon && <path d={horizonPath} fill="none" stroke="#6b5b45" strokeWidth="1.2" />}
        {directions.map((d) => (
          <text key={d.text} x={d.at[0]} y={d.at[1] - 2} fontSize="4" fontWeight="700" textAnchor="middle" fill="#6b5b45"
            stroke="#fff" strokeWidth="1" paintOrder="stroke">{d.text}</text>
        ))}
        <path stroke={stroke} strokeWidth="0.8" d={[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) =>
          `M${goal.x + dx * (reachX + 1)},${goal.y + dy * (reachY + 1)}l${dx * 3},${dy * 3}`).join('')} />
        {hops.slice(1).map((to, i) => {
          // Each leg stops short of the circles round its ends, with an arrow.
          const [x1, y1] = hops[i]
          const length = Math.hypot(to[0] - x1, to[1] - y1)
          if (length < 8) return null
          const [ux, uy] = [(to[0] - x1) / length, (to[1] - y1) / length]
          const gap = i === hops.length - 2 ? Math.max(reachX, reachY) + 4 : 3
          const [ax, ay] = [x1 + ux * 3, y1 + uy * 3], [bx, by] = [to[0] - ux * gap, to[1] - uy * gap]
          if ((bx - ax) * ux + (by - ay) * uy < 1) return null
          return (
            <g key={i} stroke={HOP} strokeWidth="0.6" fill="none">
              <path d={`M${ax},${ay}L${bx},${by}`} strokeDasharray="2 1.2" />
              <path d={`M${bx - ux * 2.2 - uy * 1.3},${by - uy * 2.2 + ux * 1.3}L${bx},${by}L${bx - ux * 2.2 + uy * 1.3},${by - uy * 2.2 - ux * 1.3}`} />
            </g>
          )
        })}
        {numbers.map(([x, y], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r="2.2" fill="#fff" stroke={HOP} strokeWidth="0.4" />
            <text x={x} y={y + 1} fontSize="2.9" fontWeight="700" textAnchor="middle" fill={HOP}>{i + 1}</text>
          </g>
        ))}
        {labels.map((l, i) => (
          <text key={i} x={l.tx} y={l.ty} fontSize={l.size} textAnchor={l.anchor} fontWeight={l.bold ? 700 : 400}
            fill={l.colour || INK} stroke="#fff" strokeWidth="0.7" paintOrder="stroke">{l.text}</text>
        ))}

        <rect x={compassBox[0]} y={compassBox[1]} width="20" height="20" fill="#fff" stroke={GREY} strokeWidth="0.2" />
        {arrows.map(([name, [dx, dy]]) => (
          <g key={name}>
            <path d={`M${rose[0]},${rose[1]}l${dx * 6},${dy * 6}m${-dx * 2 - dy * 1.1},${-dy * 2 + dx * 1.1}L${rose[0] + dx * 6},${rose[1] + dy * 6}l${-dx * 2 + dy * 1.1},${-dy * 2 - dx * 1.1}`}
              fill="none" stroke={INK} strokeWidth="0.4" />
            <text x={rose[0] + dx * 8.2} y={rose[1] + dy * 8.2 + 1} fontSize="3" textAnchor="middle">{name}</text>
          </g>
        ))}
        <rect x={ruler[0]} y={ruler[1]} width={ruler[2] - ruler[0]} height="9" fill="#fff" stroke={GREY} strokeWidth="0.2" />
        <path d={`M${box[0] + 4},${box[3] - 3}h${bar}m0,-1.2v2.4M${box[0] + 4},${box[3] - 4.2}v2.4`} stroke={INK} strokeWidth="0.4" />
        <text x={box[0] + 4 + bar / 2} y={box[3] - 4.4} fontSize="3" textAnchor="middle">{style.bar < 1 ? `${style.bar * 60}′` : `${style.bar}°`}</text>
      </g>
      <rect x={frame.x} y={frame.y} width={frame.width} height={frame.height} fill="none" stroke={INK} strokeWidth="0.4" />
      {figuresAt.map((l) => <text key={`${l.x},${l.y}`} x={l.x} y={l.y} fontSize={l.anchor === 'start' ? 2.35 : 2.6} textAnchor={l.anchor} fill={GREY}>{l.text}</text>)}

      <g fontSize="2.8" transform={`translate(0 ${foot})`}>
        <text x="0" y="1">Magnitude</text>
        {style.legend.filter((m) => m <= spec.limit).map((m, i) => (
          <g key={m}><circle cx={18 + i * 10} cy="0" r={starRadius(m) + 0.12} /><text x={21 + i * 10} y="1">{m}</text></g>
        ))}
        <text x="70" y="1">{key}</text>
        {symbols.map((k, i) => {
          const [, fill, outlined] = Object.values(SYMBOLS).find(([shape]) => shape === k) || []
          return (
            <g key={k} transform={`translate(${places[i].join(' ')})`}>
              {MARKS[k] ? <><circle cx="2.5" cy="0" r="0.9" /><Mark kind={k} x={2.5} y={0} r={0.9} /></>
                : <Symbol shape={k} fill={fill} stroke={outlined} x={2.5} y={0} a={k === 'ellipse' ? 2.4 : 1.6} b={k === 'ellipse' ? 1 : 1.6} />}
              <text x="6.5" y="1">{LEGEND[k] || MARKS[k]}</text>
            </g>
          )
        })}
      </g>
      {hopLines.map((line, i) => <text key={line} x="0" y={foot + 13 + down + i * 4.4} fontSize="3.1">{line}</text>)}
      {(spec.id === 'eyepiece' || spec.id === 'camera') && <Notes spec={spec} top={foot + 16 + down} />}
      <text x="0" y={marks.length ? 256 : 258} fontSize="2.3" fill={GREY}>Stars: AT-HYG v3.2 (CC BY-SA 4.0) · Deep sky: OpenNGC by Mattia Verga (CC BY-SA 4.0) · Constellations and Milky Way: d3-celestial by Olaf Frohn (BSD-3)</text>
      {marks.length > 0 && <text x="0" y="259" fontSize="2.3" fill={GREY}>Doubles: Washington Double Star Catalog (US Naval Observatory) · Variables: GCVS, Samus et al. 2017</text>}
    </svg>
  )
}
