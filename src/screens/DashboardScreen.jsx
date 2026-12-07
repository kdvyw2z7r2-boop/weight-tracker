import { useMemo } from 'react'
import GlassCard from '../components/ui/GlassCard'
import ProgressRing from '../components/ProgressRing'
import WeightChart from '../components/WeightChart'
import NextWeighInCard from '../components/NextWeighInCard'
import WeeklyReviewCard from '../components/review/WeeklyReviewCard'
import useAnimatedNumber from '../hooks/useAnimatedNumber'
import { formatDateLong, formatDateShort } from '../utils/locale'
import { computeWeightPlan, resolvePlanAnchor } from '../utils/weightPlan'
import { formatDelta, formatPace, formatWeight, formatWeightWithUnit } from '../utils/format'

const toneClass = (good, { good: g, bad, neutral }) => (good === true ? g : good === false ? bad : neutral)

function DashboardScreen({ entries, settings, stats, onAdd, onEditPlan, reviewData = null }) {
  const latest = entries[0]
  const previous = entries[1]
  const delta = latest && previous ? latest.weight - previous.weight : null
  const fromStart = stats.deltaFromStart.raw
  const streak = stats.streak
  const bmi = stats.bmi
  const animatedWeight = useAnimatedNumber(latest?.weight ?? 0, 800)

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

  const entriesAsc = stats.entriesInChallenge

  const deltaLabel =
    entries.length === 0
      ? 'Ajoutez votre première pesée'
      : delta === null
        ? '—'
        : `${delta > 0 ? '▲' : '▼'} ${formatWeightWithUnit(Math.abs(delta), settings.unit)}`

  const fromStartLabel = stats.hasTrend ? formatDelta(fromStart, settings.unit) : '—'

  const displayWeight = latest ? formatWeight(animatedWeight) : '—'

  // Couleurs selon le sens de l'objectif (prise de poids : une hausse est une bonne nouvelle).
  const deltaTone = toneClass(stats.isGood(delta), {
    good: 'badge-tone-good',
    bad: 'badge-tone-bad',
    neutral: 'badge-tone-neutral',
  })
  const fromStartTone = stats.hasTrend
    ? toneClass(stats.isGood(fromStart), { good: 'text-good-text', bad: 'text-danger-text', neutral: 'text-text-primary' })
    : 'text-text-tertiary'

  return (
    <section className="space-y-3">
      <header className="animate-fade-up">
        <h1 className="screen-title">Mon poids</h1>
        <p className="screen-subtitle first-letter:uppercase">{formatDateLong()}</p>
      </header>

      <GlassCard className="animate-scale-in animate-stagger-1 p-5">
        <p className="text-[13px] font-semibold text-text-secondary">Poids du jour</p>
        <p className="hero-weight mt-1.5 text-text-primary" style={{ fontSize: 56 }}>
          {displayWeight}
          {latest ? <span className="ml-1.5 text-[18px] font-medium tracking-normal text-text-secondary">{settings.unit}</span> : null}
        </p>
        {entries.length > 0 ? (
          <div className="mt-3">
            <span className={`badge-tone ${deltaTone}`}>{deltaLabel}</span>
          </div>
        ) : null}
      </GlassCard>

      <NextWeighInCard entries={entries} settings={settings} onAdd={onAdd} className="animate-fade-up animate-stagger-1" />

      {/* Bilan hebdo */}
      {latest && reviewData ? <WeeklyReviewCard entries={entries} settings={settings} {...reviewData} /> : null}

      {latest ? (
        <div className="animate-fade-up animate-stagger-2 grid grid-cols-3 gap-2">
          <GlassCard size="sm" className="px-3 py-3">
            <span className="block text-[17px] font-semibold tabular-nums text-text-primary">
              {bmi ? bmi.toFixed(1).replace('.', ',') : '—'}
            </span>
            <span className="text-[12px] font-medium text-text-secondary">IMC</span>
          </GlassCard>
          <GlassCard size="sm" className="px-3 py-3">
            <span className={`block text-[17px] font-semibold tabular-nums ${fromStartTone}`}>{fromStartLabel}</span>
            <span className="text-[12px] font-medium text-text-secondary">Depuis le départ</span>
          </GlassCard>
          <GlassCard size="sm" className="px-3 py-3">
            <span className="block text-[17px] font-semibold tabular-nums text-streak">
              {streak}{streak > 3 ? ' 🔥' : ''}
            </span>
            <span className="text-[12px] font-medium text-text-secondary">Série</span>
          </GlassCard>
        </div>
      ) : null}

      {!latest ? (
        <GlassCard className="animate-fade-up animate-stagger-2 flex flex-col items-center px-5 py-10 text-center">
          <div className="glass-sm mb-5 flex h-16 w-16 items-center justify-center text-3xl" aria-hidden="true">
            ⚖️
          </div>
          <p className="text-[17px] font-semibold text-text-primary">Commencez votre suivi</p>
          <p className="mt-2 max-w-[260px] text-[14px] leading-relaxed text-text-secondary">
            Enregistrez votre première pesée pour voir votre progression et vos statistiques.
          </p>
        </GlassCard>
      ) : (
        <>
          {stats.goal && stats.start ? (
            <ProgressRing
              startWeight={stats.start.weight}
              startDate={stats.start.date}
              currentWeight={stats.current.weight}
              targetWeight={stats.goal.target}
              unit={settings.unit}
              progressPct={stats.progressPct}
              entriesCount={stats.entriesInChallenge.length}
            />
          ) : (
            <GlassCard className="animate-fade-up animate-stagger-2 px-5 py-4">
              <p className="text-[15px] font-semibold text-text-primary">Pas encore d’objectif</p>
              <p className="mt-1 text-[13px] text-text-secondary">
                Renseigne ta taille et ton poids cible dans Réglages pour suivre ta progression.
              </p>
            </GlassCard>
          )}

          <GlassCard className="animate-fade-up animate-stagger-3 p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-[17px] font-bold tracking-[-0.01em] text-text-primary">Évolution</h2>
                {settings.challengeStartDate ? (
                  <p className="mt-0.5 text-[12px] text-text-secondary">
                    Depuis le {formatDateShort(settings.challengeStartDate)}
                  </p>
                ) : null}
              </div>
              {weightPlan ? (
                <p className="text-[13px] font-semibold tabular-nums text-text-secondary">
                  Plan {formatPace(weightPlan.weeklyPace, settings.unit)}
                </p>
              ) : (
                <button
                  type="button"
                  onClick={onEditPlan}
                  className="press-button -my-2 min-h-11 px-2 text-[15px] font-semibold text-accent-text"
                >
                  Définir un plan
                </button>
              )}
            </div>
            <WeightChart
              data={entriesAsc}
              trend={stats.trend.series}
              targetWeight={stats.goal?.target ?? null}
              isGood={stats.isGood}
              unit={settings.unit}
              plan={weightPlan}
            />
          </GlassCard>
        </>
      )}
    </section>
  )
}

export default DashboardScreen
