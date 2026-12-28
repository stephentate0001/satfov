// Runs the visual planner, or the published check values of its eye model.
import { readFileSync } from 'node:fs'
import * as eye from '../web/src/contrast.js'
import { nightSamples } from '../web/src/planner.js'
import { rankVisual } from '../web/src/visualPlanner.js'

const body = JSON.parse(readFileSync(0, 'utf8'))
if (body.model) {
  const view = eye.optics({ aperture: 100, focal: 1000, eyepiece: 5 })
  process.stdout.write(JSON.stringify({
    naked: eye.nakedEyeLimit(21.83, 2),
    // Below the cut-off, the limit no longer depends on the sky (eq. 73).
    telescope: eye.limitingMagnitude({ sky: 22, view, field: 2 }),
    m33: 21.83 - 2.5 * Math.log10(1.378 * eye.threshold(Math.PI * 18.7 ** 2 * eye.ARCMIN_SR, eye.luminance(21.83))),
  }))
} else {
  const { targets, date, sqm, setup } = body
  const samples = nightSamples({ lat: 43.65, lon: -79.38 }, date)
  process.stdout.write(JSON.stringify(rankVisual({ samples, targets, sqm, setup, minAlt: 30 })))
}
