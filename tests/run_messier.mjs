// Checks the target list against Messier's catalogue and a year of nights.
import { readFileSync } from 'node:fs'
import { anyDark, leftOut, nightSamples, rankTargets } from '../web/src/planner.js'
import { lookupTarget } from '../web/src/staticSearch.js'
import { CATALOG } from '../web/src/tonightCatalog.js'
import { BRIGHTEST_STAR, MAGNITUDE, NEBULA } from '../web/src/visualCatalog.js'

const { targets } = JSON.parse(readFileSync(0, 'utf8'))
const observer = { lat: 43.65, lon: -79.38 }
const plan = (samples, minAlt) => rankTargets({ samples, targets, sqm: 20, cameraType: 'osc', filters: ['colour', 'HaOIII'],
  frame: { width_deg: 5.4, height_deg: 3.6, scale_arcsec_px: 3.1, effective_focal_mm: 250 }, fRatio: 4.9, minAlt })

const listed = CATALOG.flatMap((e) => {
  const m = lookupTarget(e.name, targets).messier
  return /^M\d+$/.test(e.name) ? [[Number(e.name.slice(1)), m]] : []
})
// Without its figure the visual page silently drops an object.
const noFigure = CATALOG.filter((e) => (['open', 'double', 'asterism'].includes(e.kind) || e.name === 'M45'
  ? BRIGHTEST_STAR[e.name] : NEBULA[e.name] ?? MAGNITUDE[e.name]) === undefined).map((e) => e.name)

const year = new Set()
for (let month = 1; month <= 12; month++) {
  for (const r of plan(nightSamples(observer, `2027-${String(month).padStart(2, '0')}-08`), 10)) year.add(r.name)
}

const samples = nightSamples(observer, '2027-07-07')
const nights = [{ samples }]
const ranked = new Set(plan(samples, 30).map((r) => r.name))
const left = leftOut({ nights, listed: ranked, targets, lat: observer.lat, minAlt: 30, window: {} })
process.stdout.write(JSON.stringify({
  listed, noFigure,
  missingInYear: Array.from({ length: 110 }, (_, i) => `M${i + 1}`).filter((m) => !year.has(m)),
  ranked: [...ranked], low: left.low.map((e) => e.name), other: left.other.map((e) => e.name),
  darkAllNight: anyDark(nights, {}), darkEarlyEvening: anyDark(nights, { start: '18:00', end: '21:00' }),
}))
