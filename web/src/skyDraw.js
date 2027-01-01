// Draws the Sky Explorer on a canvas, in CSS pixels. A night or day sky
// whatever the theme of the page.
import { overlaps, placeLabels } from './chartLabels.js'
import { along, inside } from './chartProjection.js'
import { NIGHT_COLOURS } from './chartSymbols.js'
import { namesObject, objectRule, starDot, starName } from './skyDetail.js'
import { BEHIND, j2000, localVector, starMatrix, toLocal, toScreen } from './skyView.js'

const RAD = Math.PI / 180
export const NIGHT = '#070a16'
const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif"
// Stars come in a few strengths and colours.
const STRENGTHS = [0.3, 0.55, 0.8, 1]
// [up to this B−V index, red, green, blue]
const TINTS = [[-0.1, '170, 192, 255'], [0.15, '205, 218, 255'], [0.4, '236, 240, 255'], [0.6, '250, 246, 236'],
  [0.9, '255, 235, 190'], [1.6, '255, 208, 148'], [Infinity, '255, 176, 120']]
const PLAIN = 2
const STAR_STYLES = TINTS.map(([, colour]) => STRENGTHS.map((strength) => `rgba(${colour}, ${strength})`))
const PLANET_COLOURS = { Mercury: '#c9bfb2', Venus: '#fff4d0', Mars: '#ff9466', Jupiter: '#f0d2a6', Saturn: '#e8d083', Uranus: '#8fe3e0', Neptune: '#86a8ff' }

// Which tint each colour byte of a star file has. meta: the star files' meta.json.
export const tintTable = (meta) => Uint8Array.from({ length: 256 }, (_, byte) =>
  (byte === 255 ? PLAIN : TINTS.findIndex(([ci]) => meta.colourZero + byte * meta.colourStep <= ci)))

// Constellation figures as J2000 vectors, cut into short steps so that they curve.
export const lineVectors = (lines) => lines.map((line) => Float32Array.from(
  line.slice(1).flatMap((to, i) => along(line[i], to).slice(i ? 1 : 0)).flatMap(([ra, dec]) => j2000(ra, dec))))

// Where to write each constellation's name: the middle of its outline.
export const namePoints = (bounds, names) => Object.entries(bounds).flatMap(([id, rings]) => rings.map((ring) => {
  const sum = ring.map(([ra, dec]) => j2000(ra, dec)).reduce((a, v) => a.map((x, i) => x + v[i]), [0, 0, 0])
  const length = Math.hypot(...sum) || 1
  return { id, name: (names[id] || id).toUpperCase(), at: sum.map((x) => x / length) }
}))

// The Milky Way's outlines, five levels of them, as J2000 vectors.
export const milkyVectors = (levels) => levels.map((rings) => rings.map((ring) => Float32Array.from(ring.flatMap(([ra, dec]) => j2000(ra, dec)))))

// The poles of the Galaxy, well clear of the Milky Way.
const GALACTIC_POLES = [j2000(192.859, 27.128), j2000(12.859, -27.128)]
// Points further than this from the middle of the view are drawn in to a circle.
const FAR = 152 * RAD

// A J2000 direction on the screen: [x, y, far]. Never fails.
function wrapped(m, cam, x, y, z) {
  const r = m[0] * x + m[1] * y + m[2] * z, u = m[3] * x + m[4] * y + m[5] * z, f = m[6] * x + m[7] * y + m[8] * z
  if (f < Math.cos(FAR)) {
    const length = Math.hypot(r, u) || 1, out = 2 * Math.tan(FAR / 2) * cam.scale
    return [cam.cx + (r / length) * out, cam.cy - (u / length) * out, true]
  }
  const k = (2 / (1 + f)) * cam.scale
  return [cam.cx + k * r, cam.cy - k * u, false]
}

