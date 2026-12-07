import { useState } from 'react'
import AccountCard from '../components/AccountCard'
import ConfirmSheet from '../components/ConfirmSheet'
import ExportButton from '../components/ExportButton'
import NumberField from '../components/NumberField'
import GlassButton from '../components/ui/GlassButton'
import GlassCard from '../components/ui/GlassCard'
import SegmentedControl from '../components/ui/SegmentedControl'
import {
  buildChallengeResetPatch,
  buildChallengeRestorePatch,
  resolveChallengeStart,
  todayIso,
} from '../utils/challenge'
import { useToast } from '../hooks/useToast'
import { describePushStatus, detectIOS } from '../lib/push'
import { formatDateShort } from '../utils/locale'
import { formatPace, formatWeight, formatWeightWithUnit } from '../utils/format'
import {
  DEFAULT_WEEKDAYS,
  INTERVAL_MAX,
  INTERVAL_MIN,
  WEEK_ORDER,
  describeSchedule,
  normalizeWeighInSchedule,
} from '../utils/weighInSchedule'

const RHYTHM_OPTIONS = [
  { value: 'daily', label: 'Tous les jours' },
  { value: 'weekdays', label: 'Jours choisis' },
  { value: 'interval', label: 'Tous les X j' },
]
const DAY_LABELS = { 1: ['L', 'Lundi'], 2: ['M', 'Mardi'], 3: ['M', 'Mercredi'], 4: ['J', 'Jeudi'], 5: ['V', 'Vendredi'], 6: ['S', 'Samedi'], 0: ['D', 'Dimanche'] }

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

const PUSH_TONES = { ok: 'text-good-text', warn: 'text-accent-text', info: 'text-text-secondary' }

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

/** Section « Pesées » : rythme (quotidien, jours choisis, intervalle), heure, alerte automatique. */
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
    <div className="animate-fade-up animate-stagger-3">
      <p className="section-label mb-2 px-1">Pesées</p>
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
        <div className="flex items-center justify-between gap-4 py-3">
          <label htmlFor="weigh-in-time" className="text-[15px] font-medium text-text-primary">
            Heure de la pesée
          </label>
          <input
            id="weigh-in-time"
            type="time"
            value={schedule.time}
            onChange={(event) => event.target.value && save({ time: event.target.value })}
            className="glass-field h-11 w-[132px] px-3 text-center text-base tabular-nums [color-scheme:dark]"
          />
        </div>
        <div className="flex items-center justify-between gap-4 py-3.5">
          <div>
            <p className="text-[15px] font-medium text-text-primary">Alerte automatique</p>
            <p className="mt-0.5 text-[13px] text-text-secondary">Les jours de pesée, à l’heure choisie</p>
          </div>
          <IOSSwitch checked={settings.reminderEnabled} onChange={onReminderToggle} label="Alerte automatique" />
        </div>
        <PushStatus status={push?.status} enabled={settings.reminderEnabled} busy={push?.busy} onEnable={onEnablePush} onTest={onTestPush} />
      </GlassCard>
    </div>
  )
}

function IOSSwitch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`press-button relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full border transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        checked ? 'border-transparent bg-accent' : 'border-transparent bg-[#39393d]'
      }`}
    >
      <span
        className={`inline-block h-[27px] w-[27px] transform rounded-full bg-white shadow-md transition duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] ${
          checked ? 'translate-x-[21px]' : 'translate-x-px'
        }`}
      />
    </button>
  )
}

