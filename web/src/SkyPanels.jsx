// The Sky Explorer's panels: the "Go to" search, the "Show" switches and the
// pop-up about one thing in the sky.
import { useEffect, useRef, useState } from 'react'
import { TARGET_PAGES } from './skyLinks'

// search(text) gives [{key, label, note}]; onPick takes the one chosen.
export function GoTo({ search, onPick }) {
  const [text, setText] = useState('')
  const [items, setItems] = useState([])
  const [active, setActive] = useState(0)
  const input = useRef(null)

  const close = () => setItems([])
  function type(value) {
    setText(value)
    setItems(search(value))
    setActive(0)
  }
  function choose(item) {
    setText('')
    close()
    input.current.blur()
    onPick(item)
  }

  return (
    <div className="picker sky-goto">
      <input ref={input} type="text" aria-label="Go to" placeholder="Go to… M31, Saturn, Vega, Orion" value={text} enterKeyHint="go"
        autoComplete="off" autoCorrect="off" spellCheck="false"
        onChange={(e) => type(e.target.value)} onFocus={() => text && type(text)} onBlur={close}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { close(); return }
          if (!items.length) return
          if (e.key === 'ArrowDown') { setActive((a) => Math.min(a + 1, items.length - 1)); e.preventDefault() }
          if (e.key === 'ArrowUp') { setActive((a) => Math.max(a - 1, 0)); e.preventDefault() }
          if (e.key === 'Enter') { choose(items[active]); e.preventDefault() }
        }} />
      {items.length > 0 && (
        <ul>
          {items.map((item, i) => (
            // Before the box loses focus and the list goes.
            <li key={item.key} className={i === active ? 'active' : ''} onMouseDown={(e) => { e.preventDefault(); choose(item) }}>
              {item.label}
              <small>{item.note}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function ShowMenu({ options, shown, onChange }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !box.current.contains(e.target)) setOpen(false) }
    window.addEventListener('pointerdown', away)
    window.addEventListener('keydown', away)
    return () => { window.removeEventListener('pointerdown', away); window.removeEventListener('keydown', away) }
  }, [open])
  return (
    <div className="sky-show" ref={box}>
      <button aria-expanded={open} onClick={() => setOpen(!open)}>Show <span aria-hidden="true">▾</span></button>
      {open && (
        <div className="sky-menu" role="group" aria-label="Show">
          {options.map(([key, label]) => (
            <label key={key}>
              <input type="checkbox" checked={shown[key]} onChange={(e) => onChange({ ...shown, [key]: e.target.checked })} /> {label}
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

// Which target page a pop-up's button opens.
export function OpensSwitch({ page, onChange }) {
  return (
    <div className="sky-opens">
      <span>Opens</span>
      <div className="seg" role="group" aria-label="Which page a pop-up opens">
        {TARGET_PAGES.map(([key, label]) => (
          <button key={key} className={page === key ? 'on' : ''} aria-pressed={page === key}
            onClick={() => onChange(key)}>{label.replace(' Targets', '')}</button>
        ))}
      </div>
    </div>
  )
}

// card: {title, kind, rows, actions, pinned, following}. The parent places it.
export function SkyCard({ card, box, onClose, onFollow }) {
  return (
    <div className={`sky-card${card.pinned ? ' pinned' : ''}`} ref={box} role={card.pinned ? 'dialog' : 'tooltip'} aria-label={card.title}>
      <div className="sky-card-head">
        <strong>{card.title}</strong>
        {card.pinned && <button className="sky-card-close" aria-label="Close" onClick={onClose}>×</button>}
      </div>
      <div className="sky-card-kind">{card.kind}</div>
      <dl>
        {card.rows.map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      {card.pinned && (
        <div className="sky-card-acts">
          {(card.actions || []).map((act) => (
            <a key={act.label} className={`sky-act${act.primary ? ' primary' : ''}`} href={act.href}
              {...(act.blank ? { target: '_blank', rel: 'noreferrer' } : {})}>{act.label}</a>
          ))}
          <button className={`sky-card-follow${card.following ? ' on' : ''}`} aria-pressed={card.following} onClick={onFollow}>{card.following ? 'Following' : 'Follow'}</button>
        </div>
      )}
    </div>
  )
}
