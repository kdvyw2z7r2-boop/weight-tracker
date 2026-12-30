import { useEffect, useMemo, useRef, useState } from 'react'
import usePrefersReducedMotion from '../../hooks/usePrefersReducedMotion'
import { formatWeight } from '../../utils/format'
import { format, parseISO } from 'date-fns'
import { formatDateCompact, fr } from '../../utils/locale'
import { groupByMonth } from '../../utils/progressPhotos'

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1)
/** « Oct. 2026 » (frise) / « octobre 2026 » (lecteur d'écran). */
const formatMonthShort = (monthKey) => capitalize(format(parseISO(`${monthKey}-01`), 'MMM yyyy', { locale: fr }))
const formatMonthLong = (monthKey) => format(parseISO(`${monthKey}-01`), 'MMMM yyyy', { locale: fr })

const LONG_PRESS_MS = 500

/** Image de vignette : squelette pendant le chargement. */
function ThumbImage({ url, onFail }) {
  const [ready, setReady] = useState(false)

  return (
    <>
      {!ready ? (
        <span className="absolute inset-0 bg-white/8 motion-safe:animate-pulse" aria-hidden="true" />
      ) : null}
      <img
        src={url}
        alt=""
        draggable={false}
        loading="lazy"
        onLoad={() => setReady(true)}
        onError={onFail}
        className={`absolute inset-0 h-full w-full select-none object-cover ${ready ? 'opacity-100' : 'opacity-0'}`}
      />
    </>
  )
}

