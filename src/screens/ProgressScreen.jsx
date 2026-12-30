import { useEffect, useMemo } from 'react'
import GlassButton from '../components/ui/GlassButton'
import GlassCard from '../components/ui/GlassCard'
import ChallengeChart from '../components/progress/ChallengeChart'
import PlanCard from '../components/progress/PlanCard'
import BmiRow from '../components/progress/BmiRow'
import MonthlyReportCard from '../components/report/MonthlyReportCard'
import MeasurementsCard from '../components/measurements/MeasurementsCard'
import BadgesLink from '../components/badges/BadgesLink'
import HeroCollection from '../components/cards/HeroCollection'
import { localIsoDate } from '../utils/dates'
import { formatDelta, formatWeightWithUnit } from '../utils/format'
import { formatDateCompact } from '../utils/locale'
import { formatWeighInDay, nextWeighIn } from '../utils/weighInSchedule'
import { computeWeightPlan, resolvePlanAnchor } from '../utils/weightPlan'

const ETA_COPY = {
  'not-enough-data': 'Encore quelques pesées pour estimer la date d’arrivée.',
  'wrong-direction': 'La tendance ne va pas encore vers ton objectif.',
  'too-far': 'À ce rythme, l’objectif est encore loin.',
  maintain: 'Objectif : maintenir ton poids.',
  reached: 'Objectif atteint, bravo !',
  'no-goal': 'Renseigne ton objectif pour estimer la date d’arrivée.',
}