function milkyWay(ctx, m, cam, levels, strength) {
  const from = (p) => Math.hypot(p[0] - cam.cx, p[1] - cam.cy)
  const [pole] = GALACTIC_POLES.map((v) => wrapped(m, cam, ...v)).sort((a, b) => from(a) - from(b))
  ctx.fillStyle = `rgba(148, 170, 232, ${0.04 * strength})`
  for (const rings of levels) {
    let holding = 0
    ctx.beginPath()
    for (const ring of rings) {
      const points = []
      for (let i = 0; i < ring.length; i += 3) points.push(wrapped(m, cam, ring[i], ring[i + 1], ring[i + 2]))
      const shape = []
      points.forEach((p, i) => {
        const q = points[(i + 1) % points.length]
        shape.push(p)
        if (!p[2] || !q[2]) return
        // Both far: go round the circle rather than across it.
        const start = Math.atan2(p[1] - cam.cy, p[0] - cam.cx)
        let turn = Math.atan2(q[1] - cam.cy, q[0] - cam.cx) - start
        turn = Math.atan2(Math.sin(turn), Math.cos(turn))
        for (let k = 1; k * 0.1 < Math.abs(turn); k++) {
          const angle = start + Math.sign(turn) * 0.1 * k
          shape.push([cam.cx + from(p) * Math.cos(angle), cam.cy + from(p) * Math.sin(angle)])
        }
      })
      if (inside(pole, shape)) holding++
      shape.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      ctx.closePath()
    }
    // An outline round the far side of the sky shows inside out.
    if (holding % 2) ctx.rect(-1e4, -1e4, 2e4, 2e4)
    ctx.fill('evenodd')
  }
}

function figures(ctx, m, cam, lines) {
  ctx.beginPath()
  for (const line of lines) {
    let drawing = false
    for (let i = 0; i < line.length; i += 3) {
      const x = line[i], y = line[i + 1], z = line[i + 2]
      const f = m[6] * x + m[7] * y + m[8] * z
      if (f < BEHIND) { drawing = false; continue }
      const k = (2 / (1 + f)) * cam.scale
      const px = cam.cx + k * (m[0] * x + m[1] * y + m[2] * z), py = cam.cy - k * (m[3] * x + m[4] * y + m[5] * z)
      if (drawing) ctx.lineTo(px, py)
      else ctx.moveTo(px, py)
      drawing = true
    }
  }
  ctx.strokeStyle = 'rgba(112, 142, 196, 0.42)'
  ctx.lineWidth = 1
  ctx.stroke()
}

// files: [{xyz, mag, colour, above}], each brightest first. Returns how many were drawn.
function stars(ctx, m, cam, files, limit, tints) {
  const { w, h, cx, cy, scale } = cam
  let drawn = 0, style = ''
  // Each star on its own. Filling many of them as one path makes Chrome work
  // over the whole canvas for each path, several times slower.
  for (const { xyz, mag, colour, above } of files) {
    for (let i = 0; i < mag.length && mag[i] < limit; i++) {
      if (mag[i] <= above) continue
      const x = xyz[3 * i], y = xyz[3 * i + 1], z = xyz[3 * i + 2]
      const f = m[6] * x + m[7] * y + m[8] * z
      if (f < BEHIND) continue
      const k = (2 / (1 + f)) * scale
      const px = cx + k * (m[0] * x + m[1] * y + m[2] * z)
      if (px < -6 || px > w + 6) continue
      const py = cy - k * (m[3] * x + m[4] * y + m[5] * z)
      if (py < -6 || py > h + 6) continue
      const { r, alpha } = starDot(mag[i], limit)
      const next = STAR_STYLES[tints && colour ? tints[colour[i]] : PLAIN][Math.max(0, Math.ceil(alpha * 4) - 1)]
      if (next !== style) ctx.fillStyle = style = next
      // A dot a pixel or two across looks the same square, and is quicker.
      if (r < 1.1) ctx.fillRect(px - r * 0.9, py - r * 0.9, r * 1.8, r * 1.8)
      else {
        ctx.beginPath()
        ctx.arc(px, py, r, 0, 2 * Math.PI)
        ctx.fill()
      }
      drawn++
    }
  }
  return drawn
}

