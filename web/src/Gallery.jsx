import { useEffect } from 'react'
import { createPortal } from 'react-dom'

// The row above the gallery and detail: tier tabs on the left, search on the right.
export function TierBar({ tiers, counts, tier, setTier, query, setQuery, placeholder }) {
  return (
    <div className="tier-bar">
      <div className="tier-tabs" role="tablist">
        {tiers.map(([key, title]) => (
          <button key={key} role="tab" aria-selected={!query && tier === key} onClick={() => { setTier(key); setQuery('') }}>
            {title}<em>{counts[key] || 0}</em>
          </button>
        ))}
      </div>
      <input id="target-search" className="search" type="search" value={query} placeholder={placeholder}
        aria-label="Search targets" onChange={(e) => setQuery(e.target.value)} />
    </div>
  )
}

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])
  // In <body>, so no animated or scrolling ancestor can trap it.
  return createPortal(
    <div className="modal-back" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-hd">
          <b>{title}</b>
          <button onClick={onClose} autoFocus>Close</button>
        </div>
        {children}
      </div>
    </div>, document.body
  )
}
