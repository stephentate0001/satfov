// What to say when a target search has nothing to show.
import { CATALOG } from './tonightCatalog'
import { lookupTarget, matchTargets } from './staticSearch'

export function explainMiss(query, extra, targets, reason) {
  const listed = matchTargets(query, targets, 3).filter((t) => CATALOG.some((c) => lookupTarget(c.name, targets).name === t.name))
  const names = [...listed, ...targets.filter((t) => extra.entries.some((e) => e.name === t.name))].slice(0, 3)
  if (names.length) return `${names.map((t) => t.label).join(', ')}: ${reason}.`
  if (extra.unsupported.length) return `${extra.unsupported[0].label} is a ${extra.unsupported[0].type || 'kind of object'}, which has no rule of thumb here.`
  return 'No object found by that name. Try a catalogue number, such as NGC 3718.'
}
