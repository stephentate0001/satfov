// Answers the questions tests/test_sky.py asks of the Sky Explorer code and data.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { boxOf, colourOf, decodeInfo, detailTiles, skyStars, starLayers } from '../web/src/chartData.js'
import { daylight, namesObject, objectRule, starDot, starLimit, starName } from '../web/src/skyDetail.js'
import { drawSky, lineVectors, milkyVectors, namePoints, tintTable } from '../web/src/skyDraw.js'
import { bodyCard, objectCard, riseSet, scorers, starCard } from '../web/src/skyInfo.js'
import { skyBodies, skyObjects, withM102 } from '../web/src/skyObjects.js'
import { distanceTo, pick } from '../web/src/skyPick.js'
import { azAlt, camera, cornerRadius, EQUATOR_FRAME, fromScreen, j2000, keepUnder, localVector, raDec, skyFrame, toJ2000,
  toLocal, toScreen, wholeSky, widestView, zoomAt } from '../web/src/skyView.js'

const folder = new URL('../web/public/stars/', import.meta.url)
const meta = JSON.parse(readFileSync(new URL('meta.json', folder)))
const files = new Map()
const stars = (name) => {
  if (!files.has(name)) files.set(name, skyStars(gunzipSync(readFileSync(new URL(`${name}.dat`, folder))), boxOf(name, meta), meta))
  return files.get(name)
}

const json = (name) => JSON.parse(readFileSync(new URL(name, folder)))
const bytes = (name) => gunzipSync(readFileSync(new URL(`${name}.dat`, folder)))
let targets = null
const allTargets = () => (targets ||= withM102(JSON.parse(readFileSync(new URL('../web/public/targets.json', import.meta.url)))))

// A canvas that draws nowhere, so that the page's drawing can be run and asked
// what it drew.
const nowhere = new Proxy({}, {
  get: (kept, name) => kept[name] ?? (name === 'measureText' ? (text) => ({ width: 6 * text.length })
    : name === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}),
  set: (kept, name, value) => { kept[name] = value; return true },
})

