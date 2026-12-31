// What each of the three charts shows: its width, depth and which way up.
import { limitingMagnitude, optics } from './contrast.js'
import { entryFor } from './planner.js'
import { missingVisual, rankVisual, telescope } from './visualPlanner.js'

export const FRAME_WIDTH = 186 // mm of chart across the page

// turn: degrees the view is turned from the way the naked eye sees it.
export const FINDERS = {
  reddot: { turn: 0, text: 'red-dot or Telrad finder' },
  raci: { turn: 0, text: 'right-angle correct-image finder' },
  straight: { turn: 180, text: 'straight-through finder' },
}
export const SCOPES = {
  reflector: { turn: 180, mirror: false, text: 'reflector' },
  diagonal: { turn: 0, mirror: true, text: 'telescope with a star diagonal (mirrored)' },
  upright: { turn: 0, mirror: false, text: 'upright telescope view' },
}

// The radius of sky that reaches the corners of a chart.
const reach = (width, height) => Math.hypot(width / 2, (width * height) / FRAME_WIDTH / 2) + 0.5
const spec = (id, title, options) => {
  const height = options.height || 211
  return { id, title, ...options, height, radius: reach(options.width, height) }
}

// zenithAngle: the position angle of the zenith from the target, or null when the
// location is unknown, which leaves north up. eyepiece: from eyepieceFor, or null.
export function chartSpecs({ setup, use, zenithAngle, eyepiece, frame }) {
  const finder = FINDERS[setup.finderType] || FINDERS.raci
  const scope = SCOPES[setup.telescopeView] || SCOPES.reflector
  const known = zenithAngle !== null
  const up = known ? zenithAngle : 0
  const third = use === 'imaging' && frame
    ? spec('camera', 'Camera frame', { height: 184, width: Math.max(2, 1.5 * Math.max(frame.width_deg, frame.height_deg)), limit: 11,
      up: 0, view: 'north up, east left', frame, angle: Number(setup.angle_deg) || 0 })
    : spec('eyepiece', 'Eyepiece', { height: 184, width: Math.max(2, 1.25 * (eyepiece?.trueField || 0)),
      limit: Math.min(11, Math.round((eyepiece?.limit ?? 11) * 10) / 10), up: up + scope.turn, mirror: scope.mirror, eyepiece,
      view: known ? `as seen in your ${scope.text}` : `turned for your ${scope.text}` })
  return [
    spec('wide', 'Where to look', { width: 50, limit: 5.5, up, view: known ? 'as the sky looks, zenith up' : 'north up, east left' }),
    spec('finder', 'Finder', { width: 12, limit: 8.5, up: up + finder.turn, finderField: Number(setup.finderField) || 6,
      view: known ? `as seen in your ${finder.text}` : `turned for your ${finder.text}` }),
    third,
  ]
}

// The eyepiece to chart: the one the visual planner picks for that night, else
// the widest. Null when the telescope is not set up.
export function eyepieceFor({ target, targets, setup, sqm, samples }) {
  if (missingVisual(setup)) return null
  const scope = telescope(setup)
  if (samples) {
    const options = { samples, targets, sqm, setup, minAlt: 0, window: {} }
    const entry = target.type === 'planet' ? { name: target.name } : entryFor(target, targets)
    const found = entry && (rankVisual(options).find((r) => r.name === entry.name) ||
      (target.type !== 'planet' && rankVisual({ ...options, entries: [entry] })[0]))
    if (found) {
      const { eyepiece, power, trueField, limit, filter, difficulty } = found.best
      return { focal: eyepiece.focal, power, trueField, limit, filter, difficulty, note: found.note }
    }
  }
  const widest = scope.eyepieces.reduce((a, b) => (b.focal > a.focal ? b : a))
  const view = optics({ aperture: scope.aperture, focal: scope.focal, eyepiece: widest.focal, pupil: scope.pupil })
  return { focal: widest.focal, power: view.power, trueField: widest.afov / view.power,
    limit: limitingMagnitude({ sky: sqm, view, field: scope.field }) }
}
