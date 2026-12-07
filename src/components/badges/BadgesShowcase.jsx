import { useState } from 'react'
import GlassCard from '../ui/GlassCard'
import GlassSheet from '../feature/GlassSheet'
import BadgeIcon from './BadgeIcon'
import BadgeDetailSheet from './BadgeDetailSheet'
import { badgeProgressRatio, formatBadgeProgress, formatBadgeRemaining, nextBadges } from '../../utils/badges'
import { formatDateCompact } from '../../utils/locale'

function BadgeTile({ badge, onOpen, showBar = false }) {
  const ratio = badge.earned ? 1 : badgeProgressRatio(badge.progress)
  return (
    <li className="flex">
      <button
        type="button"
        onClick={() => onOpen(badge.id)}
        aria-haspopup="dialog"
        aria-label={`${badge.title} — ${
          badge.earned ? `obtenu le ${formatDateCompact(badge.earnedAt)}` : `à venir, ${formatBadgeProgress(badge.progress)}`
        }`}
        className="glass-sm press-card flex min-h-11 w-full flex-col items-center px-1.5 py-3 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <BadgeIcon icon={badge.icon} category={badge.category} earned={badge.earned} size={40} />
        <span
          className={`mt-2 text-[12px] font-semibold leading-tight ${badge.earned ? 'text-text-primary' : 'text-text-secondary'}`}
        >
          {badge.title}
        </span>
        <span className="mt-0.5 text-[11px] tabular-nums leading-tight text-text-secondary">
          {badge.earned ? formatDateCompact(badge.earnedAt) : showBar ? formatBadgeRemaining(badge.progress) : formatBadgeProgress(badge.progress)}
        </span>
        {showBar && !badge.earned ? (
          <span className="mt-2 h-1 w-3/4 overflow-hidden rounded-full bg-track" aria-hidden="true">
            <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round(ratio * 100)}%` }} />
          </span>
        ) : null}
      </button>
    </li>
  )
}

/**
 * Badges (Progrès) : les 3 prochains à viser (les plus avancés), « Voir tout (x/y) » ouvre la grille
 * complète. Les paliers de poids hors sujet (pas d'objectif de perte / prise) ne sont pas proposés.
 */
function BadgesShowcase({ badges }) {
  const [selectedId, setSelectedId] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const selected = badges.find((badge) => badge.id === selectedId) ?? null
  const shown = badges.filter((badge) => badge.relevant !== false)
  const earnedCount = shown.filter((badge) => badge.earned).length
  const upcoming = nextBadges(shown, 3)
  const highlight = upcoming.length
    ? upcoming
    : shown
        .filter((badge) => badge.earned)
        .sort((a, b) => (a.earnedAt < b.earnedAt ? 1 : -1))
        .slice(0, 3)

  return (
    <GlassCard as="section" aria-labelledby="badges-title" className="p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 id="badges-title" className="text-[17px] font-bold text-text-primary">
            Badges
          </h3>
          <p className="text-[13px] text-text-secondary">{upcoming.length ? 'Les prochains à débloquer' : 'Tous débloqués, bravo !'}</p>
        </div>
        <button
          type="button"
          onClick={() => setShowAll(true)}
          aria-haspopup="dialog"
          className="press-button -mr-2 min-h-11 shrink-0 px-2 text-[15px] font-semibold tabular-nums text-accent-text"
        >
          Voir tout ({earnedCount}/{shown.length})
        </button>
      </div>
      <ul className="mt-3 grid grid-cols-3 gap-2">
        {highlight.map((badge) => (
          <BadgeTile key={badge.id} badge={badge} onOpen={setSelectedId} showBar />
        ))}
      </ul>

      <GlassSheet
        open={showAll}
        onClose={() => setShowAll(false)}
        title="Tous les badges"
        subtitle={`${earnedCount} sur ${shown.length} débloqués`}
      >
        <ul className="mt-4 grid grid-cols-3 gap-2">
          {shown.map((badge) => (
            <BadgeTile key={badge.id} badge={badge} onOpen={setSelectedId} />
          ))}
        </ul>
      </GlassSheet>
      <BadgeDetailSheet badge={selected} onClose={() => setSelectedId(null)} />
    </GlassCard>
  )
}

export default BadgesShowcase
