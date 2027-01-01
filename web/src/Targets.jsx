import { lazy, Suspense, useEffect, useState } from 'react'
import { askedFor, opensPage, rememberPage, targetPage } from './skyLinks'
import Tonight from './Tonight'

// The eyepiece list brings the planets and their own scoring with it.
const Visual = lazy(() => import('./Visual'))

// Imaging Targets and Visual Targets, which are one question asked two ways.
// Each keeps its own ranking, its own detail panel and its own remembered
// group; only the page around them is shared.
export default function Targets({ hash = '' }) {
  const [mode, setMode] = useState(() => targetPage(askedFor(hash).mode || opensPage()).key)

  // An address that names a way of observing wins: a link from the sky, or a
  // bookmark of one of the two old addresses.
  const asked = askedFor(hash).mode
  useEffect(() => { if (asked) setMode(asked) }, [asked])
  useEffect(() => { rememberPage(mode) }, [mode])

  const choose = (next) => {
    setMode(next)
    // Drop the way of observing out of the address, so it stops overriding the
    // switch, but keep the object and night a link from the sky asked for.
    const [page, query] = String(hash).split('?')
    if (query && new URLSearchParams(query).has('mode')) {
      const given = new URLSearchParams(query)
      given.delete('mode')
      const rest = given.toString()
      window.history.replaceState(null, '', `${page}${rest ? `?${rest}` : ''}`)
      window.dispatchEvent(new Event('hashchange')) // replaceState raises none
    }
  }

  const props = { hash, mode, onMode: choose }
  return mode === 'visual'
    ? <Suspense fallback={<p className="app muted">Loading the eyepiece list…</p>}><Visual {...props} /></Suspense>
    : <Tonight {...props} />
}
