import { useState } from 'react'
import ConfirmSheet from '../ConfirmSheet'
import GlassButton from '../ui/GlassButton'
import GlassCard from '../ui/GlassCard'
import SettingsSection, { SettingsRow } from './SettingsSection'
import { useToast } from '../../hooks/useToast'
import { buildChallengeResetPatch, buildChallengeRestorePatch, resolveChallengeStart, todayIso } from '../../utils/challenge'
import { formatDateShort } from '../../utils/locale'
import { formatPace, formatWeightWithUnit } from '../../utils/format'

function Chevron({ open }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 transition-transform duration-200 ${open ? 'rotate-90' : ''}`}
    >
      <path d="M9 5l7 7-7 7" />
    </svg>
  )
}

/**
 * « Défi & plan » : départ du défi, résumé du plan (il se modifie dans Progrès, lieu unique : le lien
 * change d'onglet et défile jusqu'à la carte Plan), recommencer en option discrète.
 */
function ChallengePlanSection({ entries, settings, updateSettings, onGoToPlan }) {
  const { show } = useToast()
  const today = todayIso()
  const [date, setDate] = useState(today)
  const [restartOpen, setRestartOpen] = useState(false)
  const [confirming, setConfirming] = useState(null)
  const start = resolveChallengeStart(settings, entries)
  const isCustom = Boolean(settings.challengeStartDate)
  const hasPlan = settings.weeklyPace != null
  const restartLabel = date === today ? 'aujourd’hui' : `le ${formatDateShort(date)}`

  const run = async (build, error) => {
    setConfirming(null)
    try {
      await updateSettings(build())
      setRestartOpen(false)
    } catch {
      show(error, { tone: 'error' })
    }
  }

  return (
    <SettingsSection title="Défi & plan" stagger={2}>
      <GlassCard className="divide-y divide-white/10 px-4">
        <SettingsRow
          title="Départ du défi"
          detail={
            start
              ? `${formatDateShort(start.startDate)} · ${formatWeightWithUnit(start.startWeight, settings.unit)}`
              : 'Le défi démarre à ta première pesée'
          }
        />
        <SettingsRow
          title="Plan de poids"
          detail={hasPlan ? `Rythme visé ${formatPace(settings.weeklyPace, settings.unit)}` : 'Aucun rythme défini'}
        >
          <button
            type="button"
            onClick={onGoToPlan}
            className="press-button -mr-2 min-h-11 shrink-0 px-2 text-right text-[15px] font-semibold text-accent-text focus-visible:outline-2 focus-visible:outline-accent"
          >
            Modifier dans Progrès
          </button>
        </SettingsRow>
        {entries.length ? (
          <div>
            <button
              type="button"
              aria-expanded={restartOpen}
              aria-controls="challenge-restart-panel"
              onClick={() => setRestartOpen((v) => !v)}
              className="press-button flex min-h-12 w-full items-center justify-between gap-3 text-left text-[15px] text-text-secondary focus-visible:outline-2 focus-visible:outline-accent"
            >
              Recommencer le défi…
              <Chevron open={restartOpen} />
            </button>
            {restartOpen ? (
              <div id="challenge-restart-panel" className="space-y-3 pb-4">
                <p className="text-[13px] leading-snug text-text-secondary">
                  Le départ, la progression et le plan repartent de la date choisie. Les pesées et photos restent dans l’historique.
                </p>
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <label htmlFor="challenge-date" className="mb-1.5 block text-[13px] text-text-secondary">
                      Nouvelle date de départ
                    </label>
                    <input
                      id="challenge-date"
                      type="date"
                      value={date}
                      max={today}
                      onChange={(event) => setDate(event.target.value || today)}
                      className="glass-field h-11 w-full px-3 text-base [color-scheme:dark]"
                    />
                  </div>
                  <GlassButton variant="secondary" onClick={() => setConfirming('restart')} className="shrink-0 px-4">
                    Recommencer
                  </GlassButton>
                </div>
                {isCustom ? (
                  <button
                    type="button"
                    onClick={() => setConfirming('restore')}
                    className="press-button min-h-11 text-[14px] font-medium text-accent-text underline-offset-2 hover:underline"
                  >
                    Reprendre depuis la première pesée
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </GlassCard>
      <ConfirmSheet
        open={confirming === 'restart'}
        title={`Recommencer le défi ${restartLabel} ?`}
        message="Le départ, la progression et le plan repartiront de cette date. Vos pesées et photos sont conservées dans l'historique."
        confirmLabel="Recommencer"
        tone="danger"
        onConfirm={() =>
          run(() => buildChallengeResetPatch(entries, date, settings), 'Impossible de redémarrer le défi pour le moment.')
        }
        onCancel={() => setConfirming(null)}
      />
      <ConfirmSheet
        open={confirming === 'restore'}
        title="Reprendre depuis la première pesée ?"
        message="Le point de départ redeviendra votre toute première pesée."
        confirmLabel="Reprendre"
        onConfirm={() => run(() => buildChallengeRestorePatch(entries, settings), 'Impossible de reprendre le défi pour le moment.')}
        onCancel={() => setConfirming(null)}
      />
    </SettingsSection>
  )
}

export default ChallengePlanSection
