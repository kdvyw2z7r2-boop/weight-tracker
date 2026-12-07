import { useEffect, useId, useRef, useState } from 'react'

/**
 * Mode de comparaison dans un menu compact : bouton « Côte à côte ▾ » ouvrant une petite liste
 * (menuitemradio). Échap / toucher à l'extérieur ferme ; le focus revient au bouton.
 */
function CompareModeMenu({ options, value, onChange }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const buttonRef = useRef(null)
  const itemRefs = useRef([])
  const menuId = useId()
  const current = options.find((option) => option.value === value) ?? options[0]

  useEffect(() => {
    if (!open) return undefined
    const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value))
    itemRefs.current[selectedIndex]?.focus()
    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open, options, value])

  const onMenuKeyDown = (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = itemRefs.current.filter(Boolean)
    const index = items.indexOf(document.activeElement)
    const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
    items[next]?.focus()
  }

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Mode de comparaison : ${current.label}`}
        onClick={() => setOpen((value) => !value)}
        className="press-button glass-pill flex min-h-11 items-center gap-1 whitespace-nowrap px-3 text-[13px] font-semibold text-text-primary"
      >
        {current.label}
        <span aria-hidden="true" className="text-[10px] text-text-secondary">
          ▾
        </span>
      </button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Mode de comparaison"
          onKeyDown={onMenuKeyDown}
          className="absolute right-0 top-[calc(100%+6px)] z-30 w-44 overflow-hidden rounded-[16px] bg-bg-elevated py-1 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.9)]"
        >
          {options.map((option, index) => {
            const selected = option.value === value
            return (
              <button
                key={option.value}
                ref={(node) => {
                  itemRefs.current[index] = node
                }}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => {
                  onChange(option.value)
                  setOpen(false)
                  buttonRef.current?.focus()
                }}
                className="flex min-h-11 w-full items-center justify-between px-4 text-left text-[15px] text-text-primary outline-none focus-visible:bg-bg-raised"
              >
                {option.label}
                {selected ? (
                  <span aria-hidden="true" className="font-semibold text-accent-text">
                    ✓
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

export default CompareModeMenu
