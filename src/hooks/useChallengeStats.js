import { useMemo } from 'react'
import { computeChallengeStats } from '../utils/challengeStats'
import { localIsoDate } from '../utils/dates'

/**
 * Stats du défi en cours (cf. computeChallengeStats), mémoïsées sur les données de useSync.
 * Recalculées aussi au changement de jour (série, « aujourd'hui », régularité).
 */
function useChallengeStats({ entries, settings, photosByDate, measurements }) {
  const today = localIsoDate(new Date())
  return useMemo(
    () => computeChallengeStats({ entries, settings, photosByDate, measurements, now: new Date() }),
    // `today` invalide le cache au changement de jour.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, settings, photosByDate, measurements, today],
  )
}

export default useChallengeStats
