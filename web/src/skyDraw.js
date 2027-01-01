// Draws the Sky Explorer on a canvas, in CSS pixels. A night sky whatever the
// theme of the page.
import { overlaps } from './chartLabels.js'
import { along } from './chartProjection.js'
import { starDot } from './skyDetail.js'
import { BEHIND, j2000, localVector, starMatrix, toLocal, toScreen } from './skyView.js'

const RAD = Math.PI / 180
export const NIGHT = '#070a16'
const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif"
// Stars are drawn in a few strengths, each in one go: far quicker than one at a time.
const STRENGTHS = [0.3, 0.55, 0.8, 1]

// Constellation figures as J2000 vectors, cut into short steps so that they curve.
export const lineVectors = (lines) => lines.map((line) => Float32Array.from(
  line.slice(1).flatMap((to, i) => along(line[i], to).slice(i ? 1 : 0)).flatMap(([ra, dec]) => j2000(ra, dec))))

// Where to write each constellation's name: the middle of its outline.
export const namePoints = (bounds, names) => Object.entries(bounds).flatMap(([id, rings]) => rings.map((ring) => {
  const sum = ring.map(([ra, dec]) => j2000(ra, dec)).reduce((a, v) => a.map((x, i) => x + v[i]), [0, 0, 0])
  const length = Math.hypot(...sum) || 1
  return { name: (names[id] || id).toUpperCase(), at: sum.map((x) => x / length) }
}))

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

// files: [{xyz, mag, above}], each brightest first. Returns how many were drawn.
function stars(ctx, m, cam, files, limit) {
  const paths = STRENGTHS.map(() => new Path2D())
  const { w, h, cx, cy, scale } = cam
  let drawn = 0
  for (const { xyz, mag, above } of files) {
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
      const path = paths[Math.max(0, Math.ceil(alpha * 4) - 1)]
      // A dot a pixel or two across looks the same square, and is quicker.
      if (r < 1.1) path.rect(px - r * 0.9, py - r * 0.9, r * 1.8, r * 1.8)
      else {
        path.moveTo(px + r, py)
        path.arc(px, py, r, 0, 2 * Math.PI)
      }
      drawn++
    }
  }
  paths.forEach((path, i) => {
    ctx.fillStyle = `rgba(236, 240, 255, ${STRENGTHS[i]})`
    ctx.fill(path)
  })
  return drawn
}

function constellationNames(ctx, frame, cam, labels, ground, covered) {
  const taken = [...covered]
  ctx.font = `600 11px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgba(146, 168, 214, 0.75)'
  for (const { name, at } of labels) {
    const local = toLocal(frame, at)
    if (ground && local[2] < 0) continue
    const p = toScreen(cam, local)
    if (!p || p[0] < 0 || p[0] > cam.w || p[1] < 0 || p[1] > cam.h) continue
    const half = ctx.measureText(name).width / 2 + 4
    const box = [p[0] - half, p[1] - 8, p[0] + half, p[1] + 8]
    if (taken.some((other) => overlaps(box, other))) continue
    taken.push(box)
    ctx.fillText(name, p[0], p[1])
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

// ground: whether there is a horizon. alt: how high the view looks.
// covered: [left, top, right, bottom] of the buttons lying over the chart.
export function drawSky(ctx, { cam, frame, alt, files, limit, lines, labels, ground, covered = [] }) {
  ctx.fillStyle = NIGHT
  ctx.fillRect(0, 0, cam.w, cam.h)
  const m = starMatrix(cam, frame)
  figures(ctx, m, cam, lines)
  const drawn = stars(ctx, m, cam, files, limit)
  constellationNames(ctx, frame, cam, labels, ground, covered)
  if (ground) {
    horizon(ctx, cam, alt)
    compassPoints(ctx, cam)
  }
  return drawn
}
