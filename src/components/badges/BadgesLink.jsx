import { useState } from 'react'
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
 * Accès compact aux badges (sous la Collection) : une rangée « Badges x/y › » qui ouvre la grille
 * complète, puis le détail d'un badge.
 */
function BadgesLink({ badges }) {
  const [selectedId, setSelectedId] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const selected = badges.find((badge) => badge.id === selectedId) ?? null
  const shown = badges.filter((badge) => badge.relevant !== false)
  const earnedCount = shown.filter((badge) => badge.earned).length
  const next = nextBadges(shown, 1)[0] ?? null

  return (
    <>
      <button
        type="button"
        onClick={() => setShowAll(true)}
        aria-haspopup="dialog"
        className="glass press-card flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <BadgeIcon icon={next?.icon ?? 'target'} category={next?.category ?? 'goal'} earned size={40} />
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-bold text-text-primary">Badges</span>
          <span className="block truncate text-[13px] text-text-secondary">
            {next ? `Prochain : ${next.title} · ${formatBadgeRemaining(next.progress)}` : 'Tous débloqués, bravo !'}
          </span>
        </span>
        <span className="shrink-0 text-[15px] font-semibold tabular-nums text-text-secondary">
          {earnedCount}/{shown.length}
        </span>
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-text-secondary" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 5l7 7-7 7" />
        </svg>
      </button>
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
    </>
  )
}

export default BadgesLink
