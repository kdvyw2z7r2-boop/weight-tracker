import { describe, expect, it } from 'vitest'
import {
  describeNextWeighIn,
  describeSchedule,
  formatWeighInDay,
  isScheduledDay,
  nextWeighIn,
  normalizeWeighInSchedule,
} from './weighInSchedule'

// Dimanche 6 déc. 2026, 10 h.
const now = new Date(2026, 11, 6, 10, 0)
const e = (...dates) => dates.map((date, i) => ({ id: String(i), date, weight: 80 }))

describe('normalizeWeighInSchedule', () => {
  it('défaut : quotidien, heure de rappel existante', () => {
    expect(normalizeWeighInSchedule(undefined, '07:15')).toEqual({ mode: 'daily', days: [1, 3, 5], every: 2, time: '07:15' })
    expect(normalizeWeighInSchedule(null).time).toBe('08:00')
  })
  it('nettoie jours, intervalle et heure', () => {
    expect(normalizeWeighInSchedule({ mode: 'weekdays', days: [5, 1, 1, 9, -1], every: 40, time: '25:00' }, 'x')).toEqual({
      mode: 'weekdays',
      days: [1, 5],
      every: 14,
      time: '08:00',
    })
    expect(normalizeWeighInSchedule({ mode: 'nope', every: 1 }).mode).toBe('daily')
    expect(normalizeWeighInSchedule({ every: 1 }).every).toBe(2)
  })
})

describe('nextWeighIn — quotidien', () => {
  const schedule = { mode: 'daily', time: '08:00' }
  it('aucune pesée : aujourd’hui', () => {
    expect(nextWeighIn({ schedule, entries: [], now })).toMatchObject({ date: '2026-12-06', isToday: true, isDone: false, isOverdue: false })
  })
  it('pesé hier : aujourd’hui', () => {
    expect(nextWeighIn({ schedule, entries: e('2026-12-05'), now })).toMatchObject({ date: '2026-12-06', isToday: true })
  })
  it('déjà pesé aujourd’hui : fait, prochaine demain', () => {
    expect(nextWeighIn({ schedule, entries: e('2026-12-06', '2026-12-05'), now })).toMatchObject({
      date: '2026-12-06',
      isToday: true,
      isDone: true,
      nextDate: '2026-12-07',
    })
  })
  it('dernière pesée il y a 3 jours : en retard depuis 2 jours', () => {
    expect(nextWeighIn({ schedule, entries: e('2026-12-03'), now })).toMatchObject({
      date: '2026-12-04',
      isOverdue: true,
      overdueDays: 2,
      isToday: false,
    })
  })
})

describe('nextWeighIn — jours choisis', () => {
  // Lundi (1) et jeudi (4).
  const schedule = { mode: 'weekdays', days: [1, 4], time: '07:30' }
  it('dimanche, pesé jeudi : lundi prochain', () => {
    expect(nextWeighIn({ schedule, entries: e('2026-12-03'), now })).toMatchObject({
      date: '2026-12-07',
      time: '07:30',
      isToday: false,
      isOverdue: false,
    })
  })
  it('jeudi manqué : en retard', () => {
    expect(nextWeighIn({ schedule, entries: e('2026-11-30'), now })).toMatchObject({ date: '2026-12-03', isOverdue: true, overdueDays: 3 })
  })
  it('pesée hors jour prévu aujourd’hui : pas « fait », prochaine lundi', () => {
    expect(nextWeighIn({ schedule, entries: e('2026-12-06'), now })).toMatchObject({ date: '2026-12-07', isDone: false })
  })
  it('aucune pesée, jour non prévu : prochain jour prévu', () => {
    expect(nextWeighIn({ schedule, entries: [], now })).toMatchObject({ date: '2026-12-07', isToday: false })
  })
})

describe('nextWeighIn — intervalle', () => {
  const schedule = { mode: 'interval', every: 3, time: '08:00' }
  it('compte depuis la dernière pesée', () => {
    expect(nextWeighIn({ schedule, entries: e('2026-12-05'), now })).toMatchObject({ date: '2026-12-08', isToday: false })
    expect(nextWeighIn({ schedule, entries: e('2026-12-03'), now })).toMatchObject({ date: '2026-12-06', isToday: true })
    expect(nextWeighIn({ schedule, entries: e('2026-12-01'), now })).toMatchObject({ date: '2026-12-04', isOverdue: true, overdueDays: 2 })
  })
  it('pesé aujourd’hui : prochaine dans 3 jours', () => {
    expect(nextWeighIn({ schedule, entries: e('2026-12-06'), now })).toMatchObject({ isDone: true, nextDate: '2026-12-09' })
  })
  it('ignore les pesées futures', () => {
    expect(nextWeighIn({ schedule, entries: e('2026-12-20', '2026-12-05'), now })).toMatchObject({ date: '2026-12-08' })
  })
})

describe('isScheduledDay', () => {
  it('par mode', () => {
    expect(isScheduledDay({ mode: 'daily' }, now)).toBe(true)
    expect(isScheduledDay({ mode: 'weekdays', days: [0] }, now)).toBe(true)
    expect(isScheduledDay({ mode: 'weekdays', days: [1] }, now)).toBe(false)
    expect(isScheduledDay({ mode: 'interval', every: 3 }, now, '2026-12-04')).toBe(false)
    expect(isScheduledDay({ mode: 'interval', every: 3 }, now, '2026-12-03')).toBe(true)
    expect(isScheduledDay({ mode: 'interval', every: 3 }, now, null)).toBe(true)
  })
})

describe('libellés', () => {
  it('jour relatif', () => {
    expect(formatWeighInDay('2026-12-06', now)).toBe('Aujourd’hui')
    expect(formatWeighInDay('2026-12-07', now)).toBe('Demain')
    expect(formatWeighInDay('2026-12-10', now)).toBe('Jeudi 10 déc.')
  })
  it('carte', () => {
    expect(describeNextWeighIn({ date: '2026-12-06', time: '08:00', isToday: true }, now).title).toBe('Aujourd’hui · 08:00')
    expect(describeNextWeighIn({ date: '2026-12-04', time: '08:00', isOverdue: true, overdueDays: 2 }, now).title).toBe(
      'En retard depuis 2 jours',
    )
    expect(describeNextWeighIn({ date: '2026-12-05', time: '08:00', isOverdue: true, overdueDays: 1 }, now).title).toBe(
      'En retard depuis 1 jour',
    )
    expect(
      describeNextWeighIn({ date: '2026-12-06', time: '08:00', isToday: true, isDone: true, nextDate: '2026-12-07' }, now).subtitle,
    ).toBe('Prochaine : Demain · 08:00')
  })
  it('rythme', () => {
    expect(describeSchedule({ mode: 'daily' })).toBe('Tous les jours')
    expect(describeSchedule({ mode: 'interval', every: 3 })).toBe('Tous les 3 jours')
    expect(describeSchedule({ mode: 'weekdays', days: [0, 1, 5] })).toBe('Lun, ven, dim')
  })
})
