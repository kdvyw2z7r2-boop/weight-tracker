import { newlyUnlockedCards } from '../utils/heroCards'
import useSeenCelebration from './useSeenCelebration'

const SEEN_PREFIX = 'wt_cards_seen:'
const isUnlocked = (card) => card.unlocked

/** Cartes à révéler (débloquées, pas encore vues sur cet appareil) ; cf. useSeenCelebration. */
function useCardReveal({ cards, userId, ready, canInitSeen = true }) {
  return useSeenCelebration({
    items: cards,
    isDone: isUnlocked,
    selectNew: newlyUnlockedCards,
    storagePrefix: SEEN_PREFIX,
    userId,
    ready,
    canInitSeen,
  })
}

export default useCardReveal
