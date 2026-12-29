// Reads a sub and a dark from disk and prints what the page would measure.
import { readFileSync } from 'node:fs'
import { frameInfo, readFrame } from '../web/src/subFile.js'
import { compare, measure } from '../web/src/subStats.js'

const load = (path) => {
  const bytes = readFileSync(path)
  const frame = readFrame(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
  const info = frameInfo(frame)
  return { info, stats: measure(frame, info.bayerPattern) }
}

try {
  const [sub, dark] = process.argv.slice(2).map(load)
  const results = sub.stats.planes.map((p, i) =>
    compare(p, { level: dark.stats.planes[i].median, noise: dark.stats.planes[i].noise }, sub.info.egain))
  process.stdout.write(JSON.stringify({ info: sub.info, stats: sub.stats, results }))
} catch (e) {
  process.stdout.write(JSON.stringify({ error: e.message }))
}
