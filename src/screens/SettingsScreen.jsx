import { useState } from 'react'
import AccountCard from '../components/AccountCard'
import ConfirmSheet from '../components/ConfirmSheet'
import ExportButton from '../components/ExportButton'
import GlassButton from '../components/ui/GlassButton'
import GlassCard from '../components/ui/GlassCard'
import MeasurementScheduleSection from '../components/settings/MeasurementScheduleSection'
import ChallengePlanSection from '../components/settings/ChallengePlanSection'
import ProfileSection from '../components/settings/ProfileSection'
import SettingsSection from '../components/settings/SettingsSection'
import WeighInSection from '../components/settings/WeighInSection'
import { useToast } from '../hooks/useToast'
import { isProfileSet } from '../utils/challengeStats'

function SettingsScreen({ entriesApi, settings, stats, updateSettings, onGoToPlan, push }) {
  const { show } = useToast()
  const [isClearOpen, setIsClearOpen] = useState(false)
  const profileComplete = stats?.profileComplete ?? isProfileSet(settings)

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
    <section className="space-y-7">
      <div className="animate-fade-up">
        <h2 className="screen-title">Réglages</h2>
        <p className="screen-subtitle">Profil, défi et préférences</p>
      </div>

      <div className="space-y-7 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
        <div className="space-y-7">
          <ProfileSection
            settings={settings}
            profileComplete={profileComplete}
            updateSettings={updateSettings}
            onUnitChange={onUnitChange}
          />

          <ChallengePlanSection
            entries={entriesApi.entries}
            settings={settings}
            updateSettings={updateSettings}
            onGoToPlan={onGoToPlan}
          />

          <WeighInSection
            settings={settings}
            updateSettings={updateSettings}
            onReminderToggle={onReminderToggle}
            push={push}
            onEnablePush={onEnablePush}
            onTestPush={onTestPush}
          />
        </div>

        <div className="space-y-7">
          <MeasurementScheduleSection settings={settings} updateSettings={updateSettings} />

          <SettingsSection title="Données" stagger={5}>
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
          </SettingsSection>

          <AccountCard userId={entriesApi.userId} />

          <details className="group animate-fade-up animate-stagger-6">
            <summary className="press-button flex min-h-11 cursor-pointer list-none items-center [&::-webkit-details-marker]:hidden justify-between gap-3 rounded-2xl px-4 text-[15px] font-medium text-text-secondary focus-visible:outline-2 focus-visible:outline-accent">
              Options avancées
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="transition-transform duration-200 group-open:rotate-90">
                <path d="M9 5l7 7-7 7" />
              </svg>
            </summary>
            <div className="mt-3 space-y-2">
              <p className="section-label px-4">Zone de danger</p>
              <GlassCard className="space-y-3 p-4">
                <p className="text-[13px] leading-snug text-text-secondary">
                  Supprime les pesées, photos, mesures et réglages de ce compte, sur cet appareil et dans le cloud.
                </p>
                <GlassButton variant="danger" onClick={() => setIsClearOpen(true)} className="w-full">
                  Effacer toutes les données
                </GlassButton>
              </GlassCard>
            </div>
            <ConfirmSheet
              open={isClearOpen}
              title="Effacer toutes les données ?"
              message="Cette action est irréversible."
              confirmLabel="Tout effacer"
              tone="danger"
              onConfirm={doClear}
              onCancel={() => setIsClearOpen(false)}
            />
          </details>
        </div>
      </div>
    </section>
  )
}

export default SettingsScreen
