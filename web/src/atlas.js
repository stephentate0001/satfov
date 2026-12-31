// Sky brightness from the World Atlas of Artificial Night Sky Brightness
// (Falchi et al. 2016, CC BY-NC 4.0), as prepared by scripts/build_atlas.py.
import { gunzip } from './gunzip.js'
import { BORTLE_SQM } from './planner'

const LOW = -3
const HIGH = 2
const NATURAL_MCD = 0.171168465
const base = `${import.meta.env.BASE_URL}atlas/`
const cache = new Map()

const unzip = (name) => gunzip(base + name, 'The light pollution data could not be loaded.')

const cached = (name, load) => {
  if (!cache.has(name)) cache.set(name, load().catch((e) => { cache.delete(name); throw e }))
  return cache.get(name)
}
export const getMeta = () => cached('meta', () => fetch(`${base}meta.json`).then((r) => r.json()))

// Returns a function giving the stored byte at a position. Loads only what the
// box needs: the overview, or the one-arcminute tiles that cover it.
export async function sampler({ north, south, west, east }, coarse) {
  const meta = await getMeta()
  const wrap = (lon) => ((((lon - meta.west) % 360) + 360) % 360)
  if (coarse) {
    const { cell, width, height } = meta.overview
    const data = await cached('overview', () => unzip('overview.dat'))
    return (lat, lon) => {
      const row = Math.floor((meta.north - lat) / cell)
      return row < 0 || row >= height ? 0 : data[row * width + Math.min(width - 1, Math.floor(wrap(lon) / cell))]
    }
  }
  const span = meta.tile * meta.cell
  const tiles = new Map()
  const wanted = []
  for (let row = Math.floor((meta.north - north) / span); row <= Math.floor((meta.north - south) / span); row++) {
    for (let x = west; x < east + span; x += span) {
      const name = `${row}_${Math.floor(wrap(Math.min(x, east)) / span)}`
      if (meta.tiles.includes(name) && !tiles.has(name)) {
        tiles.set(name, null)
        wanted.push(cached(name, () => unzip(`${name}.dat`)).then((d) => tiles.set(name, d)))
      }
    }
  }
  await Promise.all(wanted)
  return (lat, lon) => {
    const y = Math.floor((meta.north - lat) / meta.cell)
    const x = Math.floor(wrap(lon) / meta.cell)
    const data = tiles.get(`${Math.floor(y / meta.tile)}_${Math.floor(x / meta.tile)}`)
    return data ? data[(y % meta.tile) * meta.tile + (x % meta.tile)] : 0
  }
}

export const artificial = (byte) => (byte ? 10 ** (LOW + ((byte - 1) / 254) * (HIGH - LOW)) : 0)
export const sqmOf = (mcd) => Math.log10((mcd + NATURAL_MCD) / 108000000) / -0.4
export const bortleOf = (sqm) => 1 + BORTLE_SQM.reduce((best, v, i) => (Math.abs(v - sqm) < Math.abs(BORTLE_SQM[best] - sqm) ? i : best), 0)

export async function skyAt(lat, lon) {
  const read = await sampler({ north: lat, south: lat, west: lon, east: lon }, false)
  const mcd = artificial(read(lat, lon))
  const sqm = sqmOf(mcd)
  return { lat, lon, mcd, sqm, bortle: bortleOf(sqm), ratio: mcd / NATURAL_MCD }
}
