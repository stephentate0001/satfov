import { useEffect, useRef, useState } from 'react'
import ThemeToggle from './ThemeToggle'

// The flow: find out where you are, look at the sky, pick a target, go and find it.
const TABS = [['#/', 'Welcome'], ['#/setup', 'Setup'], ['#/map', 'Map'],
  ['#/sky', <>Sky<span className="wide-only"> Explorer</span></>], ['#/targets', 'Targets'],
  ['#/charts', 'Star charts'], ['#/calendar', <>Target c<span className="wide-only">alendar</span></>]]
// The rest, which you open now and again rather than every session.
const MORE = [['#/drive', 'Worth the drive?'], ['#/check', 'Check my sub'], ['#/satfov', 'Satellites']]

const ALL = [...TABS, ...MORE]

// Which tab a page belongs to. A chart's address names its object, the Sky
// Explorer's its view, and the target pages kept their old addresses.
export function tabFor(hash) {
  const page = hash.startsWith('#/charts/') ? '#/charts' : hash.split('?')[0]
  if (page === '#/tonight' || page === '#/visual') return '#/targets'
  return ALL.some(([h]) => h === page) ? page : '#/'
}

export default function TabBar({ hash }) {
  const active = tabFor(hash)
  const [open, setOpen] = useState(false)
  const box = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (!box.current?.contains(e.target)) setOpen(false) }
    const key = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key) }
  }, [open])

  useEffect(() => { setOpen(false) }, [hash])

  const inMore = MORE.some(([h]) => h === active)
  return (
    <nav className="tabs">
      {TABS.map(([h, label]) => <a key={h} href={h} aria-current={h === active ? 'page' : undefined}>{label}</a>)}
      <div className="tab-more" ref={box}>
        <button type="button" aria-expanded={open} aria-current={inMore ? 'page' : undefined}
          onClick={() => setOpen((was) => !was)}>More ▾</button>
        {open && (
          <div className="tab-menu">
            {MORE.map(([h, label]) => (
              <a key={h} href={h} aria-current={h === active ? 'page' : undefined}>{label}</a>
            ))}
          </div>
        )}
      </div>
      <span />
      <ThemeToggle />
    </nav>
  )
}
