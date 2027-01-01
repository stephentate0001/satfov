// The Sky Explorer: the sky from your location at any date and time, dragged
// and zoomed, with a pop-up on whatever you point at. The drawing is kept
// outside React, which only holds the controls.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { getTargets } from './api'
import { colourOf, detailTiles, loadConstellations, loadDoubles, loadFaintNames, loadInfo, loadMeta, loadMilkyWay, loadNames,
  loadSkyStars, loadSpectra, loadVariables, starLayers, tilesFor } from './chartData'
import { constellationAt, formatDec, formatRa } from './chartProjection'
import { altAz, bestTime, compass, nightOf, planetAt, PLANETS } from './chartSky'
import { greek } from './chartSymbols'
import { loadSettings } from './settings'
import { daylight, starLimit } from './skyDetail'
import { drawSky, lineVectors, milkyVectors, namePoints, tintTable } from './skyDraw'
import { bodyCard, objectCard, riseSet, scorers, starCard } from './skyInfo'
import { attachInput } from './skyInput'
import { skyBodies, skyObjects } from './skyObjects'
import { addressName, chartAddress, opensPage, setOpensPage, targetAddress, targetPage } from './skyLinks'
import { GoTo, OpensSwitch, ShowMenu, SkyCard } from './SkyPanels'
import { pick } from './skyPick'
import { azAlt, camera, cornerRadius, fromScreen, j2000, MAX_WIDTH, MIN_WIDTH, raDec, skyFrame, toJ2000, toLocal, toScreen, wholeSky } from './skyView'
import { matchTargets } from './staticSearch'

const FIRST = new Date(1900, 0, 1).getTime()
const LAST = new Date(2100, 11, 31, 23, 59).getTime()
const inRange = (ms) => Math.min(LAST, Math.max(FIRST, ms))
const DAY = 86400
// [key, label, seconds of sky a second]. From a day up it steps whole days, so
// the clock time stays put and the seasons turn.
const SPEEDS = [['minutes', '10 min a second', 600], ['hour', '1 hour a second', 3600], ['day', '1 day a second', DAY], ['week', '1 week a second', 7 * DAY]]
const STEPS = [['month', -1], ['day', -1], ['hour', -1], ['hour', 1], ['day', 1], ['month', 1]]
const DIRECTIONS = [['N', 0], ['E', 90], ['S', 180], ['W', 270]]
const LAYERS = [['lines', 'Constellation lines'], ['names', 'Names'], ['objects', 'Deep-sky objects'],
  ['sharpless', 'Sharpless nebulae (Sh2)'], ['lbn', 'Lynds bright nebulae (LBN)'],
  ['planets', 'Sun, Moon and planets'], ['milkyWay', 'Milky Way'], ['daylight', 'Daylight and twilight']]
const SHOW_KEY = 'sky-show'
const loadShow = () => {
  let saved = null
  try { saved = JSON.parse(localStorage.getItem(SHOW_KEY)) } catch { /* not ours to read */ }
  return Object.fromEntries(LAYERS.map(([key]) => [key, saved?.[key] !== false]))
}
const DEGREES = 180 / Math.PI
// Degrees between two unit vectors that are close together.
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * DEGREES

const pad = (n) => String(n).padStart(2, '0')
const dateText = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const timeText = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

// A clock time moved by a calendar step, keeping to local time across clock changes.
function moved(ms, unit, n) {
  if (unit === 'hour') return ms + n * 3600000
  const d = new Date(ms)
  if (unit === 'day') d.setDate(d.getDate() + n)
  else {
    // The 31st a month on is the end of the next month, not the start of the one after.
    const day = d.getDate()
    d.setDate(1)
    d.setMonth(d.getMonth() + n)
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  }
  return d.getTime()
}

// The view as it was last left, and the address the page had then.
let left = null

// The view and time in the page address, or the usual ones. Never the location.
function opening(where) {
  // Back, or the tab again, finds the view as it was: the address can be a second behind.
  if (left && [left.address, '#/sky'].includes(window.location.hash)) {
    return { ...left, time: left.live ? Date.now() : left.time }
  }
  return fromAddress(where)
}

