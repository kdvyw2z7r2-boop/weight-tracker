import { useEffect, useMemo, useState } from 'react'
import GlassCard from './ui/GlassCard'
import GlassButton from './ui/GlassButton'
import { describeNextWeighIn, describeSchedule, nextWeighIn } from '../utils/weighInSchedule'

const TONE = {
  overdue: { icon: 'bg-danger/18 text-danger-text', title: 'text-danger-text' },
  done: { icon: 'bg-good/16 text-good-text', title: 'text-text-primary' },
  today: { icon: 'bg-accent/18 text-accent-text', title: 'text-text-primary' },
  later: { icon: 'bg-bg-elevated text-text-secondary', title: 'text-text-primary' },
}

/** Heure courante, rafraîchie chaque minute et au retour au premier plan (bascule de jour). */
function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const tick = () => setNow(new Date())
    const timer = setInterval(tick, 60000)
    const onVisible = () => document.visibilityState === 'visible' && tick()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
  return now
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z" />
      <path d="M10 20.5a2 2 0 0 0 4 0" />
    </svg>
  )
}

/** Carte « Prochaine pesée » : échéance selon le rythme choisi, état de l'alerte, pesée en un toucher. */
function NextWeighInCard({ entries, settings, onAdd, className = '' }) {
  const now = useNow()
  const next = useMemo(
    () => nextWeighIn({ schedule: settings.weighInSchedule, entries, now }),
    [settings.weighInSchedule, entries, now],
  )
  const { title, subtitle, tone } = describeNextWeighIn(next, now)
  const style = TONE[tone]
  const due = tone === 'today' || tone === 'overdue'

  return (
    <GlassCard size="sm" className={`flex items-center gap-3 p-4 ${className}`} aria-label="Prochaine pesée">
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${style.icon}`} aria-hidden="true">
        {tone === 'done' ? (
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3.5" y="5" width="17" height="15.5" rx="3.5" />
            <path d="M3.5 10h17M8 3v4M16 3v4" />
          </svg>
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-text-secondary">Prochaine pesée</p>
        <p className={`text-[17px] font-bold leading-snug tracking-[-0.01em] ${style.title}`}>{title}</p>
        <p className="flex flex-wrap items-center gap-x-1.5 text-[13px] leading-snug text-text-secondary">
          <span>{subtitle ?? describeSchedule(settings.weighInSchedule)}</span>
          {settings.reminderEnabled ? (
            <span className="inline-flex items-center" title="Alerte activée">
              <BellIcon />
              <span className="sr-only">Alerte activée</span>
            </span>
          ) : null}
        </p>
      </div>
      {tone !== 'done' ? (
        <GlassButton variant={due ? 'primary' : 'secondary'} onClick={() => onAdd?.()} className="shrink-0 px-4">
          Peser
        </GlassButton>
      ) : null}
    </GlassCard>
  )
}

export default NextWeighInCard
