import { useEffect, useRef, useState } from 'react'
import { entryDayLabel, formatEntryDelta, isZeroDelta } from '../utils/journal'
import { formatWeight } from '../utils/format'
import usePrefersReducedMotion from '../hooks/usePrefersReducedMotion'

const ACTION_WIDTH = 96
const OPEN_THRESHOLD = 56
const LONG_PRESS_MS = 500
const MOVE_TOLERANCE = 8

function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M4 8h3l1.5-2h7L17 8h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z" strokeLinejoin="round" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h16M9 7V4.5h6V7M6.5 7l.8 12.5h9.4L17.5 7M10 11v5M14 11v5" />
    </svg>
  )
}

/**
 * Ligne compacte du journal : date, note, poids, écart vs pesée précédente (couleur selon l'objectif,
 * neutre à 0,0). Toucher = modifier ; glisser à gauche ou appui long = révéler « Supprimer ».
 * À la souris sur grand écran : une corbeille apparaît au survol de la ligne ou au focus clavier.
 */
function EntryCard({
  entry,
  delta = null,
  isGood = () => null,
  unit = 'kg',
  hasPhoto = false,
  beforeChallenge = false,
  highlighted = false,
  onEdit,
  onDelete,
  onPhotoPress,
}) {
  const reducedMotion = usePrefersReducedMotion()
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const gesture = useRef(null)
  const longPressTimer = useRef(null)
  const suppressClick = useRef(false)
  const open = offset <= -ACTION_WIDTH + 1

  const good = isZeroDelta(delta) ? null : isGood(delta)
  const deltaTone = good === true ? 'text-good-text' : good === false ? 'text-danger-text' : 'text-text-secondary'
  const dayLabel = entryDayLabel(entry.date)

  useEffect(() => () => clearTimeout(longPressTimer.current), [])

  const onPointerDown = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    gesture.current = { x: event.clientX, y: event.clientY, start: offset, axis: null }
    suppressClick.current = false
    clearTimeout(longPressTimer.current)
    longPressTimer.current = setTimeout(() => {
      if (gesture.current && !gesture.current.axis) {
        suppressClick.current = true
        setOffset(-ACTION_WIDTH)
        navigator.vibrate?.(10)
      }
    }, LONG_PRESS_MS)
  }

  const onPointerMove = (event) => {
    const g = gesture.current
    if (!g) return
    const dx = event.clientX - g.x
    const dy = event.clientY - g.y
    if (!g.axis) {
      if (Math.abs(dx) < MOVE_TOLERANCE && Math.abs(dy) < MOVE_TOLERANCE) return
      g.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
      clearTimeout(longPressTimer.current)
      if (g.axis === 'x') {
        setDragging(true)
        event.currentTarget.setPointerCapture?.(event.pointerId)
      }
    }
    if (g.axis === 'x') setOffset(Math.max(-ACTION_WIDTH * 1.3, Math.min(0, g.start + dx)))
  }

  const endGesture = () => {
    clearTimeout(longPressTimer.current)
    const g = gesture.current
    gesture.current = null
    if (g?.axis === 'x') {
      suppressClick.current = true
      setDragging(false)
      setOffset((value) => (value < -OPEN_THRESHOLD ? -ACTION_WIDTH : 0))
    }
  }

  const handleClick = () => {
    if (suppressClick.current) {
      suppressClick.current = false
      return
    }
    if (offset !== 0) setOffset(0)
    else onEdit?.(entry)
  }

  const transition = dragging || reducedMotion ? '' : 'transition-transform duration-200 ease-out'

  return (
    <div
      id={`entry-${entry.date}`}
      className="group relative scroll-mt-24 overflow-hidden"
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="absolute inset-y-0 right-0 flex items-stretch" style={{ width: ACTION_WIDTH }} aria-hidden={!open}>
        <button
          type="button"
          tabIndex={open ? 0 : -1}
          onClick={() => {
            setOffset(0)
            onDelete?.(entry.id)
          }}
          className="flex w-full items-center justify-center bg-danger/20 text-[14px] font-semibold text-danger-text"
        >
          Supprimer
        </button>
      </div>

      <div
        data-entry-row
        className={`relative flex min-h-[56px] touch-pan-y select-none items-center gap-3 px-4 py-2.5 ${highlighted ? 'bg-bg-elevated' : 'bg-bg-card'} ${transition}`}
        style={{ transform: `translateX(${offset}px)` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endGesture}
        onPointerCancel={endGesture}
      >
        <button
          type="button"
          onClick={handleClick}
          className="press-button flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          aria-label={`${dayLabel}, ${formatWeight(entry.weight)} ${unit}${delta != null ? `, ${formatEntryDelta(delta, unit)}` : ''}${entry.note ? `, ${entry.note}` : ''}. Modifier`}
        >
          <span className="min-w-0 flex-1">
            <span className={`block text-[15px] font-semibold ${beforeChallenge ? 'text-text-secondary' : 'text-text-primary'}`}>
              {dayLabel}
            </span>
            {entry.note ? <span className="block truncate text-[13px] text-text-secondary">{entry.note}</span> : null}
          </span>
          <span className="shrink-0 text-right">
            <span className="block whitespace-nowrap text-[17px] font-bold tabular-nums text-text-primary">
              {formatWeight(entry.weight)}
              <span className="ml-0.5 text-[13px] font-medium text-text-secondary">{unit}</span>
            </span>
            {delta != null ? (
              <span className={`block whitespace-nowrap text-[12px] font-semibold tabular-nums ${deltaTone}`}>
                {formatEntryDelta(delta, unit)}
              </span>
            ) : null}
          </span>
        </button>
        {hasPhoto ? (
          <button
            type="button"
            onClick={() => onPhotoPress?.(entry)}
            className="press-button -mr-2 flex h-11 w-9 shrink-0 items-center justify-center text-accent-text"
            aria-label={`Voir la photo du ${dayLabel}`}
          >
            <CameraIcon />
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => onDelete?.(entry.id)}
          className="press-button -mr-2 hidden h-11 w-9 shrink-0 items-center justify-center rounded-lg text-danger-text opacity-0 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-accent group-hover:opacity-100 lg:pointer-fine:flex"
          aria-label={`Supprimer la pesée du ${dayLabel}`}
          title="Supprimer"
        >
          <TrashIcon />
        </button>
      </div>
    </div>
  )
}

export default EntryCard
