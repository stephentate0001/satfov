import { lazy, Suspense, useEffect, useState } from 'react'
import App from './App'
import Calendar from './Calendar'
import Drive from './Drive'
import Odds from './Odds'
import Setup from './Setup'
import SubCheck from './SubCheck'
import TabBar from './TabBar'
import Tonight from './Tonight'
import Visual from './Visual'

// The map library is only fetched when the tab is opened.
const LightMap = lazy(() => import('./LightMap'))

// GitHub Pages has no server routing, so the page is chosen by the URL hash.
export default function Root() {
  const [hash, setHash] = useState(window.location.hash)
  useEffect(() => {
    const change = () => { setHash(window.location.hash); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  return (
    <>
      <TabBar hash={hash} />
      {hash === '#/tonight' ? <Tonight />
        : hash === '#/visual' ? <Visual />
        : hash === '#/satfov' ? <App />
        : hash === '#/check' ? <SubCheck />
        : hash === '#/odds' ? <Odds />
        : hash === '#/calendar' ? <Calendar />
        : hash === '#/drive' ? <Drive />
        : hash === '#/map' ? <Suspense fallback={<p className="app muted">Loading the map…</p>}><LightMap /></Suspense>
        : <Setup />}
    </>
  )
}
