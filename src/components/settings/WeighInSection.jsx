import GlassButton from '../ui/GlassButton'
import GlassCard from '../ui/GlassCard'
import SegmentedControl from '../ui/SegmentedControl'
import SettingsSection, { SettingsRow } from './SettingsSection'
import { describePushStatus, detectIOS } from '../../lib/push'
import { splitTime, timeSelectOptions } from '../../utils/settingsForm'
import {
  DEFAULT_WEEKDAYS,
  INTERVAL_MAX,
  INTERVAL_MIN,
  WEEK_ORDER,
  describeSchedule,
  normalizeWeighInSchedule,
} from '../../utils/weighInSchedule'

const RHYTHM_OPTIONS = [
  { value: 'daily', label: 'Chaque jour' },
  { value: 'weekdays', label: 'Jours choisis' },
  { value: 'interval', label: 'Intervalle' },
]
const DAY_LABELS = { 1: ['L', 'Lundi'], 2: ['M', 'Mardi'], 3: ['M', 'Mercredi'], 4: ['J', 'Jeudi'], 5: ['V', 'Vendredi'], 6: ['S', 'Samedi'], 0: ['D', 'Dimanche'] }
const PUSH_TONES = { ok: 'text-good-text', warn: 'text-accent-text', info: 'text-text-secondary' }
const SELECT_CLASS =
  'glass-field h-11 w-[64px] appearance-none text-center text-base font-semibold tabular-nums [color-scheme:dark] [text-align-last:center]'

function StepperButton({ label, onClick, disabled, children }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="press-button flex h-11 w-11 items-center justify-center rounded-full bg-bg-elevated text-[22px] font-medium text-text-primary disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-accent"
    >
      {children}
    </button>
  )
}

export function IOSSwitch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`press-button relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        checked ? 'bg-accent' : 'bg-bg-raised'
      }`}
    >
      <span
        className={`inline-block h-[27px] w-[27px] transform rounded-full bg-white shadow-md transition duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] ${
          checked ? 'translate-x-[22px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  )
}

/** Heure de pesée en 24 h (deux listes) : lisible partout, sans « AM/PM » tronqué. */
function TimeSelect({ value, onChange }) {
  const { hour, minute } = splitTime(value)
  const { hours, minutes } = timeSelectOptions(value)
  return (
    <div className="flex shrink-0 items-center gap-1" role="group" aria-labelledby="weigh-in-time-label">
      <select aria-label="Heure" value={hour} onChange={(e) => onChange(`${e.target.value}:${minute}`)} className={SELECT_CLASS}>
        {hours.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      <span aria-hidden="true" className="text-[17px] font-semibold text-text-secondary">
        :
      </span>
      <select aria-label="Minutes" value={minute} onChange={(e) => onChange(`${hour}:${e.target.value}`)} className={SELECT_CLASS}>
        {minutes.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
    </div>
  )
}

/** Statut des notifications push de cet appareil + boutons « Activer » / « Tester la notification ». */
function PushStatus({ status = 'default', enabled, busy, onEnable, onTest }) {
  const info = describePushStatus(status, { enabled, ios: detectIOS() })
  return (
    <div className="space-y-3 py-3.5">
      <p data-testid="push-status" role="status" className={`text-[13px] leading-relaxed ${PUSH_TONES[info.tone] ?? PUSH_TONES.info}`}>
        {info.text}
      </p>
      {info.canEnable || info.canTest ? (
        <div className="flex flex-wrap gap-2">
          {info.canEnable ? (
            <GlassButton onClick={onEnable} disabled={busy} className="flex-1">
              Activer sur cet appareil
            </GlassButton>
          ) : null}
          {info.canTest ? (
            <GlassButton variant="secondary" onClick={onTest} className="flex-1">
              Tester la notification
            </GlassButton>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/** « Pesées & alertes » : rythme (quotidien, jours choisis, intervalle), heure 24 h, alerte automatique. */
function WeighInSection({ settings, updateSettings, onReminderToggle, push, onEnablePush, onTestPush }) {
  const schedule = normalizeWeighInSchedule(settings.weighInSchedule, settings.reminderTime)
  // reminderTime suit l'heure du rythme (compatibilité avec les anciennes versions).
  const save = (patch) => {
    const next = { ...schedule, ...patch }
    updateSettings(patch.time ? { weighInSchedule: next, reminderTime: patch.time } : { weighInSchedule: next })
  }
  const toggleDay = (day) => {
    const has = schedule.days.includes(day)
    if (has && schedule.days.length === 1) return
    save({ days: has ? schedule.days.filter((d) => d !== day) : [...schedule.days, day].sort((a, b) => a - b) })
  }

  return (
    <SettingsSection title="Pesées & alertes" stagger={3}>
      <GlassCard className="divide-y divide-white/10 px-4">
        <div className="space-y-4 py-4">
          <div>
            <p className="text-[15px] font-medium text-text-primary">Rythme</p>
            <p className="mt-0.5 text-[13px] text-text-secondary">{describeSchedule(schedule)}</p>
          </div>
          <SegmentedControl
            ariaLabel="Rythme des pesées"
            value={schedule.mode}
            onChange={(mode) => save({ mode, ...(mode === 'weekdays' && !schedule.days.length ? { days: DEFAULT_WEEKDAYS } : {}) })}
            options={RHYTHM_OPTIONS}
          />
          {schedule.mode === 'weekdays' ? (
            <div className="flex justify-between gap-1" role="group" aria-label="Jours de pesée">
              {WEEK_ORDER.map((day) => {
                const on = schedule.days.includes(day)
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={on}
                    aria-label={DAY_LABELS[day][1]}
                    onClick={() => toggleDay(day)}
                    className={`press-button flex h-11 w-11 items-center justify-center rounded-full text-[15px] font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                      on ? 'bg-accent text-black' : 'bg-bg-elevated text-text-secondary'
                    }`}
                  >
                    {DAY_LABELS[day][0]}
                  </button>
                )
              })}
            </div>
          ) : null}
          {schedule.mode === 'interval' ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-[15px] text-text-primary" aria-live="polite">
                Tous les <span className="font-bold tabular-nums">{schedule.every}</span> jours
              </p>
              <div className="flex items-center gap-2">
                <StepperButton label="Moins de jours" onClick={() => save({ every: schedule.every - 1 })} disabled={schedule.every <= INTERVAL_MIN}>
                  −
                </StepperButton>
                <StepperButton label="Plus de jours" onClick={() => save({ every: schedule.every + 1 })} disabled={schedule.every >= INTERVAL_MAX}>
                  +
                </StepperButton>
              </div>
            </div>
          ) : null}
        </div>
        <div className="flex min-h-14 items-center justify-between gap-3 py-3">
          <p id="weigh-in-time-label" className="text-[15px] font-medium text-text-primary">
            Heure de la pesée
          </p>
          <TimeSelect value={schedule.time} onChange={(time) => save({ time })} />
        </div>
        <SettingsRow title="Alerte automatique" detail="Les jours de pesée, à l’heure choisie">
          <IOSSwitch checked={settings.reminderEnabled} onChange={onReminderToggle} label="Alerte automatique" />
        </SettingsRow>
        <PushStatus status={push?.status} enabled={settings.reminderEnabled} busy={push?.busy} onEnable={onEnablePush} onTest={onTestPush} />
      </GlassCard>
    </SettingsSection>
  )
}

export default WeighInSection
