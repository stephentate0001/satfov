// Answers the questions tests/test_sky.py asks of the Sky Explorer code and data.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { boxOf, detailTiles, skyStars, starLayers } from '../web/src/chartData.js'
import { starDot, starLimit } from '../web/src/skyDetail.js'
import { azAlt, camera, cornerRadius, EQUATOR_FRAME, fromScreen, j2000, keepUnder, localVector, raDec, skyFrame, toJ2000,
  toLocal, toScreen, wholeSky, widestView, zoomAt } from '../web/src/skyView.js'

const folder = new URL('../web/public/stars/', import.meta.url)
const meta = JSON.parse(readFileSync(new URL('meta.json', folder)))
const files = new Map()
const stars = (name) => {
  if (!files.has(name)) files.set(name, skyStars(gunzipSync(readFileSync(new URL(`${name}.dat`, folder))), boxOf(name, meta), meta))
  return files.get(name)
}

// Where the stars of these layers fall on the screen.
function seen(cam, layers, limit) {
  const places = []
  for (const { name, above } of layers) {
    const { xyz, mag } = stars(name)
    for (let i = 0; i < mag.length; i++) {
      if (mag[i] <= above || !starDot(mag[i], limit)) continue
      const at = toScreen(cam, toLocal(EQUATOR_FRAME, [xyz[3 * i], xyz[3 * i + 1], xyz[3 * i + 2]]))
      if (at && at[0] >= 0 && at[0] <= cam.w && at[1] >= 0 && at[1] <= cam.h) places.push(at)
    }
  }
  return places
}
const everything = meta.tiles.map((name) => ({ name, above: -Infinity }))

// How many of the wanted places have nothing of the others within reach pixels.
function unmatched(wanted, others, reach) {
  const grid = new Map()
  const cell = (x, y) => `${Math.floor(x / reach)} ${Math.floor(y / reach)}`
  for (const p of others) grid.set(cell(...p), [...(grid.get(cell(...p)) || []), p])
  return wanted.filter(([x, y]) => ![-1, 0, 1].some((i) => [-1, 0, 1].some((j) =>
    grid.get(cell(x + i * reach, y + j * reach))?.some(([a, b]) => Math.hypot(a - x, b - y) <= reach)))).length
}

// A north-up view centred on (ra, dec), and the files the page would draw for it.
function loaded(ra, dec, width, size) {
  const cam = camera({ az: 360 - ra, alt: dec, width }, size)
  const limit = starLimit(width, size)
  const centre = raDec(toJ2000(EQUATOR_FRAME, fromScreen(cam, cam.cx, cam.cy)))
  const tiles = detailTiles(meta, limit, centre.ra, centre.dec, cornerRadius(cam))
  return { cam, limit, tiles }
}

function answer(body) {
  if (body.frame) {
    const { where, ms, points } = body.frame
    const frame = skyFrame(where, ms)
    return points.map(([ra, dec]) => {
      const local = toLocal(frame, j2000(ra, dec))
      return { ...azAlt(local), back: raDec(toJ2000(frame, local)) }
    })
  }
  if (body.screen) {
    return body.screen.map(({ view, size, points }) => {
      const cam = camera(view, size)
      return points.map(([px, py]) => {
        const local = fromScreen(cam, px, py)
        return { back: toScreen(cam, local), local }
      })
    })
  }
  if (body.drags) {
    return body.drags.map(({ view, size, from, to }) => {
      const held = fromScreen(camera(view, size), ...from)
      const next = keepUnder(view, size, held, ...to)
      return { view: next, at: toScreen(camera(next, size), held) }
    })
  }
  if (body.zooms) {
    return body.zooms.map(({ view, size, at, width }) => {
      const held = fromScreen(camera(view, size), ...at)
      const next = zoomAt(view, size, ...at, width)
      return { view: next, at: toScreen(camera(next, size), held), widest: widestView(size) }
    })
  }
  if (body.wholeSky) {
    return body.wholeSky.map((size) => {
      const cam = camera(wholeSky(size), size)
      return Array.from({ length: 36 }, (_, i) => toScreen(cam, localVector(10 * i, 0)))
    })
  }
  if (body.orientation) {
    // Where north and east of the middle of a view without a location fall.
    const { ra, dec, size } = body.orientation
    const cam = camera({ az: 360 - ra, alt: dec, width: 20 }, size)
    const at = (a, d) => toScreen(cam, toLocal(EQUATOR_FRAME, j2000(a, d)))
    return { centre: at(ra, dec), north: at(ra, dec + 2), east: at(ra + 2, dec) }
  }
  if (body.limits) return body.limits.map(([width, size]) => starLimit(width, size))
  if (body.counts) {
    const { size, places, widths } = body.counts
    return places.flatMap(([ra, dec]) => widths.map((width) => {
      const { cam, limit, tiles } = loaded(ra, dec, width, size)
      return { ra, dec, width, stars: seen(cam, starLayers(meta, tiles, () => true), limit).length }
    }))
  }
  if (body.complete) {
    // Against every star in every tile. loaded: which files have arrived.
    const { views, loaded: files } = body.complete
    return views.map(({ ra, dec, width, size }) => {
      const { cam, limit, tiles } = loaded(ra, dec, width, size)
      const have = (name) => !files || files.includes(name) || (files.includes('some') && tiles.indexOf(name) % 2 === 0)
      const drawn = seen(cam, starLayers(meta, tiles, have), limit)
      const every = seen(cam, everything, limit)
      // Stars right at the edge may fall either side of it.
      const inside = ([x, y]) => x > 2 && y > 2 && x < size.w - 2 && y < size.h - 2
      const reach = 1
      const spare = drawn.filter(inside).length - every.filter(inside).length
      return { drawn: drawn.length, every: every.length, missed: unmatched(every.filter(inside), drawn, reach),
        twice: Math.max(0, spare - unmatched(drawn.filter(inside), every, reach) - 2) }
    })
  }
  if (body.mid) {
    const below = meta.tiles.reduce((sum, name) => sum + stars(name).mag.filter((m) => m <= meta.mid + 1e-6).length, 0)
    return { mid: stars('mid').mag.length, below, faintest: Math.max(...stars('mid').mag) }
  }
  throw new Error('unknown question')
}

let input = ''
for await (const chunk of process.stdin) input += chunk
process.stdout.write(JSON.stringify(answer(JSON.parse(input))))
