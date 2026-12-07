import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  currentTimeZone,
  getCurrentSubscription,
  getPushStatus,
  showTestNotification,
  subscribePush,
  unsubscribePush,
  updatePushSchedule,
} from '../lib/push'
import { normalizeWeighInSchedule } from '../utils/weighInSchedule'

/**
 * Rappels Web Push de cet appareil, synchronisés avec les réglages (reminderEnabled + weighInSchedule).
 * - enable() : à appeler dans le geste (toggle « Alerte automatique ») → permission + abonnement ;
 * - l'abonnement serveur suit le rythme / l'heure / le fuseau ; alerte coupée → désabonnement.
 */
export default function usePushReminders({ userId, settings, db, ready = true }) {
  const [status, setStatus] = useState('default')
  const [busy, setBusy] = useState(false)
  const enabled = Boolean(settings?.reminderEnabled)
  const schedule = normalizeWeighInSchedule(settings?.weighInSchedule, settings?.reminderTime)
  const scheduleKey = JSON.stringify(schedule)
  const latest = useRef({})
  useEffect(() => {
    latest.current = { db, userId, schedule: JSON.parse(scheduleKey) }
  })

  const refresh = useCallback(async () => {
    const next = await getPushStatus()
    setStatus(next)
    return next
  }, [])

  useEffect(() => {
    let cancelled = false
    getPushStatus().then((next) => {
      if (!cancelled) setStatus(next)
    })
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  // Synchronise l'abonnement de l'appareil avec les réglages (y compris venant d'un autre appareil).
  useEffect(() => {
    if (!ready || !db || !userId) return undefined
    let cancelled = false
    const sync = async () => {
      try {
        const current = await getStatusAndSubscription()
        const rhythm = JSON.parse(scheduleKey)
        const tz = currentTimeZone()
        if (enabled) {
          if (current.subscription) await updatePushSchedule({ db, userId, schedule: rhythm, tz })
          // Permission déjà accordée : l'abonnement ne nécessite pas de geste.
          else if (current.status === 'granted-unsubscribed') await subscribePush({ db, userId, schedule: rhythm, tz })
        } else if (current.subscription) {
          await unsubscribePush({ db })
        }
      } catch {
        // Réseau / serveur indisponible : nouvel essai au prochain changement ou lancement.
      }
      if (!cancelled) refresh()
    }
    sync()
    return () => {
      cancelled = true
    }
  }, [ready, db, userId, enabled, scheduleKey, refresh])

  /** À appeler depuis un geste utilisateur (permission demandée immédiatement). */
  const enable = useCallback(async () => {
    const { db: client, userId: id, schedule: rhythm } = latest.current
    setBusy(true)
    try {
      const next = await subscribePush({ db: client, userId: id, schedule: rhythm, tz: currentTimeZone() })
      setStatus(next)
      return next
    } catch {
      return refresh()
    } finally {
      setBusy(false)
    }
  }, [refresh])

  const test = useCallback(async () => {
    try {
      return await showTestNotification()
    } catch {
      return false
    } finally {
      refresh()
    }
  }, [refresh])

  return useMemo(() => ({ status, busy, enable, test, refresh }), [status, busy, enable, test, refresh])
}

async function getStatusAndSubscription() {
  const [status, subscription] = await Promise.all([getPushStatus(), getCurrentSubscription()])
  return { status, subscription }
}
