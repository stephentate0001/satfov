// Ranks one night with the browser planner and prints the result as JSON.
import { readFileSync } from 'node:fs'
import { nightSamples, rankTargets, summariseNight } from '../web/src/planner.js'

const { targets, observer, date, sqm, cameraType, filters, window, extraLines, focal = 250 } = JSON.parse(readFileSync(0, 'utf8'))
const samples = nightSamples(observer, date)
const ranked = rankTargets({ samples, targets, sqm, cameraType, filters, frame: { width_deg: 5.4, height_deg: 3.6, scale_arcsec_px: 3.1 * 250 / focal, effective_focal_mm: focal }, fRatio: 4.9, minAlt: 30, window, extraLines })
process.stdout.write(JSON.stringify({ night: summariseNight(samples), ranked }))
