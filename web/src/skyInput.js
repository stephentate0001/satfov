// Mouse, trackpad and touch for the Sky Explorer: drag to look around, wheel or
// pinch to zoom, click or tap to choose. get() gives {view, size}; set(view) takes
// the new view. Also told, if given: tap(x, y), hover(x, y) with a mouse,
// leave() when it goes off the chart, and drag() when a drag begins.
import { camera, fromScreen, keepUnder, MIN_WIDTH, widestView, zoomAt } from './skyView.js'

// A press becomes a drag after this many pixels, so that a click stays a click.
const DRAG = 4
// Zoom for each pixel of wheel, and of a trackpad pinch sent as a wheel.
const WHEEL = 0.0016, PINCH = 0.01
const EASE = 60 // milliseconds: a wheel step settles in about 0.2 s

export function attachInput(canvas, { get, set, tap, hover, leave, drag: dragging }) {
  const pointers = new Map()
  let several = false // more than one finger since the first went down
  let drag = null // {held, x, y, moving}
  let pinch = null // {held, distance, width}
  let gesture = null // Safari's trackpad pinch: {x, y, width}
  let ease = null // {x, y, width, frame}

  const at = (e) => {
    const box = canvas.getBoundingClientRect()
    return [e.clientX - box.left, e.clientY - box.top]
  }
  const hold = (x, y) => {
    const { view, size } = get()
    return fromScreen(camera(view, size), x, y)
  }
  const within = (width) => Math.min(widestView(get().size), Math.max(MIN_WIDTH, width))
  const zoomTo = (x, y, width) => {
    const { view, size } = get()
    set(zoomAt(view, size, x, y, width))
  }
  const middle = () => {
    const [a, b] = [...pointers.values()]
    return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, distance: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 }
  }

  function stopEase() {
    if (ease) cancelAnimationFrame(ease.frame)
    ease = null
  }
  // Glides to a width, keeping what is under (x, y) there.
  function easeTo(x, y, width) {
    const running = ease
    ease = { x, y, width: within(width), frame: running?.frame }
    if (running) return
    let last = performance.now()
    const step = (now) => {
      const { view } = get()
      const part = 1 - Math.exp(-Math.max(1, now - last) / EASE)
      last = now
      const done = Math.abs(Math.log(ease.width / view.width)) < 0.005
      zoomTo(ease.x, ease.y, done ? ease.width : view.width * (ease.width / view.width) ** part)
      if (done) ease = null
      else ease.frame = requestAnimationFrame(step)
    }
    ease.frame = requestAnimationFrame(step)
  }

  // Takes hold of the sky again whenever a finger is put down or lifted.
  function takeHold(moving) {
    drag = pinch = null
    if (pointers.size >= 2) {
      const m = middle()
      pinch = { held: hold(m.x, m.y), distance: m.distance, width: get().view.width }
    } else if (pointers.size === 1) {
      const [[x, y]] = pointers.values()
      drag = { held: hold(x, y), x, y, moving }
    }
    canvas.classList.toggle('dragging', Boolean(drag?.moving))
  }

  function down(e) {
    if (e.button > 0) return
    stopEase()
    try { canvas.setPointerCapture(e.pointerId) } catch { /* already gone */ }
    several = pointers.size > 0
    pointers.set(e.pointerId, at(e))
    takeHold(false)
  }
  function move(e) {
    if (!pointers.has(e.pointerId)) {
      if (!pointers.size && e.pointerType !== 'touch') hover?.(...at(e))
      return
    }
    pointers.set(e.pointerId, at(e))
    const { view, size } = get()
    if (pinch) {
      const m = middle()
      set(keepUnder({ ...view, width: within((pinch.width * pinch.distance) / m.distance) }, size, pinch.held, m.x, m.y))
    } else if (drag) {
      const [x, y] = pointers.get(e.pointerId)
      if (!drag.moving) {
        if (Math.hypot(x - drag.x, y - drag.y) < DRAG) return
        drag.moving = true
        dragging?.()
      }
      canvas.classList.add('dragging')
      set(keepUnder(view, size, drag.held, x, y))
    }
  }
  function up(e) {
    // A press lifted again without moving is a click or a tap.
    const tapped = e.type === 'pointerup' && pointers.size === 1 && pointers.has(e.pointerId) && drag && !drag.moving && !several
    if (pointers.delete(e.pointerId)) takeHold(true)
    if (!pointers.size) canvas.classList.remove('dragging')
    if (tapped) tap?.(...at(e))
  }
  function out(e) {
    if (e.pointerType !== 'touch') leave?.()
  }

  function wheel(e) {
    e.preventDefault()
    if (gesture) return
    const [x, y] = at(e)
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1)
    const from = ease ? ease.width : get().view.width
    // Chrome and Firefox send a pinch as a wheel with Ctrl held.
    if (e.ctrlKey) zoomTo(x, y, within(get().view.width * Math.exp(delta * PINCH)))
    else easeTo(x, y, from * Math.exp(delta * WHEEL))
  }
  // Safari sends gesture events instead. On a phone they come with the touches,
  // which are handled above.
  function gestureStart(e) {
    e.preventDefault()
    if (pointers.size) return
    stopEase()
    const [x, y] = at(e)
    gesture = { x, y, width: get().view.width }
  }
  function gestureChange(e) {
    e.preventDefault()
    if (gesture && !pointers.size) zoomTo(gesture.x, gesture.y, within(gesture.width / e.scale))
  }
  function gestureEnd(e) {
    e.preventDefault()
    gesture = null
  }

  const listeners = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['pointerleave', out],
    ['wheel', wheel], ['gesturestart', gestureStart], ['gesturechange', gestureChange], ['gestureend', gestureEnd]]
  listeners.forEach(([name, handler]) => canvas.addEventListener(name, handler, { passive: false }))

  return {
    // For the + and − buttons: zooms about the middle.
    zoomBy(factor) {
      const { view, size } = get()
      easeTo(size.w / 2, size.h / 2, (ease ? ease.width : view.width) * factor)
    },
    stop: stopEase,
    detach() {
      stopEase()
      listeners.forEach(([name, handler]) => canvas.removeEventListener(name, handler))
    },
  }
}
