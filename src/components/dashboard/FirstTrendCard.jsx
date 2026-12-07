import GlassCard from '../ui/GlassCard'
import CardTitle from './CardTitle'
import { formatWeightWithUnit } from '../../utils/format'

function TrendIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 17c3-1 4-6 7-6s3.5 3 6 3 3.5-4 5-6" />
      <circle cx="3.5" cy="17" r="1.2" fill="currentColor" />
    </svg>
  )
}

/**
 * Une seule pesée dans le défi : au lieu du graphique et de la progression à 0, ce qui vient ensuite.
 * Le jour de la prochaine pesée est déjà donné par la carte « Prochaine pesée » : pas de doublon ici.
 */
function FirstTrendCard({ stats, settings, className = '' }) {
  const goal = stats.goal
  const title = 'Ta tendance apparaîtra après ta 2ᵉ pesée'

  return (
    <GlassCard as="section" aria-labelledby="first-trend-title" className={`flex gap-3 px-5 py-4 ${className}`}>
      <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent/18 text-accent-text">
        <TrendIcon />
      </span>
      <div className="min-w-0">
        <CardTitle id="first-trend-title">{title}</CardTitle>
        <p className="mt-1 text-[14px] leading-snug text-text-secondary">
          Elle lisse les variations d’un jour à l’autre (eau, sel…) et affiche ta courbe et ta progression.
        </p>
        {goal?.target != null && stats.start ? (
          <p className="mt-2 text-[13px] font-semibold tabular-nums text-text-secondary">
            Départ {formatWeightWithUnit(stats.start.weight, settings.unit)} · Objectif {formatWeightWithUnit(goal.target, settings.unit)}
          </p>
        ) : null}
      </div>
    </GlassCard>
  )
}

export default FirstTrendCard
