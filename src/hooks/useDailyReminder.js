import { useEffect, useRef } from 'react'
import { localIsoDate } from '../utils/dates'
import { getReminderStorageKey, msUntilNextReminder, shouldRemind } from '../utils/reminder'
import { isScheduledDay, normalizeWeighInSchedule } from '../utils/weighInSchedule'
import useToast from './useToast'

function readLast(userId) {
  try {
    return localStorage.getItem(getReminderStorageKey(userId))
  } catch {
    return null
  }
}

function writeLast(userId, date) {
  try {
    localStorage.setItem(getReminderStorageKey(userId), date)
  } catch {
    // Stockage indisponible : on ignore.
  }
}

async function showSystemNotification() {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false
  if (!('serviceWorker' in navigator)) return false
  try {
    const registration = await navigator.serviceWorker.getRegistration()
    if (!registration) return false
    await registration.showNotification('Pesée du jour', {
      body: "C'est l'heure de ta pesée : pense à enregistrer ton poids.",
      icon: `${import.meta.env.BASE_URL}icons/icon-192.png`,
      badge: `${import.meta.env.BASE_URL}icons/badge-96.png`,
      tag: 'daily-reminder',
    })
    return true
  } catch {
    return false
  }
}

/**
 * Alerte de pesée locale « best effort » : à l'ouverture, au retour au premier plan, et à l'heure du
 * rythme de pesée si l'app est ouverte — uniquement les jours de pesée prévus (weighInSchedule).
 * Repli du Web Push : si l'appareil est abonné (pushActive), pas de notification système en double.
 */
export default function useDailyReminder({ userId, settings, entries, onAdd, ready = true, pushActive = false }) {
  const { show } = useToast()
  const latest = useRef({})
  useEffect(() => {
    latest.current = { entries, onAdd, show, pushActive }
  })

  const enabled = ready && Boolean(userId) && Boolean(settings?.reminderEnabled)
  const schedule = normalizeWeighInSchedule(settings?.weighInSchedule, settings?.reminderTime)
  const reminderTime = schedule.time
  const scheduleKey = JSON.stringify(schedule)

  useEffect(() => {
    if (!enabled) return undefined
    let timer = null

    const check = async () => {
      const now = new Date()
      const today = localIsoDate(now)
      const { entries: list, pushActive: viaPush } = latest.current
      const rhythm = JSON.parse(scheduleKey)
      const lastDate = (list ?? []).reduce((max, entry) => (entry.date <= today && (!max || entry.date > max) ? entry.date : max), null)
      const due = shouldRemind({
        now,
        reminderTime,
        enabled,
        hasEntryToday: (list ?? []).some((entry) => entry.date === today),
        lastRemindedDate: readLast(userId),
        // Jours choisis : seulement ces jours-là ; intervalle : dès l'échéance (dernière pesée + every).
        scheduledToday: isScheduledDay(rhythm, now, lastDate),
      })
      if (!due) return
      writeLast(userId, today)
      // Abonné au push : la notification système vient du serveur ; ici seulement un toast si l'app est visible.
      if (viaPush && document.visibilityState !== 'visible') return
      const sent = viaPush ? false : await showSystemNotification()
      if (sent) return
      const { onAdd: addNow, show: toastNow } = latest.current
      toastNow("Pense à enregistrer ton poids aujourd'hui.", {
        action: { label: 'Ajouter', onClick: () => addNow?.() },
        duration: 8000,
      })
    }

    const arm = () => {
      clearTimeout(timer)
      const delay = msUntilNextReminder(new Date(), reminderTime)
      if (delay != null) {
        timer = setTimeout(() => {
          check()
          arm()
        }, delay + 250)
      }
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        check()
        arm()
      }
    }

    check()
    arm()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [enabled, reminderTime, scheduleKey, userId])
}
