import { useEffect, useState } from 'react'
import App from './App'
import Tonight from './Tonight'

// GitHub Pages has no server routing, so the page is chosen by the URL hash.
function Landing() {
  return (
    <div className="app">
      <header className="top"><h1>Astrophotography tools</h1></header>
      <a className="card app-link" href="#/tonight">
        <h2>Tonight's Targets</h2>
        <p className="muted">What to image on a chosen night, given the Moon, your sky and your equipment.</p>
      </a>
      <a className="card app-link" href="#/satfov">
        <h2>Satellite FOV counter</h2>
        <p className="muted">Which satellites will cross your camera's field, and which are sunlit.</p>
      </a>
    </div>
  )
}

export default function Root() {
  const [hash, setHash] = useState(window.location.hash)
  useEffect(() => {
    const change = () => { setHash(window.location.hash); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  if (hash === '#/tonight') return <Tonight />
  if (hash === '#/satfov') return <App />
  return <Landing />
}
