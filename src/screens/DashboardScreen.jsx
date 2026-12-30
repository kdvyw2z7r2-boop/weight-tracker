import { useMemo } from 'react'
import GlassButton from '../components/ui/GlassButton'
import GlassCard from '../components/ui/GlassCard'
import WeightChart from '../components/WeightChart'
import NextWeighInCard from '../components/NextWeighInCard'
import MeasurementReminderCard from '../components/measurements/MeasurementReminderCard'
import WeeklyReviewCard from '../components/review/WeeklyReviewCard'
import CardTitle from '../components/dashboard/CardTitle'
import FirstTrendCard from '../components/dashboard/FirstTrendCard'
import GoalProgressCard from '../components/dashboard/GoalProgressCard'
import MainWeightCard from '../components/dashboard/MainWeightCard'
import { formatDateCompact, formatDateLong } from '../utils/locale'
import { computeWeightPlan, resolvePlanAnchor } from '../utils/weightPlan'
import { formatPace } from '../utils/format'

function ScaleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
      <path d="M8 9.5a5 5 0 0 1 8 0" />
      <path d="M12 9.5l1.5-2" />
    </svg>
  )
}

/**
 * Accueil : 1) dernière pesée + tendance + écart depuis le départ ; 2) prochaine pesée ;
 * 2 bis) rappel « Mensurations » si un relevé est dû ; 3) progression vers l'objectif ;
 * 4) graphique (tendance + pesées) ; 5) bilan de la semaine.
 * Une seule pesée dans le défi : carte « Ta tendance apparaîtra après ta 2ᵉ pesée » au lieu du graphique
 * et de la progression (le jour de la pesée reste dans « Prochaine pesée »).
 */
function DashboardScreen({ entries, settings, stats, onAdd, onGoToPlan, reviewData = null, onSaveMeasurement = null }) {
  const weightPlan = useMemo(() => {
    if (!settings.weeklyPace) return null
    const anchor = resolvePlanAnchor(settings, entries)
    if (!anchor) return null
    return computeWeightPlan({
      startWeight: anchor.startWeight,
      targetWeight: settings.targetWeight,
      weeklyPace: settings.weeklyPace,
      startDate: anchor.startDate,
    })
  }, [settings, entries])

  const hasEntries = Boolean(stats.current)
  const hasTrend = stats.hasTrend

  return (
    <section className="space-y-3">
      <header className="animate-fade-up flex items-center justify-between lg:pb-3">
        <div>
          <h1 className="screen-title">Mon poids</h1>
          <p className="screen-subtitle first-letter:uppercase">{formatDateLong()}</p>
        </div>
        <div className="hidden lg:block">
          <GlassButton onClick={onAdd} title="Raccourci : N">+ Ajouter</GlassButton>
        </div>
      </header>

      {/* Grand écran : la dernière pesée à gauche, le suivi à droite. */}
      <div className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">
        {hasEntries ? (
          <MainWeightCard stats={stats} unit={settings.unit} className="animate-scale-in animate-stagger-1" />
        ) : (
          <GlassCard className="animate-fade-up animate-stagger-1 flex flex-col items-center px-5 py-10 text-center">
            <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-accent/18 text-accent-text">
              <ScaleIcon />
            </div>
            <p className="text-[17px] font-semibold text-text-primary">Commencez votre suivi</p>
            <p className="mt-2 max-w-[260px] text-[14px] leading-relaxed text-text-secondary">
              Enregistrez votre première pesée pour voir votre tendance et votre progression.
            </p>
          </GlassCard>
        )}

        <div className="space-y-3 lg:space-y-4">
          <NextWeighInCard entries={entries} settings={settings} onAdd={onAdd} className="animate-fade-up animate-stagger-1" />

          {onSaveMeasurement ? (
            <MeasurementReminderCard
              measurements={reviewData?.measurements ?? []}
              settings={settings}
              userId={reviewData?.userId ?? null}
              onSave={onSaveMeasurement}
              className="animate-fade-up animate-stagger-1"
            />
          ) : null}

          {hasEntries && !hasTrend ? (
            <FirstTrendCard stats={stats} settings={settings} className="animate-fade-up animate-stagger-2" />
          ) : null}

          {hasTrend ? (
            <GoalProgressCard stats={stats} unit={settings.unit} className="animate-fade-up animate-stagger-2" />
          ) : null}
        </div>
      </div>

      {hasTrend ? (
        <>
          <GlassCard as="section" aria-labelledby="chart-title" className="animate-fade-up animate-stagger-3 p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <CardTitle id="chart-title">Évolution</CardTitle>
                {stats.start ? (
                  <p className="mt-0.5 text-[12px] text-text-secondary">Défi depuis le {formatDateCompact(stats.start.date)}</p>
                ) : null}
              </div>
              {weightPlan ? (
                <p className="text-[13px] font-semibold tabular-nums text-text-secondary">
                  Plan {formatPace(weightPlan.weeklyPace, settings.unit)}
                </p>
              ) : (
                // Le plan se définit dans Progrès (lieu unique) : ce bouton y mène.
                <button
                  type="button"
                  onClick={onGoToPlan}
                  className="press-button -my-2 min-h-11 px-2 text-[15px] font-semibold text-accent-text"
                >
                  Définir un plan
                </button>
              )}
            </div>
            <WeightChart
              trend={stats.trend.series}
              targetWeight={stats.goal?.target ?? null}
              unit={settings.unit}
              plan={weightPlan}
            />
          </GlassCard>

          {reviewData ? <WeeklyReviewCard entries={entries} settings={settings} {...reviewData} /> : null}
        </>
      ) : null}
    </section>
  )
}

export default DashboardScreen