function fromAddress(where) {
  const given = new URLSearchParams(window.location.hash.split('?')[1])
  const number = (key, low, high) => {
    const value = Number(given.get(key))
    return given.get(key) !== null && value >= low && value <= high ? value : null
  }
  const t = number('t', FIRST, LAST)
  const time = t ?? Date.now()
  // Towards the equator; without a location, towards the midnight sky.
  const usual = where ? { az: where.lat >= 0 ? 180 : 0, alt: 20 }
    : { az: (180 - planetAt('Sun', time).ra_deg + 360) % 360, alt: 0 }
  return {
    time, live: t === null,
    view: { az: number('az', 0, 360) ?? usual.az, alt: number('alt', -90, 90) ?? usual.alt, width: number('w', MIN_WIDTH, MAX_WIDTH) ?? 100 },
  }
}

// A date or time box that can be typed into: half-typed values are left alone.
function Box({ type, label, value, onPick, ...rest }) {
  const [draft, setDraft] = useState(null)
  return (
    <input type={type} aria-label={label} value={draft ?? value} {...rest} onBlur={() => setDraft(null)}
      onChange={(e) => {
        setDraft(e.target.value)
        onPick(e.target.value)
      }} />
  )
}

// The words under the chart.
function describe({ view, size, where, frame, bounds, names, limit, sunAlt, lit }) {
  const cam = camera(view, size)
  const { ra, dec } = raDec(toJ2000(frame, fromScreen(cam, cam.cx, cam.cy)))
  const parts = !where ? [`RA ${formatRa(ra)}`, `Dec ${formatDec(dec)}`]
    : Math.abs(view.alt) > 89 ? [view.alt > 0 ? 'Looking straight up' : 'Looking straight down']
    : [`Facing ${compass(view.az)}`, `${Math.abs(view.alt).toFixed(0)}° ${view.alt < 0 ? 'down' : 'up'}`]
  parts.push(view.width > 180 ? 'whole sky' : `${view.width.toFixed(view.width < 10 ? 1 : 0)}° across`)
  if (limit > -1) parts.push(`stars to magnitude ${limit.toFixed(1)}`)
  const id = bounds && constellationAt(bounds, ra, dec)
  if (id) parts.push(`centre in ${names[id] || id}`)
  if (lit && sunAlt !== null && sunAlt > -6) parts.push(sunAlt > 0 ? 'daylight (switch it off under Show)' : 'twilight')
  return parts.join(' · ')
}

