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

export const loadNames = () => json('names.json')
export const loadConstellations = () => json('constellations.json')
export const loadMilkyWay = () => json('milkyway.json')
export const loadDoubles = () => json('doubles.json')
export const loadVariables = () => json('variables.json')

const cells = (name) => cached(name, () => gunzip(`${folder()}${name}.dat`, FAILED))

export async function loadStars(ra, dec, radius, limit) {
  const meta = await json('meta.json')
  // Bright stars come from one small file; fainter ones from the tiles round the chart.
  const stars = limit <= meta.bright ? decodeCells(await cells('bright'), WHOLE_SKY, meta, limit)
    : (await Promise.all(tilesFor(meta, ra, dec, radius).map(async (name) => decodeTile(await cells(name), name, meta, limit)))).flat()
  return stars.filter((s) => separationDeg(ra, dec, s.ra, s.dec) <= radius).sort((a, b) => a.mag - b.mag)
}