function ChallengeCard({ entries, settings, updateSettings }) {
  const [date, setDate] = useState(todayIso())
  const today = todayIso()
  const start = resolveChallengeStart(settings, entries)
  const isCustom = Boolean(settings.challengeStartDate)

  const { show } = useToast()
  const [confirming, setConfirming] = useState(null)
  const restartLabel = date === today ? "aujourd'hui" : `le ${formatDateShort(date)}`

  const doRestart = async () => {
    setConfirming(null)
    try {
      await updateSettings(buildChallengeResetPatch(entries, date, settings))
    } catch {
      show('Impossible de redémarrer le défi pour le moment.', { tone: 'error' })
    }
  }

  const doRestoreOrigin = async () => {
    setConfirming(null)
    try {
      await updateSettings(buildChallengeRestorePatch(entries, settings))
    } catch {
      show('Impossible de reprendre le défi pour le moment.', { tone: 'error' })
    }
  }

  return (
    <div className="animate-fade-up animate-stagger-2">
      <p className="section-label mb-2 px-1">Défi</p>
      <GlassCard className="space-y-4 p-4">
        <div>
          <p className="text-[15px] font-medium text-text-primary">Point de départ</p>
          <p className="mt-0.5 text-[13px] text-text-secondary">
            {start
              ? `${formatDateShort(start.startDate)} · ${formatWeightWithUnit(start.startWeight, settings.unit)}`
              : 'Aucune pesée pour le moment'}
          </p>
        </div>
        <div>
          <label htmlFor="challenge-date" className="mb-2 block text-sm text-text-secondary">
            Nouvelle date de départ
          </label>
          <input
            id="challenge-date"
            type="date"
            value={date}
            max={today}
            onChange={(event) => setDate(event.target.value || today)}
            className="glass-field h-12 w-full px-4 text-base [color-scheme:dark]"
          />
        </div>
        <GlassButton
          variant="secondary"
          onClick={() => setConfirming('restart')}
          disabled={!entries.length}
          className="w-full"
        >
          Recommencer le défi à zéro
        </GlassButton>
        {isCustom ? (
          <button
            type="button"
            onClick={() => setConfirming('restore')}
            className="press-button min-h-11 w-full text-center text-[14px] font-medium text-accent-text underline-offset-2 hover:underline"
          >
            Reprendre depuis la première pesée
          </button>
        ) : null}
      </GlassCard>
      <ConfirmSheet
        open={confirming === 'restart'}
        title={`Recommencer le défi ${restartLabel} ?`}
        message="Le départ, la progression et le plan repartiront de cette date. Vos pesées et photos sont conservées dans l'historique."
        confirmLabel="Recommencer"
        tone="danger"
        onConfirm={doRestart}
        onCancel={() => setConfirming(null)}
      />
      <ConfirmSheet
        open={confirming === 'restore'}
        title="Reprendre depuis la première pesée ?"
        message="Le point de départ redeviendra votre toute première pesée."
        confirmLabel="Reprendre"
        onConfirm={doRestoreOrigin}
        onCancel={() => setConfirming(null)}
      />
    </div>
  )
}