// One deep-sky symbol: semi-axes a and b, turned by angle.
function symbol(ctx, shape, x, y, a, b, angle) {
  const colour = NIGHT_COLOURS[shape]
  ctx.strokeStyle = colour
  ctx.fillStyle = `${colour}26`
  ctx.lineWidth = 1.3
  ctx.setLineDash(shape === 'open' || shape === 'dark' ? [3, 2] : [])
  ctx.beginPath()
  if (shape === 'ellipse') ctx.ellipse(x, y, a, b, angle, 0, 2 * Math.PI)
  else if (shape === 'square' || shape === 'cluster' || shape === 'dark') {
    const c = Math.cos(angle), s = Math.sin(angle)
    ;[[-a, -b], [a, -b], [a, b], [-a, b]].forEach(([u, v], i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, x + u * c - v * s, y + u * s + v * c))
    ctx.closePath()
  } else ctx.arc(x, y, a, 0, 2 * Math.PI)
  if (shape !== 'dark') ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  if (shape === 'globular') {
    ctx.moveTo(x - a, y); ctx.lineTo(x + a, y); ctx.moveTo(x, y - a); ctx.lineTo(x, y + a)
  } else if (shape === 'planetary') {
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(x + u * a, y + v * a); ctx.lineTo(x + u * a * 1.7, y + v * a * 1.7) }
  } else if (shape === 'cluster') {
    ctx.setLineDash([3, 2])
    ctx.arc(x, y, Math.min(a, b) * 0.75, 0, 2 * Math.PI)
  }
  ctx.stroke()
  ctx.setLineDash([])
}

// Pixels for one radian of sky at a point f = cos(angle from the middle) of the view.
const pixelsPerRadian = (cam, f) => (2 / (1 + f)) * cam.scale

function deepSky(ctx, cam, frame, { objects, width, dark, ground, picked, show }) {
  const rule = objectRule(width)
  const marks = []
  const limitSize = 0.35 * Math.max(cam.w, cam.h)
  for (const o of objects) {
    // A catalogue switched off in the Show menu draws nothing of its own.
    if (o.catalogue && show?.[o.catalogue] === false) continue
    const chosen = picked?.key === o.name
    const strength = chosen ? 1 : rule(o) * dark
    if (strength <= 0.02) continue
    const local = toLocal(frame, o.at)
    const p = toScreen(cam, local)
    if (!p) continue
    const f = cam.forward[0] * local[0] + cam.forward[1] * local[1] + cam.forward[2] * local[2]
    const perArcmin = (pixelsPerRadian(cam, f) * RAD) / 60
    const a = Math.max(5, (o.size * perArcmin) / 2)
    const [x, y] = p
    if (x < -a || x > cam.w + a || y < -a || y > cam.h + a) continue
    const long = ['ellipse', 'square', 'cluster', 'dark'].includes(o.shape) && o.minor
    const b = long ? Math.max(a * 0.3, Math.min(a, 5), (o.minor * perArcmin) / 2) : o.shape === 'ellipse' ? Math.max(a * 0.45, 3) : a
    let angle = 0
    if (long || o.shape === 'ellipse') {
      const to = toScreen(cam, toLocal(frame, o.at.map((v, i) => v + 0.002 * o.axis[i])))
      if (to) angle = Math.atan2(to[1] - y, to[0] - x)
    }
    // A symbol that fills the screen fades, so as not to bury the view.
    ctx.globalAlpha = strength * (a > limitSize ? Math.max(0.25, limitSize / a) : 1)
    symbol(ctx, o.shape, x, y, a, b, angle)
    marks.push({ kind: 'object', key: o.name, item: o, x, y, r: Math.min(a, 0.4 * Math.min(cam.w, cam.h)), strength, hidden: ground && local[2] < 0 })
  }
  ctx.globalAlpha = 1
  return marks
}

