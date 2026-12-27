import { useEffect, useState } from 'react'
import App from './App'
import Setup from './Setup'
import Tonight from './Tonight'

// GitHub Pages has no server routing, so the page is chosen by the URL hash.
export default function Root() {
  const [hash, setHash] = useState(window.location.hash)
  useEffect(() => {
    const change = () => { setHash(window.location.hash); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  if (hash === '#/tonight') return <Tonight />
  if (hash === '#/satfov') return <App />
  return <Setup />
}
