import ThemeToggle from './ThemeToggle'

const TABS = [['#/', 'Setup'], ['#/map', 'Map'], ['#/tonight', 'Imaging Targets'], ['#/visual', 'Visual Targets'], ['#/sky', <>Sky<span className="wide-only"> Explorer</span></>], ['#/charts', 'Star charts'], ['#/calendar', 'Target calendar'], ['#/drive', 'Worth the drive?'],
  ['#/check', 'Check my sub'], ['#/satfov', 'Satellites']]

export default function TabBar({ hash }) {
  // A chart's address names its object, and the Sky Explorer's its view.
  const page = hash.startsWith('#/charts/') ? '#/charts' : hash.split('?')[0]
  const active = TABS.some(([h]) => h === page) ? page : '#/'
  return (
    <nav className="tabs">
      {TABS.map(([h, label]) => <a key={h} href={h} aria-current={h === active ? 'page' : undefined}>{label}</a>)}
      <span />
      <ThemeToggle />
    </nav>
  )
}
