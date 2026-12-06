import { useState } from 'react'
import GlassCard from '../ui/GlassCard'
import BadgeIcon from './BadgeIcon'
import BadgeDetailSheet from './BadgeDetailSheet'
import { formatBadgeProgress } from '../../utils/badges'
import { formatDateCompact } from '../../utils/locale'

/** Vitrine « Badges » (Progrès) : grille 3 colonnes de boutons ; un toucher ouvre le détail du badge. */
function BadgesShowcase({ badges }) {
  const [selectedId, setSelectedId] = useState(null)
  const selected = badges.find((badge) => badge.id === selectedId) ?? null
  const earnedCount = badges.filter((badge) => badge.earned).length
  return (
    <GlassCard as="section" aria-labelledby="badges-title" className="p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="badges-title" className="text-[17px] font-bold text-text-primary">
          Badges
        </h3>
        <p className="text-[13px] font-semibold tabular-nums text-text-secondary">
          {earnedCount} / {badges.length}
        </p>
      </div>
      <ul className="mt-4 grid grid-cols-3 gap-2">
        {badges.map((badge) => (
          <li key={badge.id} className="flex">
            <button
              type="button"
              onClick={() => setSelectedId(badge.id)}
              aria-haspopup="dialog"
              aria-label={`${badge.title} — ${
                badge.earned ? `obtenu le ${formatDateCompact(badge.earnedAt)}` : `à venir, ${formatBadgeProgress(badge.progress)}`
              }`}
              className="glass-sm press-card flex min-h-11 w-full flex-col items-center px-1.5 py-3 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <BadgeIcon icon={badge.icon} category={badge.category} earned={badge.earned} size={44} />
              <span
                className={`mt-2 text-[12px] font-semibold leading-tight ${badge.earned ? 'text-text-primary' : 'text-text-secondary'}`}
              >
                {badge.title}
              </span>
              <span className="mt-0.5 text-[11px] tabular-nums leading-tight text-text-tertiary">
                {badge.earned ? formatDateCompact(badge.earnedAt) : formatBadgeProgress(badge.progress)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <BadgeDetailSheet badge={selected} onClose={() => setSelectedId(null)} />
    </GlassCard>
  )
}

export default BadgesShowcase