export default function SkyExplorer() {
  const [where] = useState(() => {
    const { lat, lon, alt_m } = loadSettings().observer
    return lat === '' || lon === '' ? null : { lat: Number(lat), lon: Number(lon), alt_m: Number(alt_m) || 0 }
  })
  const [start] = useState(() => opening(where))
  const [shown, setShown] = useState({ time: start.time, live: start.live, text: '' })
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState('hour')
  const [error, setError] = useState('')
  const [show, setShow] = useState(loadShow)
  const [opens, setOpens] = useState(opensPage)
  const [card, setCard] = useState(null)
  const canvas = useRef(null)
  const box = useRef(null)
  const cardBox = useRef(null)
  const sky = useRef(null) // what the controls can ask of the drawing
  const rate = useRef(speed)
  rate.current = speed
  const layers = useRef(show)
  layers.current = show
  const openIn = useRef(opens)
  openIn.current = opens

  useEffect(() => {
    const ctx = canvas.current.getContext('2d', { alpha: false })
    let { view, time, live } = start
    let size = { w: 0, h: 0 }
    let frame = null, frameAt = null
    let meta = null, tints = null, bounds = null, names = {}, lines = [], constellations = [], milky = []
    let targets = [], objects = [], starNames = [], spectra = [], doubles = [], variables = []
    let bodies = [], bodiesAt = null
    let isPlaying = false, playedAt = 0, owed = 0
    let queued = 0, reporting = 0, saving = 0, hovering = 0, gone = false
    let address = window.location.hash
    // What was last drawn: the camera, star layers, their limit and the rest.
    let drawnAs = null
    // What the pop-up is about: one chosen with a click, or one under the mouse.
    let pinned = null, hovered = null, following = false
    const files = new Map(), asked = new Set(), details = new Map(), cache = new Map()

    const redraw = () => { if (!queued && !gone) queued = requestAnimationFrame(render) }
    const failed = () => { if (!gone) setError('The sky data could not be loaded. Check the connection and reload.') }
    const want = (name) => {
      if (asked.has(name)) return
      asked.add(name)
      loadSkyStars(name, meta).then((stars) => { files.set(name, stars); redraw() })
        .catch(() => { asked.delete(name); failed() })
    }
    const kept = (key, make) => {
      if (!cache.has(key)) cache.set(key, make())
      return cache.get(key)
    }

    // Where a thing is now: the Sun, Moon and planets move against the stars.
    const vectorOf = (item) => (item.kind === 'body' ? bodies.find((b) => b.name === item.key)?.at ?? item.at : item.at)
    const sunHeight = () => (where && bodies.length ? Math.asin(toLocal(frame, bodies[0].at)[2]) * DEGREES : null)

    // Looks up a star's numbers, distance and type in its tile, once.
    function starDetails(item) {
      if (details.has(item.key)) return details.get(item.key)
      details.set(item.key, null)
      const { ra, dec } = raDec(item.at)
      // A star by a tile's edge may be filed in the next one.
      const near = meta ? tilesFor(meta, ra, dec, 0.05) : []
      Promise.all(near.map(async (name) => ({ stars: await loadSkyStars(name, meta), info: await loadInfo(name, meta) }))).then((tiles) => {
        let found = null, best = 0.02
        for (const { stars, info } of tiles) {
          for (let i = 0; i < stars.mag.length; i++) {
            if (Math.abs(stars.mag[i] - item.mag) > 0.03) continue
            const d = apart(stars.xyz.subarray(3 * i, 3 * i + 3), item.at)
            if (d < best) [found, best] = [info(i), d]
          }
        }
        details.set(item.key, found)
        refresh()
      }).catch(() => details.delete(item.key))
      return null
    }

    // What a pop-up offers to open. A star is in no catalogue the other pages
    // know, and the Sun is nobody's target.
    function actionsFor(item, name) {
      if (item.kind === 'star' || item.key === 'Sun') return []
      const page = item.kind === 'body' ? 'visual' : openIn.current // no planets on Imaging Targets
      const acts = [{ label: `Open in Targets (${targetPage(page).label})`, href: targetAddress(page, name, time), primary: true }]
      // The Moon needs no chart, and only the planets among the bodies have one.
      if (item.kind === 'object' || PLANETS.includes(name)) acts.push({ label: 'Star charts ↗', href: chartAddress(name, time), blank: true })
      return acts
    }

    // The words of the pop-up about a thing.
    function cardFor(item) {
      const at = vectorOf(item)
      const { ra, dec } = raDec(at)
      const place = where ? azAlt(toLocal(frame, at)) : null
      const id = bounds && constellationAt(bounds, ra, dec)
      const constellation = id ? names[id] || id : ''
      if (item.kind === 'body') {
        const body = bodies.find((b) => b.name === item.key)
        const events = where ? kept(`events ${item.key} ${Math.floor(time / 60000)}`, () => riseSet(where, item.key, time)) : []
        return { ...bodyCard({ body, constellation, place, events }), actions: actionsFor(item, item.key) }
      }
      if (item.kind === 'object') {
        const object = item.item
        const best = where ? kept(`best ${object.name} ${nightOf(time)}`, () => {
          const when = bestTime(where, time, ra, dec)
          return { time: when, alt: altAz(where, when, ra, dec).alt }
        }) : null
        return {
          ...objectCard({ object, constellation, place, best, pages: kept(`pages ${object.name}`, () => scorers(object.target, targets)) }),
          actions: actionsFor(item, addressName(object.target)),
        }
      }
      const { mag, colour } = item.item
      const same = (row, close) => Math.abs(row[2] - mag) < close && apart(j2000(row[0], row[1]), at) < 0.02
      const info = starDetails(item)
      const known = starNames.find((n) => Math.abs(n.mag - mag) < 0.15 && apart(n.at, at) < 0.02)
      return starCard({
        // The names file has the magnitude to more figures than the star files.
        named: known?.row, mag: known?.mag ?? mag,
        info, spectrum: info ? spectra[info.spectrum] : '', colour: meta ? colourOf(colour, meta) : null, constellation, place,
        double: doubles.find((row) => same(row, 0.6)),
        variable: variables.find(([a, d, high, low]) => mag > high - 0.3 && mag < low + 0.3 && apart(j2000(a, d), at) < 0.02),
      })
    }

    // Brings the pop-up up to date.
    function refresh() {
      if (gone) return
      const item = pinned || hovered
      setCard(item ? { ...cardFor(item), pinned: Boolean(pinned), following } : null)
    }
    // Puts the pop-up beside its object, inside the chart. On a narrow screen it
    // is a panel at whichever end the object is not.
    function place() {
      const element = cardBox.current, item = pinned || hovered
      if (!element || !item || !drawnAs) return
      const mark = drawnAs.marks.find((m) => m.kind === item.kind && m.key === item.key)
      const at = mark ? [mark.x, mark.y] : toScreen(drawnAs.cam, toLocal(frame, vectorOf(item)))
      if (window.matchMedia('(max-width: 760px)').matches) {
        element.dataset.end = at && at[1] > size.h / 2 ? 'top' : 'bottom'
        element.style.transform = ''
        element.style.visibility = ''
        return
      }
      element.style.visibility = at ? '' : 'hidden'
      if (!at) return
      const gap = Math.min(mark?.r ?? 4, 60) + 14
      const { offsetWidth: w, offsetHeight: h } = element
      const x = at[0] + gap + w > size.w - 6 ? at[0] - gap - w : at[0] + gap
      element.style.transform = `translate(${Math.max(6, Math.min(size.w - w - 6, x))}px, ${Math.max(6, Math.min(size.h - h - 6, at[1] - 28))}px)`
    }

    // The words and boxes follow a little behind, to keep the drawing smooth.
    const report = () => {
      if (reporting) return
      reporting = setTimeout(() => {
        reporting = 0
        if (!size.w || !drawnAs) return
        setShown({ time, live, text: describe({ view, size, where, frame, bounds, names, limit: drawnAs.limit, sunAlt: sunHeight(), lit: layers.current.daylight }) })
        if (pinned || hovered) refresh()
      }, 120)
    }
    // The address is written at most once a second: Safari refuses much more.
    const save = () => {
      if (saving) return
      saving = setTimeout(() => {
        saving = 0
        if (gone || !window.location.hash.startsWith('#/sky')) return
        const given = new URLSearchParams({ az: view.az.toFixed(2), alt: view.alt.toFixed(2), w: view.width.toPrecision(4) })
        if (!live) given.set('t', Math.round(time))
        address = `#/sky?${given}`
        window.history.replaceState(window.history.state, '', address)
      }, 1000)
    }

    function advance(now) {
      const seconds = Math.min(0.25, (now - playedAt) / 1000)
      playedAt = now
      const a = SPEEDS.find(([key]) => key === rate.current)[2]
      if (a < DAY) time += seconds * a * 1000
      else {
        owed += seconds * a
        for (; owed >= DAY; owed -= DAY) time = moved(time, 'day', 1)
      }
      if (time >= LAST) { time = LAST; play(false) }
    }

    function render(now) {
      queued = 0
      if (!size.w) return
      const began = performance.now()
      if (isPlaying) advance(now)
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      const wide = Math.round(size.w * ratio), high = Math.round(size.h * ratio)
      if (canvas.current.width !== wide || canvas.current.height !== high) {
        canvas.current.width = wide
        canvas.current.height = high
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      if (frameAt !== time) { frame = skyFrame(where, time); frameAt = time }
      if (bodiesAt !== time) { bodies = skyBodies(where, time); bodiesAt = time }
      if (following && pinned) view = { ...view, ...azAlt(toLocal(frame, vectorOf(pinned))) }
      const cam = camera(view, size)
      const sunAlt = sunHeight()
      const light = sunAlt !== null && layers.current.daylight ? daylight(sunAlt) : null
      const zoomLimit = starLimit(view.width, size)
      const limit = light ? Math.min(zoomLimit, light.cap) : zoomLimit
      let stars = []
      if (meta) {
        const centre = raDec(toJ2000(frame, fromScreen(cam, cam.cx, cam.cy)))
        const tiles = detailTiles(meta, limit, centre.ra, centre.dec, cornerRadius(cam))
        tiles.forEach(want)
        stars = starLayers(meta, tiles, (name) => files.has(name)).map(({ name, above }) => ({ ...files.get(name), above }))
      }
      const covered = [...box.current.querySelectorAll('.sky-over')]
        .map((e) => [e.offsetLeft, e.offsetTop, e.offsetLeft + e.offsetWidth, e.offsetTop + e.offsetHeight])
      const item = pinned || hovered
      const { stars: count, marks } = drawSky(ctx, {
        cam, frame, alt: view.alt, files: stars, limit, zoomLimit, tints, sky: light, lines, constellations, starNames, objects, bodies, milky,
        width: view.width, show: layers.current, ground: Boolean(where), covered,
        picked: item && { kind: item.kind, key: item.key, at: vectorOf(item) },
      })
      drawnAs = { cam, files: stars, limit, marks }
      place()
      // For checking speed from the browser's console.
      canvas.current.dataset.stars = count
      canvas.current.dataset.marks = marks.length
      canvas.current.dataset.ms = (performance.now() - began).toFixed(1)
      report()
      if (isPlaying) redraw()
    }

    // The thing under a point of the chart, if any.
    function thingAt(x, y) {
      if (!drawnAs) return null
      const found = pick(x, y, { ...drawnAs, frame, ground: Boolean(where) })
      if (!found) return null
      const key = found.kind === 'star' ? `star ${found.item.at.map((v) => v.toFixed(6))}` : found.key
      return { kind: found.kind, key, at: found.item.at, item: found.item }
    }
    function choose(item) {
      pinned = item
      hovered = null
      following = false
      refresh()
      redraw()
    }
    function point(item) {
      canvas.current.classList.toggle('pointing', Boolean(item))
      // While one is chosen its pop-up stays, so that its button can be reached.
      if (pinned || item?.key === hovered?.key) return
      hovered = item
      refresh()
      redraw()
    }
    function hover(x, y) {
      cancelAnimationFrame(hovering)
      hovering = requestAnimationFrame(() => point(thingAt(x, y)))
    }
    function leave() {
      cancelAnimationFrame(hovering)
      point(null)
    }

    const change = (next) => { view = next; redraw(); save() }
    const input = attachInput(canvas.current, {
      get: () => ({ view, size }),
      set: change,
      tap: (x, y) => choose(thingAt(x, y)),
      hover,
      leave,
      // Dragging away ends Follow.
      drag: () => {
        cancelAnimationFrame(hovering)
        hovered = null
        following = false
        refresh()
      },
    })
    const escape = (e) => { if (e.key === 'Escape' && (pinned || hovered)) choose(null) }
    window.addEventListener('keydown', escape)
    // A bookmark or a link opened while already here. (Our own saving of the
    // address does not count as a change of it.)
    const moveTo = () => {
      if (!window.location.hash.startsWith('#/sky?')) return
      address = window.location.hash
      const given = fromAddress(where)
      input.stop()
      view = given.view
      following = false
      play(false)
      setTime(given.time, given.live)
    }
    window.addEventListener('hashchange', moveTo)
    const unfollow = () => {
      if (!following) return
      following = false
      refresh()
    }

    function setTime(ms, isLive = false) {
      time = inRange(ms)
      live = isLive
      owed = 0
      redraw()
      report()
      save()
    }
    function play(on) {
      isPlaying = on
      playedAt = performance.now()
      owed = 0
      if (on) live = false
      setPlaying(on)
      redraw()
      save()
    }

    // What "Go to" offers for what is typed: planets, stars, constellations and
    // deep-sky objects.
    function search(text) {
      const q = text.trim().toLowerCase()
      if (!q) return []
      const begins = (name) => name.toLowerCase().startsWith(q)
      const found = [
        ...bodies.filter((b) => begins(b.name)).map((b) => ({
          key: b.name, label: b.name, note: b.name === 'Sun' || b.name === 'Moon' ? '' : 'Planet',
          width: b.name === 'Moon' ? 8 : 20, thing: { kind: 'body', key: b.name, at: b.at, item: b },
        })),
        ...starNames.filter((n) => n.proper && begins(n.proper)).sort((a, b) => a.mag - b.mag).slice(0, 4).map((n) => ({
          key: `star ${n.proper}`, label: n.proper, note: `Star · magnitude ${n.mag.toFixed(1)}`, width: n.mag <= 6 ? 30 : n.mag <= 8 ? 15 : 8, star: n,
        })),
        ...Object.entries(names).filter(([, name]) => begins(name)).slice(0, 3).map(([id, name]) => ({
          key: `con ${id}`, label: name, note: 'Constellation', width: 55, at: constellations.find((c) => c.id === id)?.at,
        })).filter((c) => c.at),
      ]
      const drawable = new Map(objects.map((o) => [o.name, o]))
      for (const target of matchTargets(text, targets, 8)) {
        const o = drawable.get(target.name)
        if (o) {
          found.push({
            key: o.name, label: o.target.label, note: [o.target.type, o.target.constellation].filter(Boolean).join(' · '),
            width: o.size ? Math.min(25, Math.max(6, (o.size / 60) * 8)) : 6, thing: { kind: 'object', key: o.name, at: o.at, item: o },
          })
        }
      }
      return found.slice(0, 8)
    }
    // Looks at what was chosen from the search, and opens its pop-up.
    function goTo({ width, thing, star, at }) {
      input.stop()
      // The star file's own entry for a named star, for its colour.
      let item = thing
      if (star) {
        let colour
        for (const name of ['bright', 'mid']) {
          const file = files.get(name)
          for (let i = 0; file && colour === undefined && i < file.mag.length; i++) {
            if (Math.abs(file.mag[i] - star.mag) < 0.06 && apart(file.xyz.subarray(3 * i, 3 * i + 3), star.at) < 0.02) colour = file.colour[i]
          }
        }
        item = { kind: 'star', key: `star ${star.at.map((v) => v.toFixed(6))}`, at: star.at, item: { at: star.at, mag: star.mag, colour } }
      }
      const to = item ? vectorOf(item) : at
      view = { ...azAlt(toLocal(frame, to)), width }
      choose(item || null)
      redraw()
      save()
    }

    sky.current = {
      play: () => play(!isPlaying),
      now: () => { play(false); setTime(Date.now(), true) },
      step: (unit, n) => setTime(moved(time, unit, n)),
      date: (text) => {
        const [y, m, d] = text.split('-').map(Number)
        if (!(y >= 1900 && y <= 2100)) return
        const next = new Date(time)
        next.setFullYear(y, m - 1, d)
        setTime(next.getTime())
      },
      clock: (text) => {
        const [h, m] = text.split(':').map(Number)
        if (!(h >= 0 && m >= 0)) return
        const next = new Date(time)
        next.setHours(h, m, 0, 0)
        setTime(next.getTime())
      },
      zoomBy: input.zoomBy,
      whole: () => { input.stop(); unfollow(); change(wholeSky(size)) },
      face: (az) => { input.stop(); unfollow(); change({ az, alt: 20, width: Math.min(view.width, 110) }) },
      search,
      goTo,
      follow: () => { following = !following; refresh(); redraw() },
      close: () => choose(null),
      refresh,
      redraw,
      place,
    }

    const watch = new ResizeObserver(([entry]) => {
      size = { w: entry.contentRect.width, h: entry.contentRect.height }
      redraw()
    })
    watch.observe(box.current)
    // Showing the present: keep up with it.
    const clock = setInterval(() => { if (live && !isPlaying) setTime(Date.now(), true) }, 10000)

    // Each part appears as it arrives.
    const load = (promise, take) => promise.then((given) => {
      if (gone) return
      take(given)
      redraw()
    }).catch(failed)
    load(loadMeta(), (given) => {
      meta = given
      tints = tintTable(meta)
      // The small file of bright stars shows first; the fuller one follows.
      want('bright')
      want('mid')
    })
    load(loadConstellations(), (given) => {
      bounds = given.bounds
      names = given.names
      lines = lineVectors(given.lines)
      constellations = namePoints(given.bounds, given.names)
    })
    load(Promise.all([loadNames(), loadFaintNames()]), (lists) => {
      starNames = lists.flat().map((row) => {
        const [ra, dec, mag, proper, bayer, flam] = row
        return { row, at: j2000(ra, dec), mag, proper, bayer: bayer ? greek(bayer) : '', flam }
      })
    })
    load(getTargets(), (given) => {
      targets = given
      objects = skyObjects(targets)
    })
    load(loadMilkyWay(), (given) => { milky = milkyVectors(given) })
    load(Promise.all([loadSpectra(), loadDoubles(), loadVariables()]), (given) => {
      ;[spectra, doubles, variables] = given
      refresh()
    })

    return () => {
      left = { address, view, time, live }
      gone = true
      cancelAnimationFrame(queued)
      cancelAnimationFrame(hovering)
      clearTimeout(reporting)
      clearTimeout(saving)
      clearInterval(clock)
      window.removeEventListener('keydown', escape)
      window.removeEventListener('hashchange', moveTo)
      watch.disconnect()
      input.detach()
    }
  }, [start, where])

  // A new or changed pop-up is put in its place before it is seen.
  useLayoutEffect(() => { sky.current?.place() }, [card])

  function switchOpens(page) {
    setOpens(page)
    openIn.current = page
    setOpensPage(page)
    sky.current.refresh() // the open button now names the other page
  }

  function switchLayers(next) {
    setShow(next)
    layers.current = next
    localStorage.setItem(SHOW_KEY, JSON.stringify(next))
    sky.current.redraw()
  }

  const now = new Date(shown.time)
  return (
    <div className="sky-page">
      <header className="astro-hd">
        <h1>Sky Explorer</h1>
        <span className="astro-sum">
          {where ? <>{where.lat}°, {where.lon}° · <a href="#/setup">change</a></>
            : <>Showing north up. <a href="#/setup">Add your location</a> to see your horizon.</>}
        </span>
        <div className="sky-find">
          <GoTo search={(text) => sky.current.search(text)} onPick={(item) => sky.current.goTo(item)} />
          <OpensSwitch page={opens} onChange={switchOpens} />
          <ShowMenu options={LAYERS} shown={show} onChange={switchLayers} />
        </div>
      </header>

      <div className="sky-bar">
        <div className="sky-group">
          <Box type="date" label="Date" min="1900-01-01" max="2100-12-31" value={dateText(now)} onPick={(v) => v && sky.current.date(v)} />
          <Box type="time" label="Time" value={timeText(now)} onPick={(v) => v && sky.current.clock(v)} />
          <button className={shown.live ? 'on' : ''} aria-pressed={shown.live} onClick={() => sky.current.now()}>Now</button>
        </div>
        <div className="seg" role="group" aria-label="Move through time">
          {STEPS.map(([unit, n]) => (
            <button key={`${unit}${n}`} onClick={() => sky.current.step(unit, n)}>{n < 0 ? '−' : '+'}{unit}</button>
          ))}
        </div>
        <div className="sky-group">
          <button className="primary sky-play" aria-pressed={playing} onClick={() => sky.current.play()}>{playing ? 'Pause' : 'Play'}</button>
          <select aria-label="Speed of Play" value={speed} onChange={(e) => setSpeed(e.target.value)}>
            {SPEEDS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
      </div>

      {error && <div className="error">{error}</div>}
      <div className="sky-view" ref={box}>
        <canvas ref={canvas} role="img" aria-label="The sky. Drag to look around, scroll or pinch to zoom, click to see what something is." />
        {card && <SkyCard card={card} box={cardBox} onClose={() => sky.current.close()} onFollow={() => sky.current.follow()} />}
        {where && (
          <div className="sky-over sky-face" role="group" aria-label="Face">
            {DIRECTIONS.map(([text, az]) => <button key={text} onClick={() => sky.current.face(az)}>{text}</button>)}
          </div>
        )}
        <div className="sky-over sky-zoom" role="group" aria-label="Zoom">
          <button aria-label="Zoom in" onClick={() => sky.current.zoomBy(1 / 1.6)}>+</button>
          <button aria-label="Zoom out" onClick={() => sky.current.zoomBy(1.6)}>−</button>
          <button onClick={() => sky.current.whole()}>Whole sky</button>
        </div>
      </div>
      <p className="sky-status">{shown.text}</p>

      <footer className="astro-ft">
        Stars: <a href="https://github.com/astronexus/ATHYG-Database">AT-HYG v3.2</a> (CC BY-SA 4.0).{' '}
        Deep sky: <a href="https://github.com/mattiaverga/OpenNGC">OpenNGC</a> by Mattia Verga (CC BY-SA 4.0).{' '}
        Constellations and Milky Way: <a href="https://github.com/ofrohn/d3-celestial">d3-celestial</a> by Olaf Frohn (BSD-3).{' '}
        Double stars: <a href="https://www.astro.gsu.edu/wds/">Washington Double Star Catalog</a>. Variable stars: GCVS, Samus et al. 2017.
      </footer>
    </div>
  )
}
