// A route for the finder: from a star the naked eye can see to the target, in
// steps short enough that the next star is already in view.
import { separationDeg } from './planner.js'

export const STEP = 0.4 // of the finder field
const START = [4, 5] // magnitudes a route may begin at, tried in turn
const WAYPOINT = 7.5 // the faintest star to steer by

const apart = (a, b) => separationDeg(a.ra, a.dec, b.ra, b.dec)

// target: {ra, dec}. stars: {ra, dec, mag}, those on the chart. field: the
// finder's, in degrees. Returns the stars to visit in order, or null if no
// bright star leads there.
export function starHop(target, stars, field) {
  const step = STEP * field
  const nodes = stars.filter((s) => s.mag <= WAYPOINT)
  for (const start of START) {
    // Shortest route from any starting star. Bright stars and few steps are cheap.
    const cost = nodes.map((s) => (s.mag <= start ? 1.5 * Math.max(0, s.mag - 1.5) : Infinity))
    const from = nodes.map(() => null)
    const done = nodes.map(() => false)
    let best = null, bestCost = Infinity
    for (;;) {
      let u = -1
      for (let i = 0; i < nodes.length; i++) if (!done[i] && cost[i] < (u < 0 ? Infinity : cost[u])) u = i
      if (u < 0 || cost[u] >= bestCost) break
      done[u] = true
      // The last leg ends on something faint, so it counts double.
      const left = apart(nodes[u], target)
      if (left <= step && cost[u] + 1 + 2 * left < bestCost) {
        best = u
        bestCost = cost[u] + 1 + 2 * left
      }
      for (let v = 0; v < nodes.length; v++) {
        if (done[v]) continue
        const d = apart(nodes[u], nodes[v])
        const next = cost[u] + 1 + d + 0.5 * Math.max(0, nodes[v].mag - 5.5)
        if (d <= step && next < cost[v]) {
          cost[v] = next
          from[v] = u
        }
      }
    }
    if (best !== null) {
      const route = []
      for (let i = best; i !== null; i = from[i]) route.unshift(nodes[i])
      return route
    }
  }
  return null
}

const WAYS = ['right', 'up and right', 'up', 'up and left', 'left', 'down and left', 'down', 'down and right']
const LIES = { up: 'above', down: 'below' }
// The way from one point on the page to another (y grows downwards).
export const way = ([x1, y1], [x2, y2]) => WAYS[(Math.round(Math.atan2(y1 - y2, x2 - x1) / (Math.PI / 4)) + 8) % 8]

// The route in words. points: each star's place on the page, then the target's.
export function hopText(route, target, points, called) {
  const all = [...route, target]
  const where = (i) => `${apart(all[i - 1], all[i]).toFixed(1)}° ${way(points[i - 1], points[i])}`
  const last = way(points[route.length - 1], points[route.length])
  const there = route.length > 1 ? 'there' : 'it'
  const lies = LIES[last] ? `${LIES[last]} ${there}` : `${last} of ${there}`
  return [`1. Start at ${called(route[0]) || 'the star'}, magnitude ${route[0].mag.toFixed(1)}.`,
    ...route.slice(1).map((s, i) => `${i + 2}. Go ${where(i + 1)} to ${called(s) || 'a star'} (${s.mag.toFixed(1)}).`),
    `${route.length + 1}. ${target.name} is ${apart(route[route.length - 1], target).toFixed(1)}° ${lies}.`].join(' ')
}
