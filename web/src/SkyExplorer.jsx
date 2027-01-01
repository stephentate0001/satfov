// The Sky Explorer: the sky from your location at any date and time, dragged
// and zoomed. The drawing is kept outside React, which only holds the controls.
import { useEffect, useRef, useState } from 'react'
import { detailTiles, loadConstellations, loadMeta, loadSkyStars, starLayers } from './chartData'
import { constellationAt, formatDec, formatRa } from './chartProjection'
import { compass, planetAt } from './chartSky'
import { loadSettings } from './settings'
import { starLimit } from './skyDetail'
import { drawSky, lineVectors, namePoints } from './skyDraw'
import { attachInput } from './skyInput'
import { camera, cornerRadius, fromScreen, MAX_WIDTH, MIN_WIDTH, raDec, skyFrame, toJ2000, wholeSky } from './skyView'

const FIRST = new Date(1900, 0, 1).getTime()
const LAST = new Date(2100, 11, 31, 23, 59).getTime()
const inRange = (ms) => Math.min(LAST, Math.max(FIRST, ms))
const DAY = 86400
// [key, label, seconds of sky a second]. From a day up it steps whole days, so
// the clock time stays put and the seasons turn.
const SPEEDS = [['minutes', '10 min a second', 600], ['hour', '1 hour a second', 3600], ['day', '1 day a second', DAY], ['week', '1 week a second', 7 * DAY]]
const STEPS = [['month', -1], ['day', -1], ['hour', -1], ['hour', 1], ['day', 1], ['month', 1]]
const DIRECTIONS = [['N', 0], ['E', 90], ['S', 180], ['W', 270]]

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
function describe({ view, size, where, frame, bounds, names }) {
  const cam = camera(view, size)
  const { ra, dec } = raDec(toJ2000(frame, fromScreen(cam, cam.cx, cam.cy)))
  const parts = !where ? [`RA ${formatRa(ra)}`, `Dec ${formatDec(dec)}`]
    : Math.abs(view.alt) > 89 ? [view.alt > 0 ? 'Looking straight up' : 'Looking straight down']
    : [`Facing ${compass(view.az)}`, `${Math.abs(view.alt).toFixed(0)}° ${view.alt < 0 ? 'down' : 'up'}`]
  parts.push(view.width > 180 ? 'whole sky' : `${view.width.toFixed(view.width < 10 ? 1 : 0)}° across`)
  parts.push(`stars to magnitude ${starLimit(view.width, size).toFixed(1)}`)
  const id = bounds && constellationAt(bounds, ra, dec)
  if (id) parts.push(`centre in ${names[id] || id}`)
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
  const canvas = useRef(null)
  const box = useRef(null)
  const sky = useRef(null) // what the controls can ask of the drawing
  const rate = useRef(speed)
  rate.current = speed

  useEffect(() => {
    const ctx = canvas.current.getContext('2d', { alpha: false })
    let { view, time, live } = start
    let size = { w: 0, h: 0 }
    let frame = null, frameAt = null
    let meta = null, bounds = null, names = {}, lines = [], labels = []
    let isPlaying = false, playedAt = 0, owed = 0
    let queued = 0, reporting = 0, saving = 0, gone = false
    let address = window.location.hash
    const files = new Map(), asked = new Set()

    const redraw = () => { if (!queued && !gone) queued = requestAnimationFrame(render) }
    const failed = () => { if (!gone) setError('The star data could not be loaded. Check the connection and reload.') }
    const want = (name) => {
      if (asked.has(name)) return
      asked.add(name)
      loadSkyStars(name, meta).then((stars) => { files.set(name, stars); redraw() })
        .catch(() => { asked.delete(name); failed() })
    }

    // The words and boxes follow a little behind, to keep the drawing smooth.
    const report = () => {
      if (reporting) return
      reporting = setTimeout(() => {
        reporting = 0
        if (size.w) setShown({ time, live, text: describe({ view, size, where, frame, bounds, names }) })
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
      const cam = camera(view, size)
      const limit = starLimit(view.width, size)
      let layers = []
      if (meta) {
        const centre = raDec(toJ2000(frame, fromScreen(cam, cam.cx, cam.cy)))
        const tiles = detailTiles(meta, limit, centre.ra, centre.dec, cornerRadius(cam))
        tiles.forEach(want)
        layers = starLayers(meta, tiles, (name) => files.has(name)).map(({ name, above }) => ({ ...files.get(name), above }))
      }
      const covered = [...box.current.querySelectorAll('.sky-over')]
        .map((e) => [e.offsetLeft, e.offsetTop, e.offsetLeft + e.offsetWidth, e.offsetTop + e.offsetHeight])
      const drawn = drawSky(ctx, { covered, cam, frame, alt: view.alt, files: layers, limit, lines, labels: view.width >= 15 ? labels : [], ground: Boolean(where) })
      // For checking speed from the browser's console.
      canvas.current.dataset.stars = drawn
      canvas.current.dataset.ms = (performance.now() - began).toFixed(1)
      report()
      if (isPlaying) redraw()
    }

    const change = (next) => { view = next; redraw(); save() }
    const input = attachInput(canvas.current, { get: () => ({ view, size }), set: change })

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
      whole: () => { input.stop(); change(wholeSky(size)) },
      face: (az) => { input.stop(); change({ az, alt: 20, width: Math.min(view.width, 110) }) },
    }

    const watch = new ResizeObserver(([entry]) => {
      size = { w: entry.contentRect.width, h: entry.contentRect.height }
      redraw()
    })
    watch.observe(box.current)
    // Showing the present: keep up with it.
    const clock = setInterval(() => { if (live && !isPlaying) setTime(Date.now(), true) }, 10000)

    loadMeta().then((given) => {
      meta = given
      // The small file of bright stars shows first; the fuller one follows.
      want('bright')
      want('mid')
      redraw()
    }).catch(failed)
    loadConstellations().then((given) => {
      bounds = given.bounds
      names = given.names
      lines = lineVectors(given.lines)
      labels = namePoints(given.bounds, given.names)
      redraw()
    }).catch(failed)

    return () => {
      left = { address, view, time, live }
      gone = true
      cancelAnimationFrame(queued)
      clearTimeout(reporting)
      clearTimeout(saving)
      clearInterval(clock)
      watch.disconnect()
      input.detach()
    }
  }, [start, where])

  const now = new Date(shown.time)
  return (
    <div className="sky-page">
      <header className="astro-hd">
        <h1>Sky Explorer</h1>
        <span className="astro-sum">
          {where ? <>{where.lat}°, {where.lon}° · <a href="#/">change</a></>
            : <>Showing north up. <a href="#/">Add your location</a> to see your horizon.</>}
        </span>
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
        <canvas ref={canvas} role="img" aria-label="The sky. Drag to look around, scroll or pinch to zoom." />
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
        Constellations: <a href="https://github.com/ofrohn/d3-celestial">d3-celestial</a> by Olaf Frohn (BSD-3).
      </footer>
    </div>
  )
}