// A disc lit from the direction `sun` (an angle on the screen), lit being the
// share of it in sunlight.
function phased(ctx, x, y, r, lit, sun, colour) {
  ctx.fillStyle = '#333846'
  ctx.beginPath()
  ctx.arc(x, y, r, 0, 2 * Math.PI)
  ctx.fill()
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(sun)
  ctx.fillStyle = colour
  ctx.beginPath()
  ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2)
  // The line between light and dark is half an ellipse, bulging either way.
  const bulge = r * Math.abs(2 * lit - 1)
  if (lit > 0.5) ctx.ellipse(0, 0, bulge, r, 0, Math.PI / 2, 1.5 * Math.PI, false)
  else ctx.ellipse(0, 0, bulge, r, 0, Math.PI / 2, -Math.PI / 2, true)
  ctx.fill()
  ctx.restore()
}

function sunMoonPlanets(ctx, cam, frame, { bodies, zoomLimit, ground, picked }) {
  const sun = bodies.find((b) => b.name === 'Sun')
  const marks = []
  // Furthest first, so the Moon covers what is behind it.
  for (const body of [...bodies].sort((a, b) => b.distance - a.distance)) {
    if (body.mag > zoomLimit + 0.5 && picked?.key !== body.name) continue
    const local = toLocal(frame, body.at)
    const p = toScreen(cam, local)
    if (!p) continue
    const f = cam.forward[0] * local[0] + cam.forward[1] * local[1] + cam.forward[2] * local[2]
    const true_ = body.radius * pixelsPerRadian(cam, f)
    const least = body.name === 'Sun' || body.name === 'Moon' ? 9 : Math.min(6, Math.max(2.5, 4.2 - 0.55 * body.mag))
    const r = Math.max(least, true_)
    const [x, y] = p
    if (x < -r || x > cam.w + r || y < -r || y > cam.h + r) continue
    // The screen direction towards the Sun, which lights the disc from there.
    const lean = body.at.reduce((s, v, i) => s + v * sun.at[i], 0)
    const toward = sun.at.map((v, i) => v - lean * body.at[i])
    const length = Math.hypot(...toward) || 1
    const q = toScreen(cam, toLocal(frame, body.at.map((v, i) => v + (0.001 * toward[i]) / length)))
    const lit = q ? Math.atan2(q[1] - y, q[0] - x) : 0
    if (body.name === 'Sun') {
      const glow = ctx.createRadialGradient(x, y, r, x, y, r * 3.5)
      glow.addColorStop(0, 'rgba(255, 220, 130, 0.5)')
      glow.addColorStop(1, 'rgba(255, 220, 130, 0)')
      ctx.fillStyle = glow
      ctx.beginPath()
      ctx.arc(x, y, r * 3.5, 0, 2 * Math.PI)
      ctx.fill()
      ctx.fillStyle = '#ffd75a'
      ctx.beginPath()
      ctx.arc(x, y, r, 0, 2 * Math.PI)
      ctx.fill()
    } else if (body.name === 'Moon' || (['Mercury', 'Venus'].includes(body.name) && r >= 5)) {
      phased(ctx, x, y, r, body.lit, lit, body.name === 'Moon' ? '#e9e6da' : PLANET_COLOURS[body.name])
    } else {
      ctx.fillStyle = PLANET_COLOURS[body.name]
      ctx.beginPath()
      ctx.arc(x, y, r, 0, 2 * Math.PI)
      ctx.fill()
    }
    marks.push({ kind: 'body', key: body.name, item: body, x, y, r, strength: 1, hidden: ground && local[2] < 0 })
  }
  return marks
}

