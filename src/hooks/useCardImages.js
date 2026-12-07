import { useCallback, useMemo, useRef, useState } from 'react'

/**
 * URLs d'affichage des images de cartes ({ [cardId]: url }) + gestion des URLs expirées :
 * à la première erreur de chargement d'une image, re-signature (single-flight dans useSync) ;
 * si elle échoue encore, la carte retombe sur son illustration générique.
 */
function useCardImages(cardImageUrls, refresh) {
  const retriedRef = useRef(new Set())
  const [failed, setFailed] = useState(() => new Set())

  const urls = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(cardImageUrls ?? {})
          .filter(([, value]) => value?.url && !failed.has(value.key))
          .map(([id, value]) => [id, value.url]),
      ),
    [cardImageUrls, failed],
  )

  const onError = useCallback(
    (cardId) => {
      const key = cardImageUrls?.[cardId]?.key
      if (!key) return
      if (!retriedRef.current.has(key) && refresh) {
        retriedRef.current.add(key)
        refresh().catch(() => setFailed((current) => new Set(current).add(key)))
        return
      }
      setFailed((current) => (current.has(key) ? current : new Set(current).add(key)))
    },
    [cardImageUrls, refresh],
  )

  return useMemo(() => ({ urls, onError }), [urls, onError])
}

export default useCardImages
