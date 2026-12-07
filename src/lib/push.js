// Abonnement Web Push de l'appareil aux rappels de pesée (table public.push_subscriptions).
// L'envoi est fait côté serveur par l'Edge Function send-weigh-in-reminders.

/** Clé publique VAPID (publique par nature) ; surchargeable par VITE_VAPID_PUBLIC_KEY. */
export const VAPID_PUBLIC_KEY =
  import.meta.env.VITE_VAPID_PUBLIC_KEY ||
  'BOQXtTrT1FgCDhOghXYx4j4my_KX0IEGWG4b17s6-AOCC1zKREBLbXBdfj1zTWhtwK1uJXylXkD99k7eQaK7_q4'

const TABLE = 'push_subscriptions'

/** Clé base64url → Uint8Array (applicationServerKey). */
export function urlBase64ToUint8Array(value) {
  const padded = (value + '='.repeat((4 - (value.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  return Uint8Array.from(raw, (char) => char.charCodeAt(0))
}

/** iPhone / iPad (y compris iPadOS qui se présente comme un Mac tactile). */
export function detectIOS(nav = globalThis.navigator) {
  if (!nav) return false
  return /iPad|iPhone|iPod/.test(nav.userAgent ?? '') || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1)
}

/** App lancée depuis l'écran d'accueil (PWA installée). */
export function isStandalone(win = globalThis.window) {
  if (!win) return false
  return Boolean(win.matchMedia?.('(display-mode: standalone)')?.matches || win.navigator?.standalone)
}

export function isPushSupported(win = globalThis.window) {
  return Boolean(win && 'serviceWorker' in win.navigator && 'PushManager' in win && 'Notification' in win)
}

/**
 * Statut push dérivé (pur) :
 * 'needs-install' (iOS hors écran d'accueil) | 'unsupported' | 'denied' | 'default'
 * | 'granted-unsubscribed' | 'subscribed'.
 */
export function derivePushStatus({ supported, ios, standalone, permission, subscribed }) {
  if (ios && !standalone) return 'needs-install'
  if (!supported) return 'unsupported'
  if (permission === 'denied') return 'denied'
  if (permission !== 'granted') return 'default'
  return subscribed ? 'subscribed' : 'granted-unsubscribed'
}

async function getRegistration() {
  if (!('serviceWorker' in navigator)) return null
  try {
    return (await navigator.serviceWorker.getRegistration()) ?? null
  } catch {
    return null
  }
}

/** Enregistrement du SW actif (échoue au bout de `ms` si aucun SW, ex. en dev). */
function readyRegistration(ms = 8000) {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, reject) => setTimeout(() => reject(new Error('Service worker indisponible.')), ms)),
  ])
}

/** Abonnement push courant de cet appareil (ou null). */
export async function getCurrentSubscription() {
  if (!isPushSupported()) return null
  const registration = await getRegistration()
  if (!registration?.pushManager) return null
  try {
    return await registration.pushManager.getSubscription()
  } catch {
    return null
  }
}

export async function getPushStatus() {
  const supported = isPushSupported()
  const subscription = supported ? await getCurrentSubscription() : null
  return derivePushStatus({
    supported,
    ios: detectIOS(),
    standalone: isStandalone(),
    permission: supported ? Notification.permission : 'default',
    subscribed: Boolean(subscription),
  })
}

/** Fuseau IANA de l'appareil (ex. 'Europe/Paris'). */
export function currentTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

/** Ligne de push_subscriptions pour un abonnement navigateur. */
export function subscriptionRow({ subscription, userId, schedule, tz, enabled = true }) {
  const json = typeof subscription.toJSON === 'function' ? subscription.toJSON() : subscription
  return {
    endpoint: json.endpoint,
    user_id: userId,
    p256dh: json.keys?.p256dh,
    auth: json.keys?.auth,
    tz: tz || currentTimeZone(),
    schedule,
    enabled,
    updated_at: new Date().toISOString(),
  }
}

