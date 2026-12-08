import { useMemo, useState } from 'react'
import GlassCard from '../ui/GlassCard'
import GlassButton from '../ui/GlassButton'
import MeasurementSheet from './MeasurementSheet'
import { localIsoDate } from '../../utils/dates'
import { latestZoneValues } from '../../utils/measurements'
import { measurementReminderText, nextMeasurement } from '../../utils/measurementSchedule'

const DISMISS_PREFIX = 'wt_measure_dismissed:'

function readDismissed(userId) {
  try {
    return userId ? window.localStorage.getItem(`${DISMISS_PREFIX}${userId}`) : null
  } catch {
    return null
  }
}

function writeDismissed(userId, date) {
  try {
    if (userId) window.localStorage.setItem(`${DISMISS_PREFIX}${userId}`, date)
  } catch {
    // Best-effort : la carte reviendra au prochain lancement.
  }
}

/**
 * Rappel dans l'app (pas de notification) : carte compacte « Mensurations » sur l'accueil, seulement
 * quand un relevé est dû ou en retard ; « Mesurer » ouvre la saisie ; masquable pour la journée.
 */
function MeasurementReminderCard({ measurements, settings, userId, onSave, className = '' }) {
  const today = localIsoDate(new Date())
  const [dismissedOn, setDismissedOn] = useState(() => readDismissed(userId))
  const [sheetOpen, setSheetOpen] = useState(false)
  const next = useMemo(
    () =>
      nextMeasurement({
        schedule: settings.measurementSchedule,
        measurements,
        challengeStartDate: settings.challengeStartDate,
        today,
      }),
    [settings.measurementSchedule, settings.challengeStartDate, measurements, today],
  )
  const lastValues = useMemo(() => latestZoneValues(measurements), [measurements])

  const visible = next && (next.status === 'due' || next.status === 'overdue') && dismissedOn !== today
  const overdue = next?.status === 'overdue'

  const dismiss = () => {
    writeDismissed(userId, today)
    setDismissedOn(today)
  }

  return (
    <>
      {visible ? (
        <GlassCard size="sm" className={`flex items-center gap-3 p-4 ${className}`} aria-label="Mensurations" data-testid="measurement-reminder">
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${overdue ? 'bg-danger/18 text-danger-text' : 'bg-accent/18 text-accent-text'}`}
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2.5" y="8" width="19" height="8" rx="2" />
              <path d="M6.5 8v3M10.5 8v4M14.5 8v3M18.5 8v4" />
            </svg>
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-text-secondary">Mensurations</p>
            <p className={`text-[17px] font-bold leading-snug tracking-[-0.01em] ${overdue ? 'text-danger-text' : 'text-text-primary'}`}>
              {measurementReminderText(next)}
            </p>
            <button
              type="button"
              onClick={dismiss}
              className="press-button -my-2 -ml-1 min-h-11 px-1 text-[13px] font-medium text-text-secondary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent"
            >
              Pas aujourd’hui
            </button>
          </div>
          <GlassButton onClick={() => setSheetOpen(true)} className="shrink-0 px-4">
            Mesurer
          </GlassButton>
        </GlassCard>
      ) : null}
      {onSave ? (
        <MeasurementSheet
          key={sheetOpen ? 'm-open' : 'm-closed'}
          open={sheetOpen}
          record={null}
          lastValues={lastValues}
          onSave={onSave}
          onClose={() => setSheetOpen(false)}
        />
      ) : null}
    </>
  )
}

export default MeasurementReminderCard
