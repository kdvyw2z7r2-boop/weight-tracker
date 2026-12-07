import GlassButton from '../ui/GlassButton'
import GlassCard from '../ui/GlassCard'
import { formatPace, formatWeightWithUnit } from '../../utils/format'
import { formatDateCompact } from '../../utils/locale'
import { formatSignedPace, nextMilestone, planStatus } from '../../utils/weightPlan'

const STATUS = {
  ahead: { tone: 'badge-tone-good', label: (gap) => `En avance de ${gap}` },
  'on-track': { tone: 'badge-tone-neutral', label: () => 'Dans les temps' },
  behind: { tone: 'badge-tone-bad', label: (gap) => `En retard de ${gap}` },
}

function Row({ label, detail, value, valueClass = 'text-text-primary', children }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-white/10 py-3.5 first:border-t-0">
      <div className="min-w-0">
        <p className="text-[15px] font-medium text-text-primary">{label}</p>
        {detail ? <div className="mt-0.5 text-[13px] text-text-secondary">{detail}</div> : null}
      </div>
      <div className="shrink-0 text-right">
        <p className={`text-[17px] font-semibold tabular-nums ${valueClass}`}>{value}</p>
        {children}
      </div>
    </div>
  )
}

/**
 * Carte « Plan » (Progrès) : rythme visé vs mesuré, avance / retard sur la trajectoire, prochain palier
 * (« déjà atteint » s'il est dépassé), objectif final. Modifier ouvre le planificateur (lieu unique).
 */
function PlanCard({ plan, stats, today, onEditPlan }) {
  const unit = stats.unit
  const direction = stats.goal?.direction
  const canPlan = direction === 'loss' || direction === 'gain'

  if (!plan) {
    return (
      <GlassCard as="section" aria-labelledby="plan-title" className="p-5">
        <h3 id="plan-title" className="text-[17px] font-bold text-text-primary">
          Plan
        </h3>
        <p className="mt-1 text-[13px] leading-relaxed text-text-secondary">
          {canPlan
            ? `Choisis un rythme (${direction === 'gain' ? 'prise' : 'perte'} par semaine) pour suivre ton avance et tes paliers.`
            : stats.goal
              ? 'Ton objectif est proche de ton poids de départ : pas de rythme à planifier.'
              : 'Renseigne ton objectif dans Réglages pour planifier ton rythme.'}
        </p>
        {canPlan && stats.current ? (
          <GlassButton onClick={onEditPlan} className="mt-4 w-full">
            Créer un plan
          </GlassButton>
        ) : null}
      </GlassCard>
    )
  }

  const status = stats.hasTrend
    ? planStatus({ plan, trendValue: stats.trend.value, pace: stats.pace, unit, today })
    : null
  const milestone = nextMilestone(plan, stats.trend.value ?? stats.current?.weight, today)
  const statusInfo = status ? STATUS[status.status] : null
  const gapLabel = status ? formatWeightWithUnit(Math.abs(status.gap), unit) : ''
  const measuredGood = stats.pace ? stats.isGood(stats.pace.perWeek) : null

  return (
    <GlassCard as="section" aria-labelledby="plan-title" className="px-5 pb-2 pt-4">
      <div className="flex items-center justify-between">
        <h3 id="plan-title" className="text-[17px] font-bold text-text-primary">
          Plan
        </h3>
        <button
          type="button"
          onClick={onEditPlan}
          className="press-button -mr-2 min-h-11 px-2 text-[15px] font-semibold text-accent-text"
        >
          Modifier
        </button>
      </div>

      <div className="mt-1">
        <Row label="Rythme visé" value={formatSignedPace(status?.targetPerWeek ?? (plan.direction === 'gain' ? 1 : -1) * plan.weeklyPace, unit)} valueClass="text-plan" />
        <Row
          label="Rythme mesuré"
          detail={
            stats.pace
              ? `Tendance sur ${stats.pace.windowDays} jours`
              : stats.hasTrend
                ? 'Encore quelques pesées sur 7 jours'
                : '2ᵉ pesée pour le mesurer'
          }
          value={stats.pace ? formatSignedPace(stats.pace.perWeek, unit) : '—'}
          valueClass={measuredGood === true ? 'text-good-text' : measuredGood === false ? 'text-danger-text' : 'text-text-primary'}
        >
          {statusInfo ? (
            <span className={`badge-tone ${statusInfo.tone} mt-1 inline-block`}>{statusInfo.label(gapLabel)}</span>
          ) : null}
        </Row>
        {milestone ? (
          <Row
            label="Prochain palier"
            detail={
              milestone.reached ? (
                <span className="font-semibold text-good-text">Déjà atteint · en avance</span>
              ) : (
                `Prévu le ${formatDateCompact(milestone.checkpoint.date)}`
              )
            }
            value={formatWeightWithUnit(milestone.checkpoint.weight, unit)}
          />
        ) : null}
        <Row
          label="Objectif final"
          detail={`Prévu le ${formatDateCompact(plan.endDate)} · ${formatPace(plan.weeklyPace, unit)}`}
          value={formatWeightWithUnit(plan.targetWeight, unit)}
          valueClass="text-goal"
        />
      </div>
    </GlassCard>
  )
}

export default PlanCard
