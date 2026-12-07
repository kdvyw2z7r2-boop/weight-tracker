import { newlyEarned } from '../utils/badges'
import useSeenCelebration from './useSeenCelebration'

const SEEN_PREFIX = 'wt_badges_seen:'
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
