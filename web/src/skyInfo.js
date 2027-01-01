// What a Sky Explorer pop-up says. Each card is {title, kind, rows: [[label, text]]}.
import { Body, Observer, SearchRiseSet } from 'astronomy-engine'
import { greek } from './chartSymbols.js'
import { compass } from './chartSky.js'
import { entryFor } from './planner.js'

const LIGHT_YEARS = 3.26156

export const clockText = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

export const placeText = ({ az, alt }) =>
  (alt >= 0 ? `${alt.toFixed(0)}° up, ${compass(az)}` : `${(-alt).toFixed(0)}° below the horizon, ${compass(az)}`)

// The colour of a star from its B−V index.
export const colourName = (ci) => (ci === null ? null : ci < -0.1 ? 'Blue' : ci < 0.15 ? 'Blue-white' : ci < 0.4 ? 'White'
  : ci < 0.6 ? 'Yellow-white' : ci < 0.9 ? 'Yellow' : ci < 1.6 ? 'Orange' : 'Red')

export function distanceText(parsecs) {
  if (!parsecs) return null
  const years = parsecs * LIGHT_YEARS
  return years < 100 ? `${years.toFixed(1)} light years` : `about ${Number(years.toPrecision(3)).toLocaleString('en')} light years`
}

const rows = (list) => list.filter(([, value]) => value)

// Unbroken: neither the spaces nor the hyphens end a line.
const catalogueNumbers = (info) => (info ? [info.hd && `HD\u00a0${info.hd}`, info.hip && `HIP\u00a0${info.hip}`,
  info.tycho && `TYC\u00a0${info.tycho.replaceAll('-', '\u2011')}`].filter(Boolean) : [])

// named: [ra, dec, mag, proper, bayer, flamsteed, constellation] or undefined.
// info: from the star's tile, once loaded. double: a doubles.json row. variable:
// a variables.json row. place: {az, alt} or null.
export function starCard({ named, info, spectrum, mag, colour, constellation, double, variable, place }) {
  const [, , , proper, bayer, flam, con] = named || []
  const letter = bayer ? `${greek(bayer)} ${con}` : flam ? `${flam} ${con}` : ''
  const numbers = catalogueNumbers(info)
  const title = proper || letter || numbers[0] || 'Star'
  return {
    title,
    kind: constellation ? `Star in ${constellation}` : 'Star',
    rows: rows([
      ['Also', [proper && letter, ...numbers.filter((n) => n !== title)].filter(Boolean).join(' · ')],
      ['Magnitude', mag.toFixed(mag < 6.5 ? 1 : 2)],
      ['Colour', colourName(colour)],
      ['Distance', distanceText(info?.parsecs)],
      ['Spectral type', spectrum],
      ['Double', double && `companion of magnitude ${double[3].toFixed(1)}, ${double[4] < 10 ? double[4].toFixed(1) : double[4].toFixed(0)}″ away`],
      ['Variable', variable && `magnitude ${variable[2].toFixed(1)} to ${variable[3].toFixed(1)}`],
      ['Now', place && placeText(place)],
    ]),
  }
}

// Which target pages have a rule to score an object by.
export function scorers(target, targets) {
  const entry = entryFor(target, targets)
  if (!entry) return 'Neither target page'
  // Visual needs a brightness: from its own list, or OpenNGC's V magnitude.
  const visual = !entry.guessed || (entry.kind !== 'open' && target.v_mag !== null)
  return visual ? 'Imaging and Visual Targets' : 'Imaging Targets only'
}

const arcmin = (v) => Number(v.toFixed(v < 10 ? 1 : 0))
const typeName = (type) => type[0].toUpperCase() + type.slice(1)

// object: from skyObjects. best: {time, alt} for the night, or null.
export function objectCard({ object, constellation, place, best, pages }) {
  const { target, size, minor, mag } = object
  return {
    title: target.label,
    kind: constellation ? `${typeName(target.type)} in ${constellation}` : typeName(target.type),
    rows: rows([
      ['Magnitude', mag === null ? null : mag.toFixed(1)],
      ['Size', size ? `${arcmin(size)}′${minor ? ` × ${arcmin(minor)}′` : ''}` : null],
      ['Now', place && placeText(place)],
      ['Best that night', best && (best.alt > 0 ? `${clockText(best.time)}, ${best.alt.toFixed(0)}° up` : 'never up in the dark')],
      ['Scored by', pages],
    ]),
  }
}

// The next rising and setting after a moment, in the order they come.
export function riseSet(where, name, ms) {
  const observer = new Observer(where.lat, where.lon, where.alt_m || 0)
  const next = (direction) => SearchRiseSet(Body[name], observer, direction, new Date(ms), 2)?.date.getTime()
  const found = [['Rises', next(1)], ['Sets', next(-1)]].filter(([, at]) => at !== undefined).sort((a, b) => a[1] - b[1])
  return found.length ? found.map(([label, at]) => [label, clockText(at)]) : [['Rises and sets', 'not in the next two days']]
}

const PHASES = ['New', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full', 'Waning gibbous', 'Last quarter', 'Waning crescent']
export const phaseName = (degrees) => PHASES[Math.round(degrees / 45) % 8]

// body: from skyBodies. events: from riseSet, or [].
export function bodyCard({ body, constellation, place, events = [] }) {
  const kind = body.name === 'Sun' ? 'Sun' : body.name === 'Moon' ? 'Moon' : 'Planet'
  return {
    title: body.name,
    kind: constellation ? `${kind === 'Planet' ? 'Planet' : `The ${kind}`} in ${constellation}` : kind,
    rows: rows([
      ['Magnitude', body.mag.toFixed(1)],
      ['Phase', body.name === 'Moon' ? `${phaseName(body.phase)}, ${(100 * body.lit).toFixed(0)}% lit`
        : ['Mercury', 'Venus'].includes(body.name) ? `${(100 * body.lit).toFixed(0)}% lit` : null],
      ['Now', place && placeText(place)],
      ...events,
    ]),
  }
}