function SettingsScreen({ entriesApi, settings, updateSettings, onEditPlan, push }) {
  const { show } = useToast()
  const [isClearOpen, setIsClearOpen] = useState(false)

  const doClear = async () => {
    setIsClearOpen(false)
    try {
      await entriesApi.clearEntries()
    } catch {
      show("Impossible d'effacer les données pour le moment.", { tone: 'error' })
    }
  }

  const onUnitChange = async (nextUnit) => {
    if (nextUnit === settings.unit) return

    try {
      await entriesApi.convertAllUnits(nextUnit)
    } catch {
      show('Impossible de convertir les données pour le moment.', { tone: 'error' })
    }
  }

  const onEnablePush = async () => {
    if (!push) return
    const status = await push.enable()
    if (status === 'subscribed') show('Notifications activées sur cet appareil.')
  }

  const onReminderToggle = async (enabled) => {
    if (!enabled) {
      updateSettings({ reminderEnabled: false })
      return
    }
    // Dans le geste du toggle, avant tout await : permission puis abonnement push
    // (repli : simple permission pour l'alerte locale).
    let pending = null
    if (push && push.status !== 'unsupported' && push.status !== 'needs-install') {
      pending = onEnablePush()
    } else if ('Notification' in window && Notification.permission === 'default') {
      pending = Notification.requestPermission().catch(() => {})
    }
    updateSettings({ reminderEnabled: true })
    await pending
  }

  const onTestPush = async () => {
    const ok = await push?.test()
    if (!ok) show("Impossible d'afficher la notification sur cet appareil.", { tone: 'error' })
  }


  return (
    <section className="space-y-4">
      <div className="animate-fade-up">
        <h2 className="screen-title">Réglages</h2>
        <p className="screen-subtitle">Profil et préférences</p>
      </div>

      <div className="animate-fade-up animate-stagger-1">
        <p className="section-label mb-2 px-1">Profil</p>
        <GlassCard className="space-y-4 p-4">
          <NumberField
            label="Taille (cm)"
            value={settings.height}
            min={120}
            max={230}
            decimals={0}
            format={(v) => String(Math.round(Number(v)))}
            onCommit={(height) => updateSettings({ height, profileSetAt: settings.profileSetAt ?? Date.now() })}
          />
          <NumberField
            label={`Poids cible (${settings.unit})`}
            value={settings.targetWeight}
            min={settings.unit === 'lbs' ? 66 : 30}
            max={settings.unit === 'lbs' ? 550 : 250}
            decimals={1}
            format={formatWeight}
            onCommit={(targetWeight) => updateSettings({ targetWeight, profileSetAt: settings.profileSetAt ?? Date.now() })}
          />
          <SegmentedControl
            ariaLabel="Unité"
            value={settings.unit}
            onChange={onUnitChange}
            options={[
              { value: 'kg', label: 'kg' },
              { value: 'lbs', label: 'lbs' },
            ]}
          />
        </GlassCard>
      </div>

      <ChallengeCard entries={entriesApi.entries} settings={settings} updateSettings={updateSettings} />

      <div className="animate-fade-up animate-stagger-2">
        <p className="section-label mb-2 px-1">Plan de poids</p>
        <GlassCard className="space-y-4 p-4">
          <div>
            <p className="text-[15px] font-medium text-text-primary">Rythme et points de contrôle</p>
            <p className="mt-0.5 text-[13px] text-text-secondary">
              {settings.weeklyPace != null
                ? `Rythme actuel : ${formatPace(settings.weeklyPace, settings.unit)}`
                : 'Aucun rythme défini'}
            </p>
          </div>
          <GlassButton variant="secondary" onClick={onEditPlan} className="w-full">
            {settings.weeklyPace != null ? 'Ajuster le plan de poids' : 'Configurer le plan de poids'}
          </GlassButton>
        </GlassCard>
      </div>

      <WeighInSection
        settings={settings}
        updateSettings={updateSettings}
        onReminderToggle={onReminderToggle}
        push={push}
        onEnablePush={onEnablePush}
        onTestPush={onTestPush}
      />

      <AccountCard userId={entriesApi.userId} />

      <div className="animate-fade-up animate-stagger-4">
        <p className="section-label mb-2 px-1">Données</p>
        <GlassCard className="divide-y divide-white/10 overflow-hidden">
          <ExportButton onExport={entriesApi.exportCSV} label="Exporter en CSV" />
          <ExportButton onExport={() => entriesApi.exportJSON(settings)} label="Exporter en JSON" />
          <label className="press-button flex min-h-12 cursor-pointer items-center justify-between gap-3 px-4 text-[15px] text-text-primary transition duration-200 focus-within:outline-2 focus-within:outline-accent">
            Importer un fichier JSON
            <span aria-hidden="true" className="text-[17px] text-text-secondary">
              ›
            </span>
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={async (event) => {
                const file = event.target.files?.[0]
                if (!file) return
                try {
                  await entriesApi.importJSON(file)
                  show('Import terminé avec succès.', { tone: 'success' })
                } catch {
                  show("Fichier d'import invalide.", { tone: 'error' })
                }
              }}
            />
          </label>
        </GlassCard>
      </div>

      <div className="animate-fade-up animate-stagger-5">
        <p className="section-label mb-2 px-1">Zone de danger</p>
        <GlassButton variant="danger" size="lg" onClick={() => setIsClearOpen(true)} className="w-full">
          Effacer toutes les données
        </GlassButton>
        <ConfirmSheet
          open={isClearOpen}
          title="Effacer toutes les données ?"
          message="Cette action est irréversible."
          confirmLabel="Tout effacer"
          tone="danger"
          onConfirm={doClear}
          onCancel={() => setIsClearOpen(false)}
        />
      </div>
    </section>
  )
}

export default SettingsScreen
