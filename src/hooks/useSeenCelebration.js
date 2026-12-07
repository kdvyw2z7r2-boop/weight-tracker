import { useCallback, useEffect, useMemo, useState } from 'react'

function readSeen(prefix, userId) {
  if (!userId) return null
  try {
    const raw = window.localStorage.getItem(`${prefix}${userId}`)
    if (raw == null) return null
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : null
  } catch {
    return null
  }
}

function writeSeen(prefix, userId, ids) {
  try {
    window.localStorage.setItem(`${prefix}${userId}`, JSON.stringify(ids))
  } catch {
    // Best-effort : au pire, la célébration ne sera pas mémorisée hors de cette session.
  }
}

/**
 * Éléments à célébrer (obtenus, pas encore vus sur cet appareil), liste « vus » dans
 * localStorage `${storagePrefix}${userId}`. Premier lancement (aucune liste) : les éléments déjà
 * obtenus sont marqués vus sans célébration (pas d'avalanche pour un utilisateur existant),
 * seulement quand `canInitSeen` (données fiables : cloud chargé ou pas de cloud configuré).
 * `isDone(item)` : obtenu ? ; `selectNew(items, seenIds)` : les nouveaux (null = rien).
 * Fonctions stables attendues (définies au niveau module).
 */
function useSeenCelebration({ items, isDone, selectNew, storagePrefix, userId, ready, canInitSeen = true }) {
  const [state, setState] = useState(() => ({ userId, seen: readSeen(storagePrefix, userId) }))
  if (state.userId !== userId) setState({ userId, seen: readSeen(storagePrefix, userId) })

  const doneIds = useMemo(() => items.filter(isDone).map((item) => item.id), [items, isDone])

  useEffect(() => {
    if (!ready || !canInitSeen || !userId || state.userId !== userId || state.seen !== null) return
    writeSeen(storagePrefix, userId, doneIds)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initialisation unique de la liste « vus »
    setState({ userId, seen: doneIds })
  }, [ready, canInitSeen, userId, state, doneIds, storagePrefix])

  const toCelebrate = useMemo(
    () => (ready && state.userId === userId && state.seen ? selectNew(items, state.seen) : []),
    [ready, state, userId, items, selectNew],
  )

  const dismiss = useCallback(() => {
    if (!userId || !toCelebrate.length) return
    const next = [...new Set([...(state.seen ?? []), ...toCelebrate.map((item) => item.id)])]
    writeSeen(storagePrefix, userId, next)
    setState({ userId, seen: next })
  }, [userId, toCelebrate, state.seen, storagePrefix])

  return { toCelebrate, dismiss }
}

export default useSeenCelebration
