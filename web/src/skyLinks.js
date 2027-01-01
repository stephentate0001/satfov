// What joins the Sky Explorer to the pages that plan a target: which page a
// pop-up opens, and the address that arrives there on the right night.
import { nightOf } from './chartSky.js'

export const TARGET_PAGES = [['visual', 'Visual Targets', '#/visual'], ['imaging', 'Imaging Targets', '#/tonight']]
const BY_KEY = new Map(TARGET_PAGES.map(([key, label, hash]) => [key, { key, label, hash }]))
export const targetPage = (key) => BY_KEY.get(key) || BY_KEY.get('visual')

const OPENS = 'sky-opens' // the switch's own setting
const LAST = 'satfov-last-target' // the target page used last
// A private window can refuse storage, and the sky must still work.
const read = (key) => { try { return localStorage.getItem(key) } catch { return null } }
const write = (key, value) => { try { localStorage.setItem(key, value) } catch { /* nothing to remember with */ } }

// Which page a pop-up opens: the switch's setting, else the page last used.
export const opensPage = () => targetPage(read(OPENS) || read(LAST)).key
export const setOpensPage = (key) => write(OPENS, targetPage(key).key)
// Each target page says it was here, so the switch starts where they left off.
export const rememberPage = (key) => write(LAST, targetPage(key).key)

// The name to put in an address: short for Messier, else the catalogue name.
export const addressName = (target) => (target.messier ? `M${target.messier}` : target.name)

// A target page showing one object, on the night a moment falls in.
export function targetAddress(page, name, ms) {
  const given = new URLSearchParams({ o: name })
  if (ms != null) given.set('night', nightOf(ms))
  return `${targetPage(page).hash}?${given}`
}

// The print charts for an object: at a moment, or at its best that night.
export const chartAddress = (name, ms, mode = 't') => `#/charts/${encodeURIComponent(name)}?${mode}=${Math.round(ms)}`

// What a target page's address asks for: an object and a night, either or
// neither. Anything else in it is ignored.
export function askedFor(hash) {
  const given = new URLSearchParams(String(hash).split('?')[1])
  const night = given.get('night') || ''
  const object = (given.get('o') || '').trim()
  return {
    object: object || null,
    night: /^\d{4}-\d{2}-\d{2}$/.test(night) && !Number.isNaN(Date.parse(`${night}T12:00:00`)) ? night : null,
  }
}
