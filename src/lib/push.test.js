import { describe, expect, it } from 'vitest'
import { derivePushStatus, describePushStatus, detectIOS, subscriptionRow, urlBase64ToUint8Array, VAPID_PUBLIC_KEY } from './push'

const base = { supported: true, ios: false, standalone: false, permission: 'default', subscribed: false }

describe('derivePushStatus', () => {
  it('iOS hors écran d’accueil : installer d’abord', () => {
    expect(derivePushStatus({ ...base, ios: true, supported: false })).toBe('needs-install')
    expect(derivePushStatus({ ...base, ios: true, standalone: true, permission: 'granted', subscribed: true })).toBe('subscribed')
  })
  it('non pris en charge', () => {
    expect(derivePushStatus({ ...base, supported: false })).toBe('unsupported')
  })
  it('permission refusée / à demander', () => {
    expect(derivePushStatus({ ...base, permission: 'denied' })).toBe('denied')
    expect(derivePushStatus(base)).toBe('default')
  })
  it('permission accordée : abonné ou non', () => {
    expect(derivePushStatus({ ...base, permission: 'granted' })).toBe('granted-unsubscribed')
    expect(derivePushStatus({ ...base, permission: 'granted', subscribed: true })).toBe('subscribed')
  })
})

describe('describePushStatus', () => {
  it('textes clés', () => {
    expect(describePushStatus('subscribed', { enabled: true }).text).toBe('Notifications activées sur cet appareil')
    expect(describePushStatus('needs-install').text).toBe('Installe l’app sur l’écran d’accueil pour recevoir les notifications')
    expect(describePushStatus('denied', { ios: true }).text).toBe('Notifications bloquées : autorise-les dans Réglages iPhone > Notifications')
  })
  it('bouton d’activation seulement si alerte active et pas encore abonné', () => {
    expect(describePushStatus('default', { enabled: true }).canEnable).toBe(true)
    expect(describePushStatus('granted-unsubscribed', { enabled: true }).canEnable).toBe(true)
    expect(describePushStatus('default', { enabled: false }).canEnable).toBe(false)
    expect(describePushStatus('subscribed', { enabled: true }).canEnable).toBe(false)
  })
})

describe('helpers', () => {
  it('clé VAPID décodée : point P-256 non compressé (65 octets, 0x04)', () => {
    const key = urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
    expect(key).toHaveLength(65)
    expect(key[0]).toBe(4)
  })
  it('détection iOS', () => {
    expect(detectIOS({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' })).toBe(true)
    expect(detectIOS({ userAgent: 'Macintosh', platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true)
    expect(detectIOS({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', platform: 'Linux' })).toBe(false)
  })
  it('ligne d’abonnement', () => {
    const subscription = { toJSON: () => ({ endpoint: 'https://push/x', keys: { p256dh: 'p', auth: 'a' } }) }
    const schedule = { mode: 'daily', days: [1, 3, 5], every: 2, time: '08:00' }
    expect(subscriptionRow({ subscription, userId: 'u1', schedule, tz: 'Europe/Paris' })).toMatchObject({
      endpoint: 'https://push/x',
      user_id: 'u1',
      p256dh: 'p',
      auth: 'a',
      tz: 'Europe/Paris',
      schedule,
      enabled: true,
    })
  })
})