// The whole scene as the page puts it together.
function scene({ where, ms, view, size }) {
  const frame = skyFrame(where, ms)
  const cam = camera(view, size)
  const constellations = json('constellations.json')
  const limit = starLimit(view.width, size)
  const centre = raDec(toJ2000(frame, fromScreen(cam, cam.cx, cam.cy)))
  const layers = starLayers(meta, detailTiles(meta, limit, centre.ra, centre.dec, cornerRadius(cam)), () => true)
    .map(({ name, above }) => ({ ...stars(name), colour: bytes(`colour/${name}`), above }))
  return {
    cam, frame, alt: view.alt, files: layers, limit, zoomLimit: limit, tints: tintTable(meta), sky: null,
    lines: lineVectors(constellations.lines), constellations: namePoints(constellations.bounds, constellations.names),
    milky: milkyVectors(json('milkyway.json')), objects: skyObjects(allTargets()), bodies: skyBodies(where, ms),
    starNames: [...json('names.json'), ...json('faintnames.json')].map(([ra, dec, mag, proper, bayer, flam]) =>
      ({ at: j2000(ra, dec), mag, proper, bayer, flam })),
    width: view.width, show: { lines: true, names: true, objects: true, planets: true, milkyWay: true },
    ground: Boolean(where), covered: [], picked: null,
  }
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
  if (body.bodies) {
    return body.bodies.map(({ where, ms }) => skyBodies(where, ms).map(({ name, at, lit, radius, mag }) => ({ name, at, lit, radius, mag })))
  }
  if (body.drawn) {
    // What each view draws besides stars, and what its pop-ups and clicks give.
    return body.drawn.map((asked) => {
      const drawn = scene(asked)
      const { marks, stars: count } = drawSky(nowhere, drawn)
      const seenMarks = marks.filter((m) => !m.hidden && m.x >= 0 && m.x <= asked.size.w && m.y >= 0 && m.y <= asked.size.h)
      return {
        stars: count, objects: seenMarks.filter((m) => m.kind === 'object').map((m) => m.key),
        bodies: seenMarks.filter((m) => m.kind === 'body').map((m) => m.key),
        cards: seenMarks.map((m) => (m.kind === 'body' ? bodyCard({ body: m.item, constellation: 'X', place: { az: 0, alt: 1 } })
          : objectCard({ object: m.item, constellation: 'X', place: null, best: null, pages: 'Y' }))),
        // A click on a symbol's middle, once it is drawn strongly enough to see.
        missed: seenMarks.filter((m) => m.strength >= 0.5 && !pick(m.x, m.y, { ...drawn, marks })).length,
      }
    })
  }
  if (body.picks) {
    const view = { az: 0, alt: 45, width: 40 }, size = { w: 800, h: 600 }
    const cam = camera(view, size)
    const frame = EQUATOR_FRAME
    // A star of the magnitude asked for at a point of the screen.
    const star = (x, y, mag) => ({ xyz: Float32Array.from(toJ2000(frame, fromScreen(cam, x, y))), mag: Float32Array.of(mag), colour: Uint8Array.of(50), above: -Infinity })
    return body.picks.map(({ at, stars: list = [], marks = [], ground = false }) => {
      const found = pick(...at, { cam, frame, files: list.map((s) => star(...s)), limit: 11, marks, ground })
      return found && (found.kind === 'star' ? `star ${Math.round(found.item.mag)}` : found.key)
    })
  }
  if (body.distances) return body.distances.map(([d, r]) => distanceTo(d, r))
  if (body.objects) {
    const objects = skyObjects(allTargets())
    const at = (width) => { const rule = objectRule(width); return objects.map((o) => rule(o)) }
    const messier = objects.filter((o) => o.messier)
    return {
      count: objects.length, messier: messier.map((o) => o.messier).sort((a, b) => a - b),
      full: Object.fromEntries(body.objects.map((width) => { const s = at(width); return [width, {
        all: s.filter((v) => v >= 1).length, none: s.filter((v) => v === 0).length,
        messier: objects.filter((o, i) => o.messier && s[i] >= 1).length,
      }] })),
      // Zooming in never takes an object away.
      lost: objects.filter((o) => { let last = 0; for (let w = 290; w >= 1; w *= 0.97) { const now = objectRule(w)(o); if (now < last - 1e-9) return true; last = now } return false }).length,
      cards: messier.map((o) => ({ ...objectCard({ object: o, constellation: 'X', place: null, best: null, pages: scorers(o.target, allTargets()) }), number: o.messier })),
    }
  }
  if (body.details) {
    // Every tile's colour and detail files have one record for each star.
    const wrong = meta.tiles.filter((name) => {
      const n = stars(name).mag.length
      return bytes(`colour/${name}`).length !== n || bytes(`info/${name}`).length !== 15 * n
    })
    const spect = json('spect.json')
    const named = json('names.json')
    return { wrong, found: body.details.map((proper) => {
      const [ra, dec, mag] = named.find((n) => n[3] === proper)
      const row = Math.floor((dec + 90) / meta.band)
      const name = `${row}_${Math.floor(ra / (360 / meta.columns[row]))}`
      const file = stars(name), v = j2000(ra, dec)
      const i = file.mag.findIndex((m, k) => Math.abs(m - mag) < 0.04 && Math.hypot(file.xyz[3 * k] - v[0], file.xyz[3 * k + 1] - v[1], file.xyz[3 * k + 2] - v[2]) < 1e-4)
      const info = decodeInfo(bytes(`info/${name}`), meta)(i)
      const card = starCard({ named: named.find((n) => n[3] === proper), info, spectrum: spect[info.spectrum], mag, colour: colourOf(bytes(`colour/${name}`)[i], meta), constellation: 'X', place: null })
      return { ...info, spectrum: spect[info.spectrum], card }
    }) }
  }
  if (body.light) return body.light.map(daylight)
  if (body.starNames) return body.starNames.map(([star, width]) => starName(star, width))
  if (body.named) return body.named.map(([o, width, strength]) => namesObject(o, width, strength))
  if (body.riseSet) return body.riseSet.map(({ where, name, ms }) => riseSet(where, name, ms))
  throw new Error('unknown question')
}

let input = ''
for await (const chunk of process.stdin) input += chunk
process.stdout.write(JSON.stringify(answer(JSON.parse(input))))