function ProgressScreen({
  onAdd,
  entries,
  settings,
  stats,
  onEditPlan,
  focusPlan = false,
  onPlanFocused,
  onOpenSettings,
  measurements = [],
  onSaveMeasurement,
  onDeleteMeasurements,
  badges = null,
  photos = [],
  refreshPhotoUrls,
  collection = null,
}) {
  const today = localIsoDate(new Date())
  const unit = stats.unit

  // Plan : ancré sur son départ mémorisé (sinon la dernière pesée) ; perte ou prise de poids.
  const anchor = useMemo(() => resolvePlanAnchor(settings, entries), [settings, entries])
  const plan = useMemo(() => {
    if (!settings.weeklyPace || !anchor?.startWeight || !anchor?.startDate) return null
    return computeWeightPlan({
      startWeight: anchor.startWeight,
      targetWeight: settings.targetWeight,
      weeklyPace: settings.weeklyPace,
      startDate: anchor.startDate,
    })
  }, [settings.weeklyPace, settings.targetWeight, anchor])

  // Arrivée depuis Accueil / Réglages (« Modifier dans Progrès ») : défile jusqu'à la carte Plan.
  useEffect(() => {
    if (!focusPlan) return undefined
    const frame = requestAnimationFrame(() => {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      document.getElementById('plan-card')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
      onPlanFocused?.()
    })
    return () => cancelAnimationFrame(frame)
  }, [focusPlan, onPlanFocused])

  const subtitle = stats.start
    ? `Depuis le défi · ${formatDateCompact(stats.start.date)} → aujourd’hui`
    : 'Ton défi commence à ta première pesée'

  const header = (
    <div className="animate-fade-up flex items-center justify-between lg:pb-2">
      <div>
        <h2 className="screen-title">Progrès</h2>
        <p className="screen-subtitle">{subtitle}</p>
      </div>
      <div className="hidden lg:block">
        <GlassButton onClick={() => onAdd?.()} title="Raccourci : N">+ Ajouter</GlassButton>
      </div>
    </div>
  )

  if (!stats.start || !stats.entriesInChallenge.length) {
    return (
      <section className="space-y-4">
        {header}
        <GlassCard className="animate-fade-up flex flex-col items-center px-5 py-10 text-center">
          <p className="text-[15px] font-semibold text-text-primary">Rien à analyser pour l’instant</p>
          <p className="mt-1.5 max-w-[270px] text-[13px] leading-relaxed text-text-secondary">
            Ajoute ta première pesée : ta courbe, ton plan et ton rapport du mois apparaîtront ici.
          </p>
        </GlassCard>
        <BmiRow bmi={stats.bmi} profileComplete={stats.profileComplete} onOpenSettings={onOpenSettings} />
      </section>
    )
  }

  const single = !stats.hasTrend
  const next = single ? nextWeighIn({ schedule: settings.weighInSchedule, entries }) : null
  const delta = stats.deltaFromStart.trend
  const good = stats.isGood(delta)
  const deltaTone = good === true ? 'text-good-text' : good === false ? 'text-danger-text' : 'text-text-primary'
  const etaLine =
    stats.eta.reason === 'ok' ? (
      <>
        Objectif estimé le <span className="font-semibold text-text-primary">{formatDateCompact(stats.eta.date)}</span>
      </>
    ) : (
      ETA_COPY[stats.eta.reason] ?? null
    )

  return (
    <section className="space-y-4">
      {header}

      <GlassCard as="section" aria-labelledby="progress-chart-title" className="animate-fade-up animate-stagger-1 p-5">
        <h3 id="progress-chart-title" className="text-[17px] font-bold text-text-primary">
          Poids
        </h3>
        {single ? (
          <div className="mt-2 flex items-center gap-4">
            <div className="empty-state-icon flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-accent-text">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M3 17l5-5 4 3 8-8" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M15 7h5v5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-text-primary">
                Départ : {formatWeightWithUnit(stats.start.weight, unit)} le {formatDateCompact(stats.start.date)}
              </p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-text-secondary">
                {next
                  ? `2ᵉ pesée ${formatWeighInDay(next.date).toLowerCase()} pour voir ta tendance et ta courbe.`
                  : '2ᵉ pesée pour voir ta tendance et ta courbe.'}
              </p>
            </div>
          </div>
        ) : (
          <>
            <p className="mt-1 text-[28px] font-bold leading-tight tracking-[-0.02em] tabular-nums">
              <span className={deltaTone}>{formatDelta(delta, unit)}</span>
              <span className="ml-2 text-[14px] font-medium tracking-normal text-text-secondary">depuis le départ</span>
            </p>
            {etaLine ? <p className="mt-0.5 text-[13px] text-text-secondary">{etaLine}</p> : null}
          </>
        )}
        {single ? null : (
          <div className="mt-3">
            <ChallengeChart stats={stats} plan={plan} today={today} />
          </div>
        )}
      </GlassCard>

      {/* Grand écran : plan puis mensurations à gauche, rapport du mois à droite sur toute la hauteur. */}
      <div className="space-y-4 lg:grid lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:items-start lg:gap-4 lg:space-y-0">
        <div id="plan-card" className="animate-fade-up animate-stagger-2 scroll-mt-4">
          <PlanCard plan={plan} stats={stats} today={today} onEditPlan={onEditPlan} />
        </div>

        <div className="animate-fade-up animate-stagger-3 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <MonthlyReportCard
            stats={stats}
            settings={settings}
            measurements={measurements}
            photos={photos}
            badges={badges ?? []}
            refreshUrls={refreshPhotoUrls}
          />
        </div>

        <div className="space-y-4">
          {onSaveMeasurement ? (
            <MeasurementsCard
              measurements={measurements}
              challengeStartDate={settings.challengeStartDate}
              schedule={settings.measurementSchedule}
              direction={stats.goal?.direction ?? null}
              onSave={onSaveMeasurement}
              onDeleteMany={onDeleteMeasurements}
            />
          ) : null}

          <BmiRow bmi={stats.bmi} profileComplete={stats.profileComplete} onOpenSettings={onOpenSettings} />
        </div>
      </div>

      {collection || badges ? (
        <section aria-label="Récompenses" className="space-y-3 pt-2">
          {collection ? (
            <HeroCollection
              cards={collection.cards}
              hint={collection.hint}
              imageUrls={collection.imageUrls}
              onImageError={collection.onImageError}
              progressPct={stats.progressPct}
              cardActions={collection.actions}
            />
          ) : null}
          {badges ? <BadgesLink badges={badges} /> : null}
        </section>
      ) : null}
    </section>
  )
}

export default ProgressScreen