async function saveRow(db, row) {
  const { error } = await db.from(TABLE).upsert(row, { onConflict: 'endpoint' })
  if (error) throw new Error(error.message)
}

/**
 * Demande la permission (à appeler depuis un geste utilisateur : requestPermission en premier),
 * abonne l'appareil et enregistre l'abonnement. Renvoie le statut final.
 */
export async function subscribePush({ db, userId, schedule, tz }) {
  if (!isPushSupported()) return getPushStatus()
  const permission =
    Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission
  if (permission !== 'granted') return getPushStatus()
  if (!db || !userId) throw new Error('Synchronisation cloud indisponible.')

  const registration = await readyRegistration()
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    }))
  await saveRow(db, subscriptionRow({ subscription, userId, schedule, tz }))
  return 'subscribed'
}

/** Met à jour rythme / fuseau / activation de l'abonnement de cet appareil (sans effet s'il n'y en a pas). */
export async function updatePushSchedule({ db, userId, schedule, tz, enabled = true }) {
  if (!db || !userId) return false
  const subscription = await getCurrentSubscription()
  if (!subscription) return false
  await saveRow(db, subscriptionRow({ subscription, userId, schedule, tz, enabled }))
  return true
}

/** Désabonne l'appareil et supprime sa ligne côté serveur. */
export async function unsubscribePush({ db }) {
  const subscription = await getCurrentSubscription()
  if (!subscription) return false
  if (db) {
    const { error } = await db.from(TABLE).delete().eq('endpoint', subscription.endpoint)
    if (error) throw new Error(error.message)
  }
  await subscription.unsubscribe()
  return true
}

/** Notification locale de test via le service worker. */
export async function showTestNotification() {
  if (!isPushSupported()) return false
  const permission =
    Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission
  if (permission !== 'granted') return false
  const registration = await readyRegistration()
  const scope = registration.scope
  await registration.showNotification('Pesée du jour', {
    body: 'Test : les notifications fonctionnent sur cet appareil.',
    icon: new URL('icons/icon-192.png', scope).href,
    badge: new URL('icons/badge-96.png', scope).href,
    tag: 'weigh-in-test',
    data: { url: '/' },
  })
  return true
}

/**
 * Texte (français) du statut push pour la section « Pesées ».
 * { text, tone: 'ok' | 'warn' | 'info', canEnable, canTest }
 */
export function describePushStatus(status, { enabled = false, ios = false } = {}) {
  switch (status) {
    case 'subscribed':
      return enabled
        ? { text: 'Notifications activées sur cet appareil', tone: 'ok', canEnable: false, canTest: true }
        : { text: 'Active l’alerte pour recevoir une notification à l’heure de la pesée.', tone: 'info', canEnable: false, canTest: true }
    case 'needs-install':
      return { text: 'Installe l’app sur l’écran d’accueil pour recevoir les notifications', tone: 'warn', canEnable: false, canTest: false }
    case 'denied':
      return {
        text: ios
          ? 'Notifications bloquées : autorise-les dans Réglages iPhone > Notifications'
          : 'Notifications bloquées : autorise-les dans les réglages du navigateur',
        tone: 'warn',
        canEnable: false,
        canTest: false,
      }
    case 'unsupported':
      return {
        text: 'Notifications non prises en charge ici : l’alerte s’affichera dans l’app.',
        tone: 'info',
        canEnable: false,
        canTest: false,
      }
    default:
      return enabled
        ? { text: 'Notifications pas encore activées sur cet appareil', tone: 'warn', canEnable: true, canTest: status === 'granted-unsubscribed' }
        : {
            text: 'Active l’alerte pour recevoir une notification à l’heure de la pesée, même app fermée.',
            tone: 'info',
            canEnable: false,
            canTest: status === 'granted-unsubscribed',
          }
  }
}
