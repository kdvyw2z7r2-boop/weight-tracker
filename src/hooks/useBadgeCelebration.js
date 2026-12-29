import { BADGES_SEEN_PREFIX, newlyEarned } from '../utils/badges'
import useSeenCelebration from './useSeenCelebration'

// Clé versionnée avec le catalogue : au premier lancement du catalogue v2, aucune liste → les badges
// déjà obtenus sont marqués vus sans célébration ; l'ancienne liste (ids loss-*, goal-*…) est ignorée.
const SEEN_PREFIX = BADGES_SEEN_PREFIX
const isEarned = (badge) => badge.earned

/** Badges à célébrer (obtenus, pas encore vus sur cet appareil) ; cf. useSeenCelebration. */
function useBadgeCelebration({ badges, userId, ready, canInitSeen = true }) {
  return useSeenCelebration({
    items: badges,
    isDone: isEarned,
    selectNew: newlyEarned,
    storagePrefix: SEEN_PREFIX,
    userId,
    ready,
    canInitSeen,
  })
}

export default useBadgeCelebration
