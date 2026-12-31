// Answers the questions tests/test_charts.py asks of the chart code and data.
import { readFileSync } from 'node:fs'
import { deflateSync, gunzipSync } from 'node:zlib'
import { decodeCells, decodeTile, tilesFor, WHOLE_SKY } from '../web/src/chartData.js'
import { starHop } from '../web/src/chartHop.js'
import { placeLabels } from '../web/src/chartLabels.js'
import { pdfBytes } from '../web/src/chartPdf.js'
import { constellationAt, frameCorners, inside, positionAngle, projector, skyRegion, unblended } from '../web/src/chartProjection.js'
import { altAz, skyAt, zenith } from '../web/src/chartSky.js'
import { chartSpecs } from '../web/src/chartSpecs.js'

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
  if (body.sky) {
    const { where, ms, points } = body.sky
    return points.map(([alt, az]) => {
      const [ra, dec] = skyAt(where, ms, alt, az)
      return { ra, dec, back: altAz(where, ms, ra, dec) }
    })
  }
  if (body.corners) return frameCorners(...body.corners)
  if (body.pdf) {
    const pages = body.pdf.pages.map((p) => ({ ...p, data: new Uint8Array(deflateSync(Buffer.alloc(p.width * p.height * 3, 255))) }))
    return Buffer.from(pdfBytes(pages, body.pdf.paper)).toString('base64')
  }
  if (body.hops) {
    const meta = json('meta.json')
    return body.hops.targets.map(([ra, dec]) => {
      const near = vector(ra, dec), limit = Math.cos((6 * Math.PI) / 180)
      const stars = tilesFor(meta, ra, dec, 6).flatMap((tile) =>
        decodeTile(gunzipSync(readFileSync(new URL(`${tile}.dat`, folder))), tile, meta, 7.5))
        .filter((s) => cosine({ v: vector(s.ra, s.dec) }, near) >= limit).sort((a, b) => a.mag - b.mag)
      return starHop({ ra, dec }, stars, body.hops.field)
    })
  }
  // Whether each point is in the Milky Way, as drawn on charts centred in various places.
  if (body.region) {
    const { centres, points, reach } = body.region
    const [faintest] = json('milkyway.json')
    return centres.map(([ra, dec]) => {
      const view = { ra, dec, scale: 4, cx: 90, cy: 120 }
      const { shapes, turned } = skyRegion(faintest, view)
      const { project } = projector(view)
      const near = vector(ra, dec)
      return points.map((p) => {
        if (cosine({ v: vector(...p) }, near) < Math.cos((reach * Math.PI) / 180)) return null
        const at = project(...p)
        return (shapes.filter((ring) => inside(at, ring)).length % 2 === 1) !== turned
      })
    })
  }
  // Where north, east and the zenith point on each chart of one object.
  if (body.views) {
    const { where, ms, target: [ra, dec], setup, use, frame } = body.views
    const zenithAngle = where ? positionAngle([ra, dec], zenith(where, ms)) : null
    return chartSpecs({ setup, use, zenithAngle, eyepiece: null, frame }).map((spec) => {
      const { project } = projector({ ra, dec, scale: 186 / spec.width, cx: 0, cy: 0, up: spec.up, mirror: spec.mirror })
      const toward = (pa) => project(ra + (0.1 * Math.sin((pa * Math.PI) / 180)) / Math.cos((dec * Math.PI) / 180),
        dec + 0.1 * Math.cos((pa * Math.PI) / 180))
      return { id: spec.id, width: spec.width, limit: spec.limit, north: toward(0), east: toward(90),
        zenith: zenithAngle === null ? null : toward(zenithAngle) }
    })
  }

  const meta = json('meta.json')
  const stars = everyStar(meta)
  return {
    said: meta.stars,
    total: stars.length,
    to8: stars.filter((s) => s.mag <= 8).length,
    bright: decodeCells(gunzipSync(readFileSync(new URL('bright.dat', folder))), WHOLE_SKY, meta).length,
    toBright: stars.filter((s) => s.mag <= meta.bright + 1e-9).length,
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
