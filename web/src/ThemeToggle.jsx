import { useState } from 'react'

export default function ThemeToggle() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'dark')
  const next = theme === 'dark' ? 'light' : 'dark'
  return (
    <button type="button" className="theme-toggle" onClick={() => {
      document.documentElement.dataset.theme = next
      try { localStorage.setItem('satfov-theme', next) } catch { /* not remembered */ }
      setTheme(next)
    }}>{theme === 'dark' ? '☀ Light' : '☾ Dark'}</button>
  )
}
