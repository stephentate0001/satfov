// Checks what joins the Sky Explorer to the target pages: the addresses, and
// what each page does with an object it is asked for.
import { readFileSync } from 'node:fs'
import { nightOutlook, observingDay } from '../web/src/nights.js'
import { askedEntry, entryFor, missReason, nightFacts, nightSamples, rankTargets, searchEntries } from '../web/src/planner.js'
import { addressName, askedFor, chartAddress, opensPage, targetAddress } from '../web/src/skyLinks.js'
import { CATALOG } from '../web/src/tonightCatalog.js'
import { canJudge, rankVisual } from '../web/src/visualPlanner.js'

const { targets } = JSON.parse(readFileSync(0, 'utf8'))
const where = { lat: 43.65, lon: -79.38, alt_m: 0 }
const MESSIER = CATALOG.filter((e) => /^M\d+$/.test(e.name))
const IMAGING = { targets, sqm: 20, cameraType: 'osc', filters: ['colour', 'HaOIII', 'SIIOIII'],
  frame: { width_deg: 5.4, height_deg: 3.6, scale_arcsec_px: 3.1, effective_focal_mm: 250 }, fRatio: 4.9 }
const SETUP = { aperture_mm: 200, focal_mm: 1200, eyepieces: '32/52, 10/52' }
// One night a month, so that every object has a night when it is well placed.
const NIGHTS = Array.from({ length: 6 }, (_, i) => `2027-${String(2 * i + 1).padStart(2, '0')}-08`)

// What a target page does when the address asks for one object on one night:
// either it ranks it, or it gives a reason. This is the page's own logic.
function visit(page, name, date, minAlt = 30) {
  const samples = nightSamples(where, date)
  const found = askedEntry(name, targets)
  if (!found) return { reason: 'no deep-sky object is known by that name' }
  const extra = searchEntries('', found.target.name, targets).entries
  const ranked = page === 'imaging'
    ? rankTargets({ ...IMAGING, samples, minAlt, window: {}, entries: [...MESSIER, ...extra] })
    : rankVisual({ samples, targets, sqm: 20, setup: SETUP, minAlt, window: {}, entries: [...MESSIER, ...extra] })
  const shown = ranked.find((r) => r.name === found.name)
  if (shown) return { score: shown.score, name: shown.name }
  const facts = nightFacts(found.target, samples, {}, minAlt)
  const reason = missReason(facts, minAlt)
    || (!found.entry ? `there is no rule of thumb here for a ${found.target.type}`
      : page === 'visual' && !canJudge(found.entry, found.target) ? 'it has no brightness figure to judge it by'
        : 'it is too faint for your telescope and this sky')
  return { reason, facts: { maxAlt: facts.maxAlt, darkAlt: facts.darkAlt, darkHours: facts.darkHours } }
}

const body = JSON.parse(process.argv[2] || '{}')
const out = {}

if (body.addresses) {
  const m42 = targets.find((t) => t.messier === 42)
  const ngc = targets.find((t) => t.name === 'NGC7000')
  out.addresses = {
    messier: addressName(m42), plain: addressName(ngc),
    imaging: targetAddress('imaging', 'M42', Date.UTC(2027, 0, 2, 2, 0)),
    visual: targetAddress('visual', 'Saturn', Date.UTC(2027, 0, 2, 2, 0)),
    // Before noon a moment belongs to the night that began the day before.
    morning: targetAddress('visual', 'M42', Date.UTC(2027, 0, 2, 9, 0)),
    nowhere: targetAddress('nonsense', 'M42', null),
    chart: chartAddress('M42', 1798855200000),
    chartNight: chartAddress('NGC 7000', 1798855200000, 'night'),
    opens: opensPage(), // no storage in Node: the steady default
    read: ['#/targets?o=M42&night=2027-01-01', '#/targets?o=Saturn', '#/targets?night=2027-01-01',
      '#/targets', '#/targets?o=M42&night=rubbish', '#/targets?o=%20%20&night=2027-13-45',
      '#/targets?mode=imaging&o=M42', '#/targets?mode=visual', '#/targets?mode=nonsense'].map(askedFor),
  }
}

if (body.today) {
  out.today = body.today.map((iso) => observingDay(new Date(iso)))
}

// Every Messier object, on both pages: ranked on one of these nights, or a
// reason, taken from the night it stands highest in the dark.
if (body.messier) {
  const minAlt = 30
  const nights = NIGHTS.map((date) => ({ date, samples: nightSamples(where, date) }))
  const report = {}
  for (const page of ['imaging', 'visual']) {
    const seen = new Map()
    for (const { samples } of nights) {
      const ranked = page === 'imaging'
        ? rankTargets({ ...IMAGING, samples, minAlt, window: {}, entries: MESSIER })
        : rankVisual({ samples, targets, sqm: 20, setup: SETUP, minAlt, window: {}, entries: MESSIER })
      for (const r of ranked) seen.set(r.name, Math.max(seen.get(r.name) ?? 0, r.score))
    }
    report[page] = MESSIER.map((entry) => {
      if (seen.has(entry.name)) return { name: entry.name, ranked: true, score: seen.get(entry.name) }
      const found = askedEntry(entry.name, targets)
      const best = nights.map(({ samples }) => nightFacts(found.target, samples, {}, minAlt))
        .reduce((a, b) => ((b.darkAlt ?? -90) > (a.darkAlt ?? -90) ? b : a))
      return {
        name: entry.name, ranked: false, darkAlt: best.darkAlt,
        reason: missReason(best, minAlt)
          || (page === 'visual' && !canJudge(found.entry, found.target) ? 'it has no brightness figure to judge it by'
            : 'it is too faint for your telescope and this sky'),
      }
    })
  }
  out.messier = report
}

if (body.visits) {
  out.visits = body.visits.map(({ page, name, date, minAlt }) => ({ page, name, date, ...visit(page, name, date, minAlt) }))
}

// An object with no figure for the eye: an open cluster the visual list has no
// brightest star for.
if (body.noFigure) {
  const clusters = targets.filter((t) => t.type === 'open cluster' && !t.messier).slice(0, 400)
  const found = clusters.map((t) => ({ t, e: entryFor(t, targets) })).filter(({ t, e }) => e && !canJudge(e, t))
  out.noFigure = found.slice(0, 3).map(({ t }) => t.name)
}

// A night far in the past has no cloud forecast, and must not pretend to.
if (body.outlook) {
  out.outlook = nightOutlook({ standard: new Map() }, '1995-07-04', nightSamples(where, '1995-07-04'), {})
}

process.stdout.write(JSON.stringify(out))
