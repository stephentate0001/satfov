// What joins the Sky Explorer to the page that plans a target: which way of
// observing it opens in, and the address that arrives there on the right night.
import { nightOf } from './chartSky.js'

export const TARGETS_HASH = '#/targets'
// The two ways of observing the one Targets page plans for.
export const TARGET_MODES = [['imaging', 'Imaging', 'the camera list'], ['visual', 'Visual', 'the eyepiece list']]
const BY_KEY = new Map(TARGET_MODES.map(([key, label, list]) => [key, { key, label, list }]))
export const targetPage = (key) => BY_KEY.get(key) || BY_KEY.get('visual')
export const otherMode = (key) => (targetPage(key).key === 'imaging' ? 'visual' : 'imaging')

// One setting, shared by the Targets page and the Sky Explorer's switch, so the
// two can never disagree. The older pair of keys is read once and carried over.
const MODE = 'satfov-target-mode'
// A private window can refuse storage, and the sky must still work.
const read = (key) => { try { return localStorage.getItem(key) } catch { return null } }
const write = (key, value) => { try { localStorage.setItem(key, value) } catch { /* nothing to remember with */ } }

// Which way of observing a pop-up opens in, and the Targets page starts in.
export const opensPage = () => targetPage(read(MODE) || read('sky-opens') || read('satfov-last-target')).key
export const setOpensPage = (key) => write(MODE, targetPage(key).key)
// The Targets page says which way it is showing, so the sky's switch follows.
export const rememberPage = setOpensPage

// The name to put in an address: short for Messier, else the catalogue name.
export const addressName = (target) => (target.messier ? `M${target.messier}` : target.name)

// The Targets page showing one object, on the night a moment falls in.
export function targetAddress(page, name, ms) {
  const given = new URLSearchParams({ mode: targetPage(page).key, o: name })
  if (ms != null) given.set('night', nightOf(ms))
  return `${TARGETS_HASH}?${given}`
}

// The print charts for an object: at a moment, or at its best that night.
export const chartAddress = (name, ms, mode = 't') => `#/charts/${encodeURIComponent(name)}?${mode}=${Math.round(ms)}`

// What a target page's address asks for: an object and a night, either or
// neither. Anything else in it is ignored.
export function askedFor(hash) {
  const given = new URLSearchParams(String(hash).split('?')[1])
  const night = given.get('night') || ''
  const object = (given.get('o') || '').trim()
  const mode = given.get('mode')
  return {
    mode: BY_KEY.has(mode) ? mode : null,
    object: object || null,
    night: /^\d{4}-\d{2}-\d{2}$/.test(night) && !Number.isNaN(Date.parse(`${night}T12:00:00`)) ? night : null,
  }
}
