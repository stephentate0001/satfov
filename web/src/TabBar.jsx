import ThemeToggle from './ThemeToggle'

const TABS = [['#/', 'Setup'], ['#/map', 'Map'], ['#/tonight', 'Imaging Targets'], ['#/visual', 'Visual Targets'], ['#/odds', 'Clear-night odds'], ['#/calendar', 'Target calendar'], ['#/drive', 'Worth the drive?'],
  ['#/check', 'Check my sub'], ['#/satfov', 'Satellites']]

export default function TabBar({ hash }) {
  const active = TABS.some(([h]) => h === hash) ? hash : '#/'
  return (
    <nav className="tabs">
      {TABS.map(([h, label]) => <a key={h} href={h} aria-current={h === active ? 'page' : undefined}>{label}</a>)}
      <span />
      <ThemeToggle />
    </nav>
  )
}
