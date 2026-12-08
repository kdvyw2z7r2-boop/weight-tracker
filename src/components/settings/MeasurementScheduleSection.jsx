import GlassCard from '../ui/GlassCard'
import SegmentedControl from '../ui/SegmentedControl'
import SettingsSection, { SettingsRow } from './SettingsSection'
import { IOSSwitch } from './WeighInSection'
import { WEEK_ORDER } from '../../utils/weighInSchedule'
import { normalizeMeasurementSchedule } from '../../utils/measurementSchedule'

const INTERVAL_OPTIONS = [
  // Libellés courts (3 segments à 390 px) ; nom accessible et résumé au-dessus en toutes lettres.
  { value: 1, label: '1 sem.', ariaLabel: 'Chaque semaine', summary: 'Chaque semaine' },
  { value: 2, label: '2 sem.', ariaLabel: 'Toutes les 2 sem.', summary: 'Toutes les 2 semaines' },
  { value: 4, label: '4 sem.', ariaLabel: 'Toutes les 4 sem.', summary: 'Toutes les 4 semaines' },
]
const DAY_LABELS = { 1: ['L', 'Lundi'], 2: ['M', 'Mardi'], 3: ['M', 'Mercredi'], 4: ['J', 'Jeudi'], 5: ['V', 'Vendredi'], 6: ['S', 'Samedi'], 0: ['D', 'Dimanche'] }

/** « Mensurations » : fréquence (1/2/4 semaines), jour préféré, rappel dans l'app (pas de notification). */
function MeasurementScheduleSection({ settings, updateSettings }) {
  const schedule = normalizeMeasurementSchedule(settings.measurementSchedule)
  const save = (patch) => updateSettings({ measurementSchedule: { ...schedule, ...patch } })

  return (
    <SettingsSection title="Mensurations" stagger={4}>
      <GlassCard className="divide-y divide-white/10 px-4">
        <div className="space-y-4 py-4">
          <div>
            <p className="text-[15px] font-medium text-text-primary">
              Fréquence · {INTERVAL_OPTIONS.find((o) => o.value === schedule.everyWeeks).summary}
            </p>
            <p className="mt-0.5 text-[13px] text-text-secondary">Recommandé : toutes les 2 semaines, le matin à jeun.</p>
          </div>
          <SegmentedControl
            ariaLabel="Fréquence des mensurations"
            value={schedule.everyWeeks}
            onChange={(everyWeeks) => save({ everyWeeks })}
            options={INTERVAL_OPTIONS}
          />
          <div>
            <p id="measurement-day-label" className="mb-2 text-[15px] font-medium text-text-primary">
              Jour du relevé
            </p>
            <div className="flex justify-between gap-1" role="radiogroup" aria-labelledby="measurement-day-label">
              {WEEK_ORDER.map((day) => {
                const on = schedule.weekday === day
                return (
                  <button
                    key={day}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={DAY_LABELS[day][1]}
                    onClick={() => save({ weekday: day })}
                    className={`press-button flex h-11 w-11 items-center justify-center rounded-full text-[15px] font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                      on ? 'bg-accent text-black' : 'bg-bg-elevated text-text-secondary'
                    }`}
                  >
                    {DAY_LABELS[day][0]}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
        <SettingsRow title="Rappel dans l’app" detail="Une carte sur l’accueil le jour du relevé">
          <IOSSwitch checked={schedule.enabled} onChange={(enabled) => save({ enabled })} label="Rappel dans l’app" />
        </SettingsRow>
      </GlassCard>
    </SettingsSection>
  )
}

export default MeasurementScheduleSection
