// Answers the questions tests/test_charts.py asks of the chart code and data.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { decodeTile, tilesFor } from '../web/src/chartData.js'
import { placeLabels } from '../web/src/chartLabels.js'
import { constellationAt, projector, unblended } from '../web/src/chartProjection.js'

const folder = new URL('../web/public/stars/', import.meta.url)
const json = (name) => JSON.parse(readFileSync(new URL(name, folder)))
const vector = (ra, dec) => {
  const [a, d] = [(ra * Math.PI) / 180, (dec * Math.PI) / 180]
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]
}
const everyStar = (meta) => meta.tiles.flatMap((tile) =>
  decodeTile(gunzipSync(readFileSync(new URL(`${tile}.dat`, folder))), tile, meta).map((s) => ({ ...s, tile, v: vector(s.ra, s.dec) })))
const cosine = (s, v) => s.v[0] * v[0] + s.v[1] * v[1] + s.v[2] * v[2]

function answer(body) {
  if (body.project) {
    const { project, unproject } = projector(body.project.centre)
    return body.project.points.map((p) => { const xy = project(...p); return { xy, back: unproject(...xy) } })
  }
  if (body.constellations) {
    const { bounds } = json('constellations.json')
    return body.constellations.map(([ra, dec]) => constellationAt(bounds, ra, dec))
  }
  if (body.labels) return placeLabels(body.labels, body.taken, body.frame)
  if (body.dots) return unblended(body.dots)

  const meta = json('meta.json')
  const stars = everyStar(meta)
  return {
    said: meta.stars,
    total: stars.length,
    to8: stars.filter((s) => s.mag <= 8).length,
    // The brightest star within 0.01 degrees of each position.
    found: body.find.map(([ra, dec]) => {
      const v = vector(ra, dec), limit = Math.cos((0.01 * Math.PI) / 180)
      return stars.filter((s) => cosine(s, v) >= limit).sort((a, b) => a.mag - b.mag)[0]?.mag ?? null
    }),
    // Every star in a circle must be in one of the tiles chosen for it.
    circles: body.circles.map(([ra, dec, radius]) => {
      const chosen = new Set(tilesFor(meta, ra, dec, radius))
      const v = vector(ra, dec), limit = Math.cos((radius * Math.PI) / 180)
      const inside = stars.filter((s) => cosine(s, v) >= limit)
      return { inside: inside.length, missed: inside.filter((s) => !chosen.has(s.tile)).length }
    }),
  }
}

process.stdout.write(JSON.stringify(answer(JSON.parse(readFileSync(0, 'utf8')))))
