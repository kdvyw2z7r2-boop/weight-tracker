import { useRef, useState } from 'react'
import GlassSheet from '../feature/GlassSheet'
import GlassButton from '../ui/GlassButton'
import BadgeIcon from './BadgeIcon'
import { BADGE_SECTIONS, badgeProgressRatio, formatBadgeProgress, formatBadgeRemaining } from '../../utils/badges'
import { formatDateEntry } from '../../utils/locale'

/** Détail d'un badge : médaillon, comment l'obtenir, statut (date d'obtention ou progression + reste). */
function BadgeDetailSheet({ badge, onClose }) {
  const closeRef = useRef(null)
  const open = Boolean(badge)
  // Garde le dernier badge affiché pendant l'animation de fermeture.
  const [shown, setShown] = useState(badge)
  if (badge && badge !== shown) setShown(badge)
  if (!shown) return null
  const ratio = shown.earned ? 1 : badgeProgressRatio(shown.progress)
  const section = BADGE_SECTIONS.find((item) => item.key === shown.category)?.label ?? null

  return (
    <GlassSheet open={open} onClose={onClose} initialFocusRef={closeRef} labelledBy="badge-detail-title">
      <div className="flex flex-col items-center pt-2 text-center">
        <BadgeIcon icon={shown.icon} category={shown.category} earned={shown.earned} size={88} />
        {section ? <p className="section-label mt-4">{section}</p> : null}
        <h2 id="badge-detail-title" className={`${section ? 'mt-1' : 'mt-4'} text-[26px] font-bold tracking-[-0.02em] text-text-primary`}>
          {shown.title}
        </h2>
        <p
          className={`mt-2 rounded-full px-3 py-1 text-[13px] font-semibold ${
            shown.earned ? 'bg-good/15 text-good-text' : 'bg-bg-elevated text-text-secondary'
          }`}
        >
          {shown.earned ? `Obtenu le ${formatDateEntry(shown.earnedAt)}` : 'À débloquer'}
        </p>
      </div>

      <div className="glass-sm mt-5 p-4">
        <p className="text-[13px] font-semibold text-text-secondary">Comment l’obtenir</p>
        <p className="mt-1 text-[16px] leading-snug text-text-primary">{shown.description}.</p>

        <div className="mt-4 flex items-baseline justify-between gap-3">
          <p className="text-[13px] font-semibold text-text-secondary">Progression</p>
          <p className="text-[15px] font-bold tabular-nums text-text-primary">
            {shown.earned ? 'Terminé' : formatBadgeProgress(shown.progress)}
          </p>
        </div>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-track"
          role="progressbar"
          aria-label={`Progression du badge ${shown.title}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(ratio * 100)}
        >
          <div
            className={`h-full rounded-full ${shown.earned ? 'bg-good' : 'bg-accent'} transition-[width] duration-500`}
            style={{ width: `${Math.max(ratio * 100, ratio > 0 ? 4 : 0)}%` }}
          />
        </div>
        {!shown.earned ? (
          <p className="mt-2 text-[14px] font-semibold text-accent-text">{formatBadgeRemaining(shown.progress)}</p>
        ) : null}
      </div>

      <GlassButton ref={closeRef} variant="secondary" size="lg" className="mt-5 w-full" onClick={onClose}>
        Fermer
      </GlassButton>
    </GlassSheet>
  )
}

export default BadgeDetailSheet
