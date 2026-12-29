import { describe, expect, it } from 'vitest'
import { computeChallengeStats } from './challengeStats'
import { computeMonthlyReport, defaultReportMonth, monthBounds, reportMonths, reportTitle } from './monthlyReport'

const now = new Date(2026, 11, 7, 10) // lun. 7 déc. 2026
const schedule = { mode: 'weekdays', days: [1, 3, 5], every: 2, time: '07:30' }
const settings = {
  unit: 'kg',
  targetWeight: 75,
  height: 178,
  profileSetAt: 1,
  weighInSchedule: schedule,
  challengeStartDate: '2026-11-09',
  challengeStartWeight: 84,
}
// Lun/mer/ven de novembre à partir du 9, puis 2 et 4 déc.
const dates = ['2026-11-09', '2026-11-11', '2026-11-13', '2026-11-16', '2026-11-18', '2026-11-23', '2026-11-25', '2026-11-27', '2026-11-30', '2026-12-02', '2026-12-04']
const entries = [
  { date: '2026-10-20', weight: 86, createdAt: 0 },
  ...dates.map((date, i) => ({ date, weight: 84 - i * 0.3, createdAt: i + 1 })),
]
const stats = computeChallengeStats({ entries, settings, now })

describe('monthBounds / reportMonths / defaultReportMonth', () => {
  it('bornes du mois', () => {
    expect(monthBounds('2026-02')).toEqual({ first: '2026-02-01', last: '2026-02-28' })
    expect(monthBounds('2026-12')).toEqual({ first: '2026-12-01', last: '2026-12-31' })
  })

  it('mois du défi, du plus récent au plus ancien', () => {
    expect(reportMonths('2026-11-09', now)).toEqual(['2026-12', '2026-11'])
    expect(reportMonths('2025-12-20', new Date(2026, 1, 3))).toEqual(['2026-02', '2026-01', '2025-12'])
    expect(reportMonths(null, now)).toEqual([])
  })

  it('les 7 premiers jours : mois écoulé ; ensuite mois en cours', () => {
    expect(defaultReportMonth('2026-11-09', now)).toBe('2026-11')
    expect(defaultReportMonth('2026-11-09', new Date(2026, 11, 8))).toBe('2026-12')
    // défi commencé ce mois-ci : pas de mois écoulé
    expect(defaultReportMonth('2026-12-04', now)).toBe('2026-12')
  })
})

describe('reportTitle', () => {
  it('élision et année si différente', () => {
    expect(reportTitle('2026-11', now)).toBe('Rapport de novembre')
    expect(reportTitle('2026-04', now)).toBe('Rapport d’avril')
    expect(reportTitle('2026-08', now)).toBe('Rapport d’août')
    expect(reportTitle('2025-12', now)).toBe('Rapport de décembre 2025')
  })
})

describe('computeMonthlyReport', () => {
  it('régularité et meilleure série du mois : même jeu de pesées (stats.adherenceIn / bestStreakIn)', () => {
    const calls = []
    const fake = {
      ...stats,
      adherenceIn: (from, to) => (calls.push(['adh', from, to]), { expected: 4, done: 3 }),
      bestStreakIn: (from, to) => (calls.push(['best', from, to]), 3),
    }
    const r = computeMonthlyReport({ month: '2026-11', stats: fake, settings, now })
    expect(r.adherence).toEqual({ expected: 4, done: 3 })
    expect(r.bestStreak).toBe(3)
    expect(calls).toEqual([['adh', '2026-11-09', '2026-11-30'], ['best', '2026-11-09', '2026-11-30']])
  })

  it('novembre : borné au défi, tendance début → fin, min/max, régularité', () => {
    const r = computeMonthlyReport({ month: '2026-11', stats, settings, now })
    expect(r.from).toBe('2026-11-09')
    expect(r.to).toBe('2026-11-30')
    expect(r.isCurrent).toBe(false)
    expect(r.entriesCount).toBe(9)
    expect(r.trend.start).toBe(84)
    expect(r.trend.delta).toBeLessThan(0)
    expect(r.min).toBeCloseTo(81.6, 5)
    expect(r.max).toBe(84)
    expect(r.pacePerWeek).toBeLessThan(0)
    // 9 → 30 nov. : 10 jours prévus, 9 pesés (le 20 manqué) ; meilleure série 5 (23 → 30 + ...)
    expect(r.adherence).toEqual({ expected: 10, done: 9 })
    expect(r.bestStreak).toBe(5)
  })

  it('décembre (en cours) : tendance depuis la fin de novembre, pas de rythme sur < 7 jours', () => {
    const r = computeMonthlyReport({ month: '2026-12', stats, settings, now })
    expect(r.isCurrent).toBe(true)
    expect(r.to).toBe('2026-12-07')
    expect(r.entriesCount).toBe(2)
    const nov = computeMonthlyReport({ month: '2026-11', stats, settings, now })
    expect(r.trend.start).toBe(nov.trend.end)
    expect(r.pacePerWeek).toBeNull()
  })

  it('mensurations, badges, photos du mois', () => {
    const measurements = {
      a: { id: 'a', date: '2026-11-01', waist: 98, updatedAt: 1 },
      b: { id: 'b', date: '2026-11-15', waist: 96.5, arm: 34, updatedAt: 2 },
      c: { id: 'c', date: '2026-11-28', waist: 95, arm: 34.5, updatedAt: 3 },
    }
    const photos = [
      { date: '2026-10-26', url: 'x' },
      { date: '2026-11-10', url: 'y' },
      { date: '2026-11-20', url: 'z' },
      { date: '2026-11-29', url: 'w' },
    ]
    const badges = [
      { id: 'path-first', earned: true, earnedAt: '2026-11-18' },
      { id: 'loss-3', earned: true, earnedAt: '2026-12-02' },
      { id: 'loss-5', earned: false, earnedAt: null },
    ]
    const r = computeMonthlyReport({ month: '2026-11', stats, settings, measurements, photos, badges, now })
    expect(r.measurements.zones).toEqual([
      { key: 'waist', label: 'Taille', delta: -3 },
      { key: 'arm', label: 'Bras', delta: 0.5 },
    ])
    expect(r.measurements.total).toBe(-2.5)
    expect(r.badges.map((b) => b.id)).toEqual(['path-first'])
    expect(r.photoPair.before.date).toBe('2026-11-10')
    expect(r.photoPair.after.date).toBe('2026-11-29')

    const one = computeMonthlyReport({ month: '2026-12', stats, settings, photos, now })
    expect(one.photoPair).toBeNull()
  })

  it('une seule pesée (défi démarré il y a 3 jours) : rapport partiel sans erreur', () => {
    const single = computeChallengeStats({
      entries: [{ date: '2026-12-04', weight: 80, createdAt: 1 }],
      settings: { ...settings, challengeStartDate: '2026-12-04', challengeStartWeight: 80 },
      now,
    })
    const r = computeMonthlyReport({ month: '2026-12', stats: single, settings, now })
    expect(r.hasData).toBe(true)
    expect(r.entriesCount).toBe(1)
    expect(r.trend).toEqual({ start: 80, end: 80, delta: 0 })
    expect(r.pacePerWeek).toBeNull()
    expect(r.from).toBe('2026-12-04')
  })

  it('aucun défi : rapport vide', () => {
    const r = computeMonthlyReport({ month: '2026-12', stats: computeChallengeStats({ entries: [], settings: {}, now }), now })
    expect(r.hasData).toBe(false)
    expect(r.trend).toBeNull()
  })
})
