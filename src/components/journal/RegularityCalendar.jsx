import { useId, useMemo, useState } from 'react'
import GlassCard from '../ui/GlassCard'
import { buildMonthCalendar, monthNavBounds, shiftMonth } from '../../utils/journal'
import { localIsoDate } from '../../utils/dates'
import { formatDateEntry } from '../../utils/locale'

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
const COLLAPSE_KEY = 'wt_journal_calendar_collapsed'

function readCollapsed() {
  try {
    return window.localStorage.getItem(COLLAPSE_KEY) === '1'
  } catch {
    return false
  }
}

function writeCollapsed(value) {
  try {
    window.localStorage.setItem(COLLAPSE_KEY, value ? '1' : '0')
  } catch {
    // Préférence d'affichage : best-effort.
  }
}

function Chevron({ direction }) {
  const d = { left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', down: 'M5 9l7 7 7-7', up: 'M5 15l7-7 7 7' }[direction]
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

function dayDescription(cell) {
  const parts = [formatDateEntry(cell.date).replace(/ \d{4}$/, '')]
  if (cell.isToday) parts.push('aujourd’hui')
  if (cell.weighed) parts.push('pesé')
  else if (cell.missed) parts.push('prévu, non pesé')
  else if (cell.pending) parts.push('pesée prévue')
  if (cell.photo) parts.push('photo')
  if (cell.outside) parts.push('hors défi')
  if (!cell.weighed && !cell.future) parts.push('ajouter une pesée')
  return parts.join(', ')
}

function DayCell({ cell, onSelect }) {
  const disabled = cell.future
  const base = 'relative flex h-9 w-9 items-center justify-center rounded-full text-[14px] font-semibold tabular-nums'
  let look = 'text-text-primary'
  if (cell.weighed) look = 'bg-accent text-bg-primary'
  else if (cell.missed || cell.pending) look = 'text-text-primary ring-[1.5px] ring-inset ring-text-tertiary/70'
  else if (cell.future) look = 'text-text-tertiary'
  const today = cell.isToday ? 'outline outline-2 outline-offset-2 outline-text-primary' : ''
  const dim = cell.outside ? 'opacity-40' : ''

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onSelect(cell)}
      aria-label={dayDescription(cell)}
      className="press-button flex h-11 w-full items-center justify-center disabled:cursor-default focus-visible:outline-none [&:focus-visible>span]:ring-2 [&:focus-visible>span]:ring-accent"
    >
      <span className={`${base} ${look} ${today} ${dim}`}>
        {cell.day}
        {cell.photo ? (
          <span
            className={`absolute bottom-[3px] left-1/2 h-1 w-1 -translate-x-1/2 rounded-full ${cell.weighed ? 'bg-bg-primary' : 'bg-text-primary'}`}
            aria-hidden="true"
          />
        ) : null}
      </span>
    </button>
  )
}

/**
 * Calendrier de régularité (onglet Journal) : pastille orange = pesé, anneau gris = prévu non pesé,
 * point = photo, contour = aujourd'hui, atténué = hors défi. Mois navigables du début du défi au mois
 * courant ; repliable. Toucher un jour pesé → `onSelectEntry(date)`, un jour vide passé → `onAddForDate(date)`.
 */
function RegularityCalendar({ entries, schedule, photoDates, challengeStart, onSelectEntry, onAddForDate, className = '' }) {
  const now = new Date()
  const todayMonth = localIsoDate(now).slice(0, 7)
  const firstEntryDate = entries.length ? entries.at(-1).date : null
  const bounds = monthNavBounds({ challengeStart, firstEntryDate, now })
  const [month, setMonth] = useState(todayMonth)
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const gridId = useId()

  const calendar = useMemo(
    () => buildMonthCalendar({ month, entries, schedule, photoDates, challengeStart, now: new Date() }),
    [month, entries, schedule, photoDates, challengeStart],
  )
  const { done, expected } = calendar.adherence

  const toggle = () => {
    setCollapsed((value) => {
      writeCollapsed(!value)
      return !value
    })
  }

  const select = (cell) => {
    if (cell.weighed) onSelectEntry?.(cell.date)
    else if (!cell.future) onAddForDate?.(cell.date)
  }

  return (
    <GlassCard as="section" aria-label="Calendrier de régularité" className={`px-3 pb-2 pt-3 ${className}`}>
      <div className="flex items-center gap-1 pl-2">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={!collapsed}
          aria-controls={gridId}
          className="press-button flex min-h-11 min-w-0 flex-1 items-center gap-1.5 text-left"
        >
          <span className="min-w-0">
            <span className="block text-[17px] font-bold tracking-[-0.01em] text-text-primary">{calendar.title}</span>
            <span className="block text-[13px] font-medium tabular-nums text-text-secondary">
              {expected > 0 ? `${done}/${expected} jour${expected > 1 ? 's' : ''} prévu${expected > 1 ? 's' : ''}` : 'Aucune pesée prévue ce mois-ci'}
            </span>
          </span>
          <span className="ml-auto text-text-secondary">
            <Chevron direction={collapsed ? 'down' : 'up'} />
          </span>
          <span className="sr-only">{collapsed ? 'Afficher le calendrier' : 'Masquer le calendrier'}</span>
        </button>
        {!collapsed ? (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              className="glass-icon-btn press-button disabled:opacity-30"
              onClick={() => setMonth((m) => shiftMonth(m, -1))}
              disabled={month <= bounds.min}
              aria-label="Mois précédent"
            >
              <Chevron direction="left" />
            </button>
            <button
              type="button"
              className="glass-icon-btn press-button disabled:opacity-30"
              onClick={() => setMonth((m) => shiftMonth(m, 1))}
              disabled={month >= bounds.max}
              aria-label="Mois suivant"
            >
              <Chevron direction="right" />
            </button>
          </div>
        ) : null}
      </div>

      {!collapsed ? (
        <div id={gridId} className="mt-1">
          <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-text-tertiary" aria-hidden="true">
            {WEEKDAYS.map((label, index) => (
              <span key={index} className="py-1">
                {label}
              </span>
            ))}
          </div>
          {calendar.weeks.map((week, index) => (
            <div key={index} className="grid grid-cols-7">
              {week.map((cell, dayIndex) =>
                cell ? <DayCell key={cell.date} cell={cell} onSelect={select} /> : <span key={`empty-${dayIndex}`} />,
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-2 pb-1 pt-2 text-[12px] text-text-secondary" aria-hidden="true">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-accent" />Pesé</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full ring-[1.5px] ring-inset ring-text-tertiary/70" />Prévu</span>
            <span className="flex items-center gap-1.5"><span className="h-1 w-1 rounded-full bg-text-primary" />Photo</span>
          </div>
        </div>
      ) : null}
    </GlassCard>
  )
}

export default RegularityCalendar
