import { lazy, Suspense, useEffect, useState } from 'react'
import App from './App'
import Calendar from './Calendar'
import Drive from './Drive'
import Setup from './Setup'
import SubCheck from './SubCheck'
import TabBar from './TabBar'
import Targets from './Targets'
import Welcome from './Welcome'

// The map library is only fetched when the tab is opened.
const LightMap = lazy(() => import('./LightMap'))
const StarCharts = lazy(() => import('./StarCharts'))
const SkyExplorer = lazy(() => import('./SkyExplorer'))

// Imaging Targets and Visual Targets became one page with a switch. Their old
// addresses still work, and say which way round to open it.
const WAS = { '#/tonight': 'imaging', '#/visual': 'visual' }
function movedTargets(hash) {
  const [page, query] = hash.split('?')
  if (!WAS[page]) return null
  const given = new URLSearchParams(query)
  given.set('mode', WAS[page])
  return `#/targets?${given}`
}

function Moved({ to }) {
  useEffect(() => { window.location.replace(to) }, [to])
  return <p className="app muted">Taking you to the targets…</p>
}

// GitHub Pages has no server routing, so the page is chosen by the URL hash.
export default function Root() {
  const [hash, setHash] = useState(window.location.hash)
  useEffect(() => {
    const change = () => { setHash(window.location.hash); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  const moved = movedTargets(hash)
  return (
    <>
      <TabBar hash={hash} />
      {moved ? <Moved to={moved} />
        : hash.startsWith('#/targets') ? <Targets hash={hash} />
        : hash.startsWith('#/charts') ? <Suspense fallback={<p className="app muted">Loading the charts…</p>}><StarCharts key={hash} hash={hash} /></Suspense>
        : hash.startsWith('#/sky') ? <Suspense fallback={<p className="app muted">Loading the sky…</p>}><SkyExplorer /></Suspense>
        : hash.startsWith('#/setup') ? <Setup />
        : hash === '#/satfov' ? <App />
        : hash === '#/check' ? <SubCheck />
        : hash === '#/calendar' ? <Calendar />
        : hash === '#/drive' ? <Drive />
        : hash === '#/map' ? <Suspense fallback={<p className="app muted">Loading the map…</p>}><LightMap /></Suspense>
        : <Welcome />}
    </>
  )
}
