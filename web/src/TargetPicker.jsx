import { useEffect, useRef, useState } from 'react'
import { findTargets } from './api'

// Type-ahead input for OpenNGC objects (M, NGC, IC, common names).
export default function TargetPicker({ value, onChange, placeholder = 'M42, NGC 1272, Dumbbell…' }) {
  const [text, setText] = useState(value || '')
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const timer = useRef(null)
  const input = useRef(null)

  useEffect(() => setText(value || ''), [value])

  function query(q) {
    clearTimeout(timer.current)
    if (!q.trim()) { setItems([]); return }
    timer.current = setTimeout(async () => {
      try {
        const found = await findTargets(q)
        setItems(found)
        setActive(0)
        // Only open if the user is still in this box (avoids a late reopen).
        setOpen(document.activeElement === input.current)
      } catch { setItems([]) }
    }, 150)
  }

  function choose(t) {
    setText(t.label.split(' (')[0])
    onChange(t.label.split(' (')[0])
    setOpen(false)
  }

  return (
    <div className="picker">
      <input
        ref={input}
        value={text}
        placeholder={placeholder}
        onChange={(e) => { setText(e.target.value); onChange(e.target.value); query(e.target.value) }}
        onFocus={() => items.length && setOpen(true)}
        onBlur={() => { clearTimeout(timer.current); setTimeout(() => setOpen(false), 150) }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { clearTimeout(timer.current); setOpen(false); return }
          if (!open || !items.length) return
          if (e.key === 'ArrowDown') { setActive((a) => Math.min(a + 1, items.length - 1)); e.preventDefault() }
          if (e.key === 'ArrowUp') { setActive((a) => Math.max(a - 1, 0)); e.preventDefault() }
          if (e.key === 'Enter') { choose(items[active]); e.preventDefault() }
        }}
      />
      {open && items.length > 0 && (
        <ul>
          {items.map((t, i) => (
            <li key={t.name} className={i === active ? 'active' : ''} onMouseDown={() => choose(t)}>
              {t.label}
              <small>{[t.type, t.constellation].filter(Boolean).join(' · ')}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
