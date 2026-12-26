// Reads {body, catalog, targets, cameras} as JSON on stdin; prints the browser search result.
import { readFileSync } from 'node:fs'
import { runStaticSearch } from '../web/src/staticSearch.js'

const { body, catalog, targets, cameras } = JSON.parse(readFileSync(0, 'utf8'))
process.stdout.write(JSON.stringify(runStaticSearch(body, catalog, targets, cameras)))
