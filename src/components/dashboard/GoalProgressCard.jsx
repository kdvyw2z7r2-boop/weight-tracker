import GlassCard from '../ui/GlassCard'
import CardTitle from './CardTitle'
import { formatWeightWithUnit } from '../../utils/format'
import { etaLabel } from '../../utils/dashboardCopy'

/** Progression vers l'objectif : barre départ → objectif, % (stats.progressPct) et date estimée (stats.eta). */
function GoalProgressCard({ stats, unit, className = '' }) {
  const { goal, start } = stats

  if (!goal || !start || goal.direction == null) {
    return (
      <GlassCard as="section" aria-labelledby="goal-title" className={`px-5 py-4 ${className}`}>
        <CardTitle id="goal-title">Pas encore d’objectif</CardTitle>
        <p className="mt-1 text-[14px] text-text-secondary">
          Renseigne ta taille et ton poids cible dans Réglages pour suivre ta progression.
        </p>
      </GlassCard>
    )
  }

  if (goal.direction === 'maintain') {
    return (
      <GlassCard as="section" aria-labelledby="goal-title" className={`px-5 py-4 ${className}`}>
        <CardTitle id="goal-title">Objectif</CardTitle>
        <p className="mt-1 text-[14px] text-text-secondary">
          Rester autour de {formatWeightWithUnit(goal.target, unit)}
        </p>
      </GlassCard>
    )
  }

  const pct = stats.progressPct ?? 0
  return (
    <GlassCard as="section" aria-labelledby="goal-title" className={`px-5 py-4 ${className}`}>
      <div className="flex items-baseline justify-between gap-3">
        <CardTitle id="goal-title">Objectif</CardTitle>
        <p className="text-[17px] font-bold tabular-nums text-accent-text">{pct}&nbsp;%</p>
      </div>
      <div
        className="mt-3 h-2 w-full overflow-hidden rounded-full bg-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label="Progression vers l’objectif"
      >
        <div
          className="h-full rounded-full bg-accent motion-safe:transition-[width] motion-safe:duration-700"
          style={{ width: `${Math.max(pct, pct > 0 ? 3 : 0)}%` }}
        />
      </div>
      <div className="mt-1.5 flex justify-between text-[12px] font-medium tabular-nums text-text-secondary">
        <span>Départ {formatWeightWithUnit(start.weight, unit)}</span>
        <span>Objectif {formatWeightWithUnit(goal.target, unit)}</span>
      </div>
      <p className="mt-3 text-[14px] font-medium text-text-primary">{etaLabel(stats.eta)}</p>
    </GlassCard>
  )
}

export default GoalProgressCard
