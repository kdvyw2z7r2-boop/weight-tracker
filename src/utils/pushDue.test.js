import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { isReminderDue, normalizePushSchedule, weekdayOf, zonedDateTime } from './pushDue'
import { normalizeWeighInSchedule } from './weighInSchedule'

// Dimanche 6 déc. 2026.
const base = { localDate: '2026-12-06', localTime: '09:00', lastSentDate: null, hasEntryToday: false, lastEntryDate: null }
const daily = { mode: 'daily', time: '08:00' }

describe('isReminderDue — quotidien', () => {
  it('après l’heure, pas pesé : dû', () => {
    expect(isReminderDue({ ...base, schedule: daily, lastEntryDate: '2026-12-05' })).toBe(true)
  })
  it('avant l’heure : pas dû ; pile à l’heure : dû', () => {
    expect(isReminderDue({ ...base, schedule: daily, localTime: '07:59' })).toBe(false)
    expect(isReminderDue({ ...base, schedule: daily, localTime: '08:00' })).toBe(true)
  })
  it('déjà pesé aujourd’hui : pas dû', () => {
    expect(isReminderDue({ ...base, schedule: daily, hasEntryToday: true })).toBe(false)
    expect(isReminderDue({ ...base, schedule: daily, lastEntryDate: '2026-12-06' })).toBe(false)
  })
  it('déjà envoyé aujourd’hui : pas dû ; envoyé hier : dû', () => {
    expect(isReminderDue({ ...base, schedule: daily, lastSentDate: '2026-12-06' })).toBe(false)
    expect(isReminderDue({ ...base, schedule: daily, lastSentDate: '2026-12-05' })).toBe(true)
  })
  it('rythme absent ou invalide : quotidien à 08:00', () => {
    expect(isReminderDue({ ...base, schedule: null })).toBe(true)
    expect(isReminderDue({ ...base, schedule: { time: 'nope' }, localTime: '07:00' })).toBe(false)
  })
  it('date/heure locales invalides : jamais dû', () => {
    expect(isReminderDue({ ...base, schedule: daily, localDate: 'x' })).toBe(false)
    expect(isReminderDue({ ...base, schedule: daily, localTime: '9:00' })).toBe(false)
  })
})

describe('isReminderDue — jours choisis', () => {
  const weekdays = { mode: 'weekdays', days: [1, 3, 5], time: '07:30' }
  it('jour prévu (lundi) : dû', () => {
    expect(isReminderDue({ ...base, schedule: weekdays, localDate: '2026-12-07' })).toBe(true)
  })
  it('jour non prévu (dimanche) : pas dû', () => {
    expect(isReminderDue({ ...base, schedule: weekdays })).toBe(false)
  })
  it('jour prévu mais avant l’heure : pas dû', () => {
    expect(isReminderDue({ ...base, schedule: weekdays, localDate: '2026-12-09', localTime: '07:29' })).toBe(false)
  })
})

describe('isReminderDue — intervalle', () => {
  const interval = { mode: 'interval', every: 3, time: '08:00' }
  it('échéance atteinte ou dépassée : dû', () => {
    expect(isReminderDue({ ...base, schedule: interval, lastEntryDate: '2026-12-03' })).toBe(true)
    expect(isReminderDue({ ...base, schedule: interval, lastEntryDate: '2026-11-20' })).toBe(true)
  })
  it('échéance pas encore atteinte : pas dû', () => {
    expect(isReminderDue({ ...base, schedule: interval, lastEntryDate: '2026-12-04' })).toBe(false)
  })
  it('aucune pesée : dû', () => {
    expect(isReminderDue({ ...base, schedule: interval })).toBe(true)
  })
  it('traverse les changements de mois / d’heure', () => {
    expect(isReminderDue({ ...base, schedule: interval, localDate: '2026-03-30', lastEntryDate: '2026-03-27' })).toBe(true)
    expect(isReminderDue({ ...base, schedule: interval, localDate: '2026-03-29', lastEntryDate: '2026-03-27' })).toBe(false)
  })
})

describe('fuseaux (gérés par l’appelant via zonedDateTime)', () => {
  it('même instant, dates locales différentes', () => {
    const instant = new Date('2026-12-06T23:30:00Z')
    expect(zonedDateTime(instant, 'Europe/Paris')).toEqual({ localDate: '2026-12-07', localTime: '00:30' })
    expect(zonedDateTime(instant, 'America/New_York')).toEqual({ localDate: '2026-12-06', localTime: '18:30' })
    expect(zonedDateTime(instant, 'UTC')).toEqual({ localDate: '2026-12-06', localTime: '23:30' })
  })
  it('lundi à Paris alors que c’est encore dimanche en UTC', () => {
    const local = zonedDateTime(new Date('2026-12-06T23:30:00Z'), 'Europe/Paris')
    const schedule = { mode: 'weekdays', days: [1], time: '00:15' }
    expect(isReminderDue({ ...base, ...local, schedule })).toBe(true)
  })
  it('weekdayOf indépendant du fuseau', () => {
    expect(weekdayOf('2026-12-06')).toBe(0)
    expect(weekdayOf('2026-12-07')).toBe(1)
  })
})

describe('cohérence avec weighInSchedule', () => {
  it('normalisation identique', () => {
    for (const raw of [undefined, { mode: 'weekdays', days: [5, 1, 1, 9], every: 40, time: '06:45' }, { mode: 'interval', every: 1 }]) {
      expect(normalizePushSchedule(raw)).toEqual(normalizeWeighInSchedule(raw))
    }
  })
})

describe('copie de l’Edge Function', () => {
  it('supabase/functions/send-weigh-in-reminders/pushDue.js est identique à src/utils/pushDue.js', () => {
    const app = readFileSync(fileURLToPath(new URL('./pushDue.js', import.meta.url)), 'utf8')
    const edge = readFileSync(
      fileURLToPath(new URL('../../supabase/functions/send-weigh-in-reminders/pushDue.js', import.meta.url)),
      'utf8',
    )
    expect(edge).toBe(app)
  })
})
