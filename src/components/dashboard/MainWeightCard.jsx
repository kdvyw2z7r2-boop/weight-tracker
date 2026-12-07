import GlassCard from '../ui/GlassCard'
import useAnimatedNumber from '../../hooks/useAnimatedNumber'
import { CardEyebrow } from './CardTitle'
import { formatWeight } from '../../utils/format'
import { lastWeighInLabel, trendLabel } from '../../utils/dashboardCopy'
import { formatEntryDelta, isZeroDelta } from '../../utils/journal'

const TONE = { true: 'text-good-text', false: 'text-danger-text', null: 'text-text-primary' }

/**
 * Carte principale : dernière pesée (date), grand poids, tendance + rythme, un seul écart
 * « depuis le départ » coloré selon le sens de l'objectif. Tout vient de useChallengeStats.
 */
function MainWeightCard({ stats, unit, className = '' }) {
  const { current, start } = stats
  const animated = useAnimatedNumber(current.weight, 800)
  const delta = stats.deltaFromStart.raw
  const good = isZeroDelta(delta) ? null : stats.isGood(delta)
  const isStartEntry = start && current.date === start.date

  return (
    <GlassCard as="section" aria-label="Dernière pesée" className={`p-5 ${className}`}>
      <CardEyebrow>{lastWeighInLabel(current)}</CardEyebrow>
      <p className="hero-weight mt-1.5 text-text-primary" style={{ fontSize: 56 }}>
        {formatWeight(animated)}
        <span className="ml-1.5 text-[18px] font-medium tracking-normal text-text-secondary">{unit}</span>
      </p>
      {stats.hasTrend ? (
        <div className="mt-3 space-y-1 text-[15px] font-semibold tabular-nums">
          <p className="text-text-secondary">{trendLabel(stats.trend.value, stats.pace, unit)}</p>
          {delta != null ? (
            <p className={TONE[good]}>
              {formatEntryDelta(delta, unit)} <span className="font-medium text-text-secondary">depuis le départ</span>
            </p>
          ) : null}
        </div>
      ) : isStartEntry ? (
        <p className="mt-3 text-[15px] font-medium text-text-secondary">Pesée de départ du défi</p>
      ) : null}
    </GlassCard>
  )
}

export default MainWeightCard
