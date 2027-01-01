// Star and constellation data for the charts, made by scripts/build_chart_data.py.
import { gunzip } from './gunzip.js'
import { separationDeg } from './planner.js'

const RAD = Math.PI / 180
const FAILED = 'The star chart data could not be loaded.'

// The names of the tiles that touch a circle on the sky (all in degrees).
export function tilesFor(meta, ra, dec, radius) {
  const found = []
  const rowOf = (d) => Math.min(meta.columns.length - 1, Math.max(0, Math.floor((d + 90) / meta.band)))
  // The widest reach in RA; every RA if the circle takes in a pole.
  const half = Math.abs(dec) + radius >= 90 ? 180 : Math.asin(Math.sin(radius * RAD) / Math.cos(dec * RAD)) / RAD
  for (let row = rowOf(dec - radius); row <= rowOf(dec + radius); row++) {
    const columns = meta.columns[row]
    const width = 360 / columns
    const first = Math.floor((ra - half) / width)
    const count = Math.min(columns, Math.floor((ra + half) / width) - first + 1)
    for (let i = 0; i < count; i++) found.push(`${row}_${(((first + i) % columns) + columns) % columns}`)
  }
  return found.filter((name) => meta.tiles.includes(name))
}

// The stars packed for one box of sky, brightest first, down to the limit.
export function decodeCells(bytes, box, meta, limit = Infinity) {
  const n = bytes.length / 5
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const stars = []
  for (let i = 0; i < n; i++) {
    const mag = meta.magZero + bytes[4 * n + i] * meta.magStep
    if (mag > limit + 1e-9) break
    stars.push({ mag, ra: box.ra + (view.getUint16(2 * i, true) / 65535) * box.width,
      dec: box.dec + (view.getUint16(2 * n + 2 * i, true) / 65535) * box.height })
  }
  return stars
}

export function decodeTile(bytes, name, meta, limit) {
  const [row, col] = name.split('_').map(Number)
  const width = 360 / meta.columns[row]
  return decodeCells(bytes, { ra: col * width, width, dec: -90 + row * meta.band, height: meta.band }, meta, limit)
}

export const WHOLE_SKY = { ra: 0, width: 360, dec: -90, height: 180 }

// For the Sky Explorer, which redraws the same stars many times: unit vectors
// (J2000) and magnitudes in number arrays, brightest first.
export function skyStars(bytes, box, meta) {
  const n = bytes.length / 5
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const xyz = new Float32Array(3 * n), mag = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const ra = (box.ra + (view.getUint16(2 * i, true) / 65535) * box.width) * RAD
    const dec = (box.dec + (view.getUint16(2 * n + 2 * i, true) / 65535) * box.height) * RAD
    xyz[3 * i] = Math.cos(dec) * Math.cos(ra)
    xyz[3 * i + 1] = Math.cos(dec) * Math.sin(ra)
    xyz[3 * i + 2] = Math.sin(dec)
    mag[i] = meta.magZero + bytes[4 * n + i] * meta.magStep
  }
  return { xyz, mag }
}

// The box of sky a file covers: 'bright' and 'mid' are the whole of it.
export function boxOf(name, meta) {
  if (!name.includes('_')) return WHOLE_SKY
  const [row, col] = name.split('_').map(Number)
  const width = 360 / meta.columns[row]
  return { ra: col * width, width, dec: -90 + row * meta.band, height: meta.band }
}

// The tiles a Sky Explorer view needs on top of mid.dat, which holds the rest.
export const detailTiles = (meta, limit, ra, dec, radius) => (limit > meta.mid ? tilesFor(meta, ra, dec, radius) : [])

// Which files to draw, and from which magnitude on in each. have(name) says
// whether a file has arrived. The whole-sky files place stars less exactly (to
// about 20″), so once every tile of the view is in, only the tiles are drawn.
export function starLayers(meta, tiles, have) {
  const whole = have('mid') ? 'mid' : 'bright'
  const base = have(whole) ? [{ name: whole, above: -Infinity }] : []
  if (!tiles.length) return base
  if (tiles.every(have)) return tiles.map((name) => ({ name, above: -Infinity }))
  const above = base.length ? meta[whole] + 0.001 : -Infinity
  return [...base, ...tiles.filter(have).map((name) => ({ name, above }))]
}

const cache = new Map()
const cached = (name, load) => {
  if (!cache.has(name)) cache.set(name, load().catch((e) => { cache.delete(name); throw e }))
  return cache.get(name)
}
const folder = () => `${import.meta.env.BASE_URL}stars/`
const json = (name) => cached(name, async () => {
  const res = await fetch(folder() + name, { cache: 'no-cache' })
  if (!res.ok) throw new Error(FAILED)
  return res.json()
})

export const loadMeta = () => json('meta.json')
export const loadNames = () => json('names.json')
export const loadConstellations = () => json('constellations.json')
export const loadMilkyWay = () => json('milkyway.json')
export const loadDoubles = () => json('doubles.json')
export const loadVariables = () => json('variables.json')

const cells = (name) => cached(name, () => gunzip(`${folder()}${name}.dat`, FAILED))
export const loadSkyStars = (name, meta) => cached(`sky ${name}`, async () => {
  const [bytes, colour] = await Promise.all([cells(name), cells(`colour/${name}`)])
  return { ...skyStars(bytes, boxOf(name, meta), meta), colour }
})

// A tile's catalogue numbers, distances and spectral types, its stars in the
// tile's order. see scripts/build_chart_data.py write_info.
export function decodeInfo(bytes, meta) {
  const n = bytes.length / 15
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const three = (at) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16)
  const two = (column, i) => view.getUint16(column * n + 2 * i, true)
  return (i) => {
    const code = two(6, i)
    const tycho = [two(10, i), two(12, i), bytes[14 * n + i]]
    return {
      hd: three(3 * i), hip: three(3 * n + 3 * i), spectrum: two(8, i),
      parsecs: code ? Math.exp((code - meta.distanceZero) / meta.distanceScale) : 0,
      tycho: tycho[0] ? tycho.join('-') : '',
    }
  }
}

// The B−V colour of a star, or null where the catalogue has none.
export const colourOf = (byte, meta) => (byte === 255 || byte === undefined ? null : meta.colourZero + byte * meta.colourStep)

export const loadInfo = (name, meta) => cached(`info ${name}`, async () => decodeInfo(await cells(`info/${name}`), meta))
export const loadSpectra = () => json('spect.json')
export const loadFaintNames = () => json('faintnames.json')

export async function loadStars(ra, dec, radius, limit) {
  const meta = await json('meta.json')
  // Bright stars come from one small file; fainter ones from the tiles round the chart.
  const stars = limit <= meta.bright ? decodeCells(await cells('bright'), WHOLE_SKY, meta, limit)
    : (await Promise.all(tilesFor(meta, ra, dec, radius).map(async (name) => decodeTile(await cells(name), name, meta, limit)))).flat()
  return stars.filter((s) => separationDeg(ra, dec, s.ra, s.dec) <= radius).sort((a, b) => a.mag - b.mag)
}