// The names, most important first; one that would overlap another is left out.
function labels(ctx, cam, frame, scene, marks) {
  const { width, limit, ground, covered, starNames, constellations, show, picked } = scene
  const wanted = []
  const taken = [...covered]
  // The symbols' fuller size, for the constellation names to keep off.
  const symbols = []
  // Room for the ring round what is chosen.
  const ringed = (chosen, gap) => (chosen ? Math.max(gap, 15) : gap)
  for (const { kind, item, x, y, r, strength, hidden } of marks) {
    if (hidden) continue
    const size = Math.min(r, 12), wide = Math.min(r, 45)
    taken.push([x - size, y - size, x + size, y + size])
    symbols.push([x - wide, y - wide, x + wide, y + wide])
    if (kind === 'body') wanted.push({ x, y, gap: ringed(picked?.key === item.name, r + 3), text: item.name, size: 12.5, bold: true, colour: '#ffe2a8', priority: 0 })
    else if (show.names && (picked?.key === item.name || namesObject(item, width, strength))) {
      wanted.push({ x, y, gap: ringed(picked?.key === item.name, size + 3), text: item.short, size: 11.5, colour: NIGHT_COLOURS[item.shape],
        priority: picked?.key === item.name ? 0.5 : (item.messier ? 3 : item.listed ? 3.4 : 4) + (item.mag ?? 12) / 100 })
    }
  }
  for (const star of show.names ? starNames : []) {
    if (star.mag >= limit) continue
    const text = starName(star, width)
    if (!text) continue
    const local = toLocal(frame, star.at)
    const p = (!ground || local[2] >= 0) && toScreen(cam, local)
    if (!p || p[0] < 0 || p[0] > cam.w || p[1] < 0 || p[1] > cam.h) continue
    const chosen = picked?.kind === 'star' && Math.hypot(...star.at.map((v, i) => v - picked.at[i])) < 4e-4
    wanted.push({ x: p[0], y: p[1], gap: ringed(chosen, (starDot(star.mag, limit)?.r ?? 1) + 3), text, size: 12, colour: '#c3cbe0',
      priority: (star.proper && star.mag <= 1.6 ? 1 : star.proper ? 3.6 : 5) + star.mag / 100 })
  }
  const frameBox = [2, 2, cam.w - 2, cam.h - 2]
  const first = placeLabels(wanted.filter((l) => l.priority < 2), taken, frameBox)
  taken.push(...first.map((l) => l.box))

  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.font = `600 11px ${FONT}`
  ctx.fillStyle = 'rgba(146, 168, 214, 0.75)'
  for (const { name, at } of width >= 15 && show.names ? constellations : []) {
    const local = toLocal(frame, at)
    if (ground && local[2] < 0) continue
    const p = toScreen(cam, local)
    if (!p || p[0] < 0 || p[0] > cam.w || p[1] < 0 || p[1] > cam.h) continue
    const half = ctx.measureText(name).width / 2 + 4
    const box = [p[0] - half, p[1] - 8, p[0] + half, p[1] + 8]
    if (taken.some((other) => overlaps(box, other)) || symbols.some((other) => overlaps(box, other))) continue
    taken.push(box)
    ctx.fillText(name, p[0], p[1])
  }

  ctx.textBaseline = 'alphabetic'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(7, 10, 22, 0.8)'
  for (const l of [...first, ...placeLabels(wanted.filter((w) => w.priority >= 2), taken, frameBox)]) {
    ctx.font = `${l.bold ? 700 : 500} ${l.size}px ${FONT}`
    ctx.textAlign = l.anchor === 'start' ? 'left' : l.anchor === 'end' ? 'right' : 'center'
    ctx.strokeText(l.text, l.tx, l.ty)
    ctx.fillStyle = l.colour
    ctx.fillText(l.text, l.tx, l.ty)
  }
}

