// Replays a made-up project against made-up weather and prints the result.
import { clearChances, quantile, replay } from '../web/src/season.js'
import { entryFor, speedup } from '../web/src/planner.js'
import { readFileSync } from 'node:fs'

const { targets } = JSON.parse(readFileSync(0, 'utf8'))
const nights = Array.from({ length: 30 }, (_, i) => {
  const date = new Date(2027, 2, 1 + i, 12)
  const time = new Date(2027, 2, 1 + i, 23)
  return { date, dark: [{ time, sunAlt: -30 }], hours: 3, wanted: 12, progress: 0.25 }
})
// Every hour clear in 2025, cloudy in 2026.
const cloud = new Map()
for (const [year, value] of [[2025, 0], [2026, 100]]) {
  for (let t = Date.UTC(year, 1, 1) / 1000; t < Date.UTC(year, 5, 1) / 1000; t += 3600) cloud.set(t, value)
}
const history = { first: 2025, last: 2026, cloud }
const find = (name) => targets.find((t) => t.name === name)
process.stdout.write(JSON.stringify({
  chances: clearChances(nights, history),
  trials: replay(nights, history, {}),
  deep: replay(nights, history, { goal: 2 }),
  median: quantile([5, 1, 9, 3], 0.5),
  galaxy: speedup(19, 21.5, 'galaxy', 'L'), narrow: speedup(19, 21.5, 'emission', 'Ha'),
  entries: ['NGC0224', 'NGC7814'].map((n) => entryFor(find(n), targets)),
}))
