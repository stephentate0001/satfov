// Darker places near home, and what the darkness is worth in imaging time.
import { artificial, sampler, sqmOf } from './atlas.js'

const DEG = Math.PI / 180
const KM = 111.2 // per degree of latitude
const STEP_KM = 4
export const ROAD_FACTOR = 1.3 // roads are longer than the straight line

export function offset(lat, lon, north, east) {
  return [lat + north / KM, lon + east / (KM * Math.cos(lat * DEG))]
}

export const directionOf = (north, east) =>
  ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][
    Math.round(Math.atan2(east, north) / DEG / 45 + 8) % 8]

// Each spot darker than every nearer one, so no other choice beats it on both.
export async function darkerSpots(lat, lon, radiusKm) {
  const [north] = offset(lat, lon, radiusKm, 0)
  const [south] = offset(lat, lon, -radiusKm, 0)
  const [, west] = offset(lat, lon, 0, -radiusKm)
  const [, east] = offset(lat, lon, 0, radiusKm)
  const read = await sampler({ north, south, west, east }, false)
  const at = (la, lo) => sqmOf(artificial(read(la, lo)))
  const home = at(lat, lon)
  const spots = []
  for (let n = -radiusKm; n <= radiusKm; n += STEP_KM) {
    for (let e = -radiusKm; e <= radiusKm; e += STEP_KM) {
      const km = Math.hypot(n, e)
      if (km > radiusKm || km < STEP_KM) continue
      const [la, lo] = offset(lat, lon, n, e)
      spots.push({ lat: la, lon: lo, km, direction: directionOf(n, e), sqm: at(la, lo) })
    }
  }
  spots.sort((a, b) => a.km - b.km)
  let darkest = home
  const front = spots.filter((s) => {
    if (s.sqm < darkest + 0.1) return false
    darkest = s.sqm
    return true
  })
  return { home, spots: front }
}