// The horizon is a circle on the screen, or a straight line when looking level.
function horizon(ctx, cam, alt) {
  const { w, h, cx, cy, scale } = cam
  const level = Math.abs(alt) < 0.1
  const y = cy - (2 * scale) / Math.tan(alt * RAD)
  const radius = (2 * scale) / Math.abs(Math.sin(alt * RAD))
  ctx.beginPath()
  if (level) ctx.rect(0, cy, w, h - cy)
  else {
    // Looking up, the ground is outside the circle; looking down, inside it.
    if (alt > 0) ctx.rect(0, 0, w, h)
    ctx.arc(cx, y, radius, 0, 2 * Math.PI)
  }
  ctx.fillStyle = 'rgba(34, 29, 20, 0.8)'
  ctx.fill('evenodd')
  ctx.beginPath()
  if (level) { ctx.moveTo(0, cy); ctx.lineTo(w, cy) }
  else ctx.arc(cx, y, radius, 0, 2 * Math.PI)
  ctx.strokeStyle = 'rgba(190, 158, 96, 0.9)'
  ctx.lineWidth = 1.5
  ctx.stroke()
}

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']

// Compass points just under the horizon.
function compassPoints(ctx, cam) {
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  POINTS.forEach((text, i) => {
    const on = toScreen(cam, localVector(45 * i, 0)), below = toScreen(cam, localVector(45 * i, -2))
    if (!on || !below) return
    const away = Math.hypot(below[0] - on[0], below[1] - on[1]) || 1
    const x = on[0] + ((below[0] - on[0]) / away) * 13, y = on[1] + ((below[1] - on[1]) / away) * 13
    if (x < -10 || x > cam.w + 10 || y < -10 || y > cam.h + 10) return
    ctx.font = `700 ${i % 2 ? 12 : 16}px ${FONT}`
    ctx.strokeStyle = 'rgba(7, 10, 22, 0.85)'
    ctx.lineWidth = 3
    ctx.strokeText(text, x, y)
    ctx.fillStyle = '#e6b866'
    ctx.fillText(text, x, y)
  })
}

// A circle round what the pop-up is about.
function ring(ctx, cam, frame, picked, marks) {
  const mark = marks.find((m) => m.kind === picked.kind && m.key === picked.key)
  const p = mark ? [mark.x, mark.y] : toScreen(cam, toLocal(frame, picked.at))
  if (!p) return
  ctx.beginPath()
  ctx.arc(p[0], p[1], Math.max(11, (mark?.r ?? 0) + 5), 0, 2 * Math.PI)
  ctx.strokeStyle = '#ffc861'
  ctx.lineWidth = 1.5
  ctx.stroke()
}

// scene: {
//   cam, frame, alt: the view
//   files, limit: the star layers and the faintest drawn; zoomLimit: the same by night
//   tints: from tintTable
//   sky: from daylight(), or null for night
//   lines, constellations, starNames, objects, bodies, milky: what there is
//   show: {lines, names, objects, planets, milkyWay}
//   ground: whether there is a horizon
//   covered: [left, top, right, bottom] of the buttons lying over the chart
//   picked: {kind, key, at} of what the pop-up is about, or null
// }
// Returns {stars: how many, marks: what else was drawn, for pick()}.
export function drawSky(ctx, scene) {
  const { cam, frame, alt, files, limit, tints, sky, lines, milky, show, ground, picked } = scene
  const dark = sky ? sky.dark : 1
  ctx.fillStyle = sky ? sky.colour : NIGHT
  ctx.fillRect(0, 0, cam.w, cam.h)
  const m = starMatrix(cam, frame)
  if (show.milkyWay && dark > 0) milkyWay(ctx, m, cam, milky, dark)
  if (show.lines) figures(ctx, m, cam, lines)
  const objects = show.objects ? deepSky(ctx, cam, frame, { ...scene, dark, show }) : []
  const drawn = stars(ctx, m, cam, files, limit, tints)
  const bodies = show.planets && scene.bodies.length ? sunMoonPlanets(ctx, cam, frame, scene) : []
  if (ground) horizon(ctx, cam, alt)
  const marks = [...objects, ...bodies]
  labels(ctx, cam, frame, scene, marks)
  if (ground) compassPoints(ctx, cam)
  if (picked) ring(ctx, cam, frame, picked, marks)
  return { stars: drawn, marks }
}