function TimelineItem({ photo, slot, showOptions, itemRef, onSelect, onOptions, onRetryUrl, onImageError }) {
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const longPress = useRef({ timer: null, fired: false })

  useEffect(() => () => clearTimeout(longPress.current.timer), [])

  const clearLongPress = () => {
    clearTimeout(longPress.current.timer)
    longPress.current.timer = null
  }

  const startLongPress = () => {
    clearLongPress()
    longPress.current.fired = false
    longPress.current.timer = setTimeout(() => {
      longPress.current.fired = true
      onOptions(photo)
    }, LONG_PRESS_MS)
  }

  const dateLabel = formatDateCompact(photo.date)
  // Vignette 56×100 : « … » occupe le coin haut-droit (44×44) ; ↻ passe alors sous lui, sans chevauchement.
  const RETRY_POS = showOptions ? 'top-11' : 'top-[calc(50%-10px)] -translate-y-1/2'
  const ring =
    slot === 'before' ? 'ring-2 ring-text-primary' : slot === 'after' ? 'ring-2 ring-accent' : 'ring-1 ring-white/15'
  const slotLabel = slot === 'before' ? 'Avant' : slot === 'after' ? 'Après' : null

  return (
    <li ref={itemRef} className="relative w-14 shrink-0">
      <button
        type="button"
        onClick={() => {
          if (longPress.current.fired) {
            longPress.current.fired = false
            return
          }
          onSelect(photo)
        }}
        onPointerDown={startLongPress}
        onPointerUp={clearLongPress}
        onPointerLeave={clearLongPress}
        onPointerCancel={clearLongPress}
        onContextMenu={(event) => {
          event.preventDefault()
          clearLongPress()
          onOptions(photo)
        }}
        aria-pressed={Boolean(slot)}
        aria-label={`Photo du ${dateLabel}${slotLabel ? ` (${slotLabel.toLowerCase()})` : ''}`}
        className={`press-button relative block aspect-[9/16] w-14 overflow-hidden rounded-[14px] bg-white/5 ${ring} [-webkit-touch-callout:none] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
      >
        {photo.url && !failed ? (
          <ThumbImage
            key={`${photo.url}-${attempt}`}
            url={photo.url}
            onFail={() => {
              setFailed(true)
              onImageError?.(photo)
            }}
          />
        ) : null}
        {slotLabel ? (
          <span
            className={`pointer-events-none absolute inset-x-0 bottom-0 py-0.5 text-center text-[10px] font-bold ${
              slot === 'before' ? 'bg-text-primary text-bg-primary' : 'bg-accent text-bg-primary'
            }`}
          >
            {slotLabel}
          </span>
        ) : null}
      </button>
      {!photo.url && onRetryUrl ? (
        <button
          type="button"
          onClick={() => onRetryUrl()}
          aria-label={`Réessayer de charger la photo du ${dateLabel}`}
          className={`press-button absolute left-1/2 flex h-11 w-11 -translate-x-1/2 items-center justify-center rounded-full text-[18px] text-text-secondary ${RETRY_POS}`}
        >
          ↻
        </button>
      ) : null}
      {photo.url && failed ? (
        <button
          type="button"
          onClick={() => {
            // URL peut-être expirée : nouvelle tentative + re-signature des URLs.
            setFailed(false)
            setAttempt((n) => n + 1)
            onRetryUrl?.()
          }}
          aria-label={`Réessayer de charger la photo du ${dateLabel}`}
          className={`press-button absolute left-1/2 flex h-11 w-11 -translate-x-1/2 items-center justify-center rounded-full text-[18px] text-text-secondary ${RETRY_POS}`}
        >
          ↻
        </button>
      ) : null}
      {showOptions ? (
        <button
          type="button"
          onClick={() => onOptions(photo)}
          aria-label={`Options de la photo du ${dateLabel}`}
          className="press-button absolute right-0 top-0 flex h-11 w-11 items-start justify-end p-1"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full border border-white/15 bg-black/60 text-[13px] font-bold leading-none text-text-primary">
            …
          </span>
        </button>
      ) : null}
      <p className="mt-1 text-center text-[11px] font-medium tabular-nums text-text-secondary">
        {formatWeight(photo.weight)}
      </p>
    </li>
  )
}

/**
 * Frise horizontale des photos (ancien -> récent), groupée par mois.
 * Toucher une vignette -> onSelect(photo) ; appui long ou « … » -> onOptions(photo).
 */
function PhotoTimeline({ photos, pair, activeSlot, onSelect, onOptions, onRetryUrl, onImageError }) {
  const scrollerRef = useRef(null)
  const itemRefs = useRef({})
  const hasScrolledRef = useRef(false)
  const reducedMotion = usePrefersReducedMotion()
  const groups = useMemo(() => groupByMonth(photos), [photos])

  const beforeDate = pair?.before?.date ?? null
  const afterDate = pair?.after?.date ?? null
  const focusedDate = activeSlot === 'after' ? (afterDate ?? beforeDate) : beforeDate

  // Garde la vignette du slot actif visible (centrée) sans faire défiler la page.
  useEffect(() => {
    const scroller = scrollerRef.current
    const item = focusedDate ? itemRefs.current[focusedDate] : null
    if (!scroller || !item) return
    const left = item.offsetLeft - scroller.clientWidth / 2 + item.offsetWidth / 2
    scroller.scrollTo({
      left: Math.max(0, left),
      behavior: reducedMotion || !hasScrolledRef.current ? 'auto' : 'smooth',
    })
    hasScrolledRef.current = true
  }, [focusedDate, photos, reducedMotion])

  return (
    <div
      ref={scrollerRef}
      role="group"
      aria-label="Frise des photos"
      className="relative -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 pt-1 [scrollbar-width:none] lg:[scrollbar-width:thin]"
    >
      {groups.map((group) => (
        <section key={group.monthKey} className="shrink-0" aria-label={formatMonthLong(group.monthKey)}>
          {/* Libellé court et collant : reste lisible quand la frise défile (jamais rogné). */}
          <p className="section-label sticky left-0 mb-2 w-max whitespace-nowrap pr-2" aria-hidden="true">
            {formatMonthShort(group.monthKey)}
          </p>
          <ul className="flex gap-2">
            {group.photos.map((photo) => (
              <TimelineItem
                key={`${photo.date}-${photo.url ?? ''}`}
                photo={photo}
                slot={photo.date === beforeDate ? 'before' : photo.date === afterDate ? 'after' : null}
                showOptions={photo.date === focusedDate}
                itemRef={(node) => {
                  itemRefs.current[photo.date] = node
                }}
                onSelect={onSelect}
                onOptions={onOptions}
                onRetryUrl={onRetryUrl}
                onImageError={onImageError}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

export default PhotoTimeline
