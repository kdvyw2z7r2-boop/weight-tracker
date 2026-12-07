import { describe, expect, it } from 'vitest'
import {
  computeChallengeStats,
  computeTrend,
  goalDirection,
  isGoodChange,
  isProfileSet,
  scheduledDays,
  scheduleAdherence,
  scheduleStreak,
  TREND_TAU_DAYS,
} from './challengeStats'
import { defaultSettings } from './syncMerge'

// Pesées au format useSync (date DESC).
const entries = (list) =>
  list
    .map(([date, weight], i) => ({ id: `e${i}`, date, weight, note: '', createdAt: i }))
    .sort((a, b) => (a.date < b.date ? 1 : -1))

const NOW = new Date(2026, 11, 7, 10) // lundi 7 déc. 2026
const user = { ...defaultSettings, targetWeight: 75, height: 180, profileSetAt: 1 }
const lmv = { mode: 'weekdays', days: [1, 3, 5], every: 2, time: '08:00' }

describe('computeChallengeStats — cas limites', () => {
  it('0 pesée : tout est null / vide, sans erreur', () => {
    const s = computeChallengeStats({ entries: [], settings: user, now: NOW })
    expect(s.start).toBeNull()
    expect(s.current).toBeNull()
    expect(s.entriesInChallenge).toEqual([])
    expect(s.trend).toEqual({ value: null, series: [] })
    expect(s.pace).toBeNull()
    expect(s.deltaFromStart).toEqual({ trend: null, raw: null })
    expect(s.progressPct).toBeNull()
    expect(s.eta).toEqual({ date: null, reason: 'not-enough-data' })
    expect(s.goal).toEqual({ target: 75, direction: null, reached: false })
    expect(s.streak).toBe(0)
  })

  it('1 pesée (défi démarré il y a 3 jours, 80 kg) : départ = actuel, pas de rythme ni de date', () => {
    const settings = { ...user, challengeStartDate: '2026-12-04', weighInSchedule: lmv }
    const s = computeChallengeStats({ entries: entries([['2026-12-04', 80]]), settings, now: NOW })
    expect(s.start).toEqual({ date: '2026-12-04', weight: 80 })
    expect(s.current).toEqual({ date: '2026-12-04', weight: 80, isToday: false, daysAgo: 3 })
    expect(s.goal).toEqual({ target: 75, direction: 'loss', reached: false })
    expect(s.trend.value).toBe(80)
    expect(s.hasTrend).toBe(false)
    expect(s.pace).toBeNull()
    expect(s.deltaFromStart).toEqual({ trend: 0, raw: 0 })
    expect(s.progressPct).toBe(0)
    expect(s.eta).toEqual({ date: null, reason: 'not-enough-data' })
    // ven. 4 pesé, lun. 7 (aujourd'hui) en attente : série de 1, régularité 1/1.
    expect(s.streak).toBe(1)
    expect(s.adherence).toEqual({ expected: 1, done: 1 })
  })

  it('pesée du jour : isToday et daysAgo = 0', () => {
    const s = computeChallengeStats({ entries: entries([['2026-12-07', 80]]), settings: user, now: NOW })
    expect(s.current).toMatchObject({ isToday: true, daysAgo: 0 })
  })

  it('doublons legacy le même jour : la plus récente compte', () => {
    const list = [
      { id: 'a', date: '2026-12-01', weight: 81, createdAt: 1 },
      { id: 'b', date: '2026-12-01', weight: 80, createdAt: 2 },
    ]
    const s = computeChallengeStats({ entries: list, settings: user, now: NOW })
    expect(s.entriesInChallenge).toHaveLength(1)
    expect(s.current.weight).toBe(80)
  })
})

describe('tendance (EMA pondérée par le temps, τ = 7 j)', () => {
  it('initialisée au premier poids, pas de jours inventés', () => {
    const series = computeTrend([
      { date: '2026-11-01', weight: 80 },
      { date: '2026-11-08', weight: 79 },
    ])
    const alpha = 1 - Math.exp(-7 / TREND_TAU_DAYS)
    expect(series[0].trend).toBe(80)
    expect(series[1].trend).toBeCloseTo(80 + alpha * (79 - 80), 6)
    expect(series).toHaveLength(2)
  })

  it('un trou de 30 jours pèse plus qu’un écart d’un jour', () => {
    const near = computeTrend([{ date: '2026-11-01', weight: 80 }, { date: '2026-11-02', weight: 78 }])
    const far = computeTrend([{ date: '2026-11-01', weight: 80 }, { date: '2026-12-01', weight: 78 }])
    expect(far[1].trend).toBeLessThan(near[1].trend)
    expect(far[1].trend).toBeGreaterThan(78)
  })

  it('le défi démarré en cours d’historique ignore les pesées antérieures', () => {
    const list = entries([['2026-10-01', 95], ['2026-11-01', 90], ['2026-11-08', 89]])
    const s = computeChallengeStats({ entries: list, settings: { ...user, challengeStartDate: '2026-11-01' }, now: NOW })
    expect(s.start).toEqual({ date: '2026-11-01', weight: 90 })
    expect(s.entriesInChallenge.map((e) => e.date)).toEqual(['2026-11-01', '2026-11-08'])
    expect(s.trend.series[0]).toMatchObject({ date: '2026-11-01', trend: 90 })
    expect(s.deltaFromStart.raw).toBe(-1)
    expect(s.deltaFromStart.trend).toBeLessThan(0)
    expect(s.deltaFromStart.trend).toBeGreaterThan(-1)
  })

  it('défi réinitialisé aujourd’hui sans pesée depuis : départ = dernière pesée, pas de tendance', () => {
    const list = entries([['2026-12-01', 82]])
    const s = computeChallengeStats({ entries: list, settings: { ...user, challengeStartDate: '2026-12-07' }, now: NOW })
    expect(s.start).toEqual({ date: '2026-12-07', weight: 82 })
    expect(s.entriesInChallenge).toEqual([])
    expect(s.trend.value).toBeNull()
    expect(s.deltaFromStart).toEqual({ trend: null, raw: 0 })
  })
})

// 25 pesées sur 6 semaines, −0,1 kg/j régulier.
const steady = (from = 90, step = -0.1, days = 42, every = 1.75) => {
  const list = []
  for (let i = 0; i * every <= days && list.length < 25; i += 1) {
    const d = Math.round(i * every)
    const date = new Date(2026, 9, 26 + d)
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    list.push([iso, Math.round((from + step * d) * 100) / 100])
  }
  return entries(list)
}

describe('rythme (moindres carrés sur la tendance)', () => {
  it('≈ −0,7 kg/sem. pour une baisse régulière de 0,1 kg/j', () => {
    const s = computeChallengeStats({ entries: steady(), settings: user, now: NOW })
    expect(s.pace.perWeek).toBeLessThan(-0.55)
    expect(s.pace.perWeek).toBeGreaterThan(-0.8)
    expect(s.pace.windowDays).toBe(14)
  })

  it('null avec < 3 points ou < 7 jours (2 pesées ne suffisent pas)', () => {
    const two = entries([['2026-12-01', 82], ['2026-12-03', 80]])
    expect(computeChallengeStats({ entries: two, settings: user, now: NOW }).pace).toBeNull()
    const short = entries([['2026-12-01', 82], ['2026-12-02', 81], ['2026-12-04', 80]])
    expect(computeChallengeStats({ entries: short, settings: user, now: NOW }).pace).toBeNull()
  })

  it('élargit la fenêtre à 28 jours quand 14 jours ne suffisent pas', () => {
    const sparse = entries([['2026-11-10', 84], ['2026-11-20', 83], ['2026-11-28', 82], ['2026-12-05', 81]])
    const s = computeChallengeStats({ entries: sparse, settings: user, now: NOW })
    expect(s.pace.windowDays).toBe(28)
    expect(s.pace.perWeek).toBeLessThan(0)
  })
})

describe('objectif, progression, date estimée', () => {
  it('progression bornée 0–100 et orientée perte', () => {
    const s = computeChallengeStats({ entries: steady(), settings: user, now: NOW })
    expect(s.goal.direction).toBe('loss')
    expect(s.progressPct).toBeGreaterThan(0)
    expect(s.progressPct).toBeLessThanOrEqual(100)
    const away = computeChallengeStats({ entries: steady(80, 0.05), settings: user, now: NOW })
    expect(away.progressPct).toBe(0)
  })

  it('date estimée : ≥ 5 pesées sur ≥ 10 jours et rythme dans le bon sens', () => {
    const s = computeChallengeStats({ entries: steady(), settings: { ...user, targetWeight: 80 }, now: NOW })
    expect(s.eta.reason).toBe('ok')
    expect(s.eta.date > s.current.date).toBe(true)
  })

  it('pas de date avec 4 pesées, ou sur moins de 10 jours', () => {
    const four = entries([['2026-11-10', 84], ['2026-11-15', 83], ['2026-11-20', 82], ['2026-11-25', 81]])
    expect(computeChallengeStats({ entries: four, settings: user, now: NOW }).eta).toEqual({ date: null, reason: 'not-enough-data' })
    const dense = entries([['2026-12-01', 84], ['2026-12-02', 83.5], ['2026-12-03', 83], ['2026-12-05', 82.5], ['2026-12-07', 82]])
    expect(computeChallengeStats({ entries: dense, settings: user, now: NOW }).eta.reason).toBe('not-enough-data')
  })

  it('pas de date si le rythme s’éloigne de l’objectif', () => {
    const s = computeChallengeStats({ entries: steady(80, 0.05), settings: user, now: NOW })
    expect(s.eta).toEqual({ date: null, reason: 'wrong-direction' })
  })

  it('objectif atteint', () => {
    const s = computeChallengeStats({ entries: steady(), settings: { ...user, targetWeight: 88 }, now: NOW })
    expect(s.goal.reached).toBe(true)
    expect(s.progressPct).toBe(100)
    expect(s.eta.reason).toBe('reached')
  })

  it('prise de poids en lbs : hausse = progrès', () => {
    const settings = { ...user, unit: 'lbs', targetWeight: 150 }
    const s = computeChallengeStats({ entries: steady(130, 0.2), settings, now: NOW })
    expect(s.goal.direction).toBe('gain')
    expect(s.pace.perWeek).toBeGreaterThan(1)
    expect(s.deltaFromStart.raw).toBeGreaterThan(0)
    expect(s.isGood(s.deltaFromStart.raw)).toBe(true)
    expect(s.isGood(-1)).toBe(false)
    expect(s.progressPct).toBeGreaterThan(0)
    expect(s.eta.reason).toBe('ok')
  })

  it('profil jamais renseigné : pas d’objectif ni d’IMC', () => {
    const s = computeChallengeStats({ entries: steady(), settings: defaultSettings, now: NOW })
    expect(s.profileComplete).toBe(false)
    expect(s.goal).toBeNull()
    expect(s.bmi).toBeNull()
    expect(s.progressPct).toBeNull()
    expect(s.eta).toEqual({ date: null, reason: 'no-goal' })
    expect(s.isGood(-1)).toBeNull()
  })

  it('IMC calculé quand le profil est renseigné (lbs converti)', () => {
    const s = computeChallengeStats({ entries: entries([['2026-12-07', 81]]), settings: user, now: NOW })
    expect(s.bmi).toBeCloseTo(25, 1)
  })
})

describe('isProfileSet', () => {
  it('drapeau profileSetAt', () => expect(isProfileSet({ ...defaultSettings, profileSetAt: 5 })).toBe(true))
  it('valeurs par défaut jamais modifiées', () => {
    expect(isProfileSet(defaultSettings)).toBe(false)
    expect(isProfileSet({ ...defaultSettings, unit: 'lbs', targetWeight: 154.32 })).toBe(false)
  })
  it('utilisateur existant : valeur modifiée ou plan', () => {
    expect(isProfileSet({ ...defaultSettings, targetWeight: 72 })).toBe(true)
    expect(isProfileSet({ ...defaultSettings, height: 165 })).toBe(true)
    expect(isProfileSet({ ...defaultSettings, weeklyPace: 0.4 })).toBe(true)
  })
  it('un rythme de pesée personnalisé ne vaut pas profil renseigné', () => {
    expect(isProfileSet({ ...defaultSettings, weighInSchedule: lmv })).toBe(false)
  })
})

describe('goalDirection / isGoodChange', () => {
  it('perte, prise, maintien (tolérance 0,5 kg / 1 lbs)', () => {
    expect(goalDirection(80, 75)).toBe('loss')
    expect(goalDirection(60, 70)).toBe('gain')
    expect(goalDirection(70.3, 70)).toBe('maintain')
    expect(goalDirection(150.8, 150, 'lbs')).toBe('maintain')
    expect(goalDirection(null, 70)).toBeNull()
  })
  it('bon sens selon la direction, neutre si ~0 ou maintien', () => {
    expect(isGoodChange(-0.4, 'loss')).toBe(true)
    expect(isGoodChange(0.4, 'loss')).toBe(false)
    expect(isGoodChange(0.4, 'gain')).toBe(true)
    expect(isGoodChange(0.01, 'gain')).toBeNull()
    expect(isGoodChange(0.4, 'maintain')).toBeNull()
    expect(isGoodChange(null, 'loss')).toBeNull()
  })
})

describe('rythme de pesée : régularité et série (lun/mer/ven)', () => {
  // Lun 23, mer 25, ven 27, lun 30 nov., mer 2, ven 4, lun 7 déc. (aujourd'hui).
  const weighed = (dates) => dates.map((date, i) => ({ id: `d${i}`, date, weight: 80 }))

  it('jours prévus honorés ; aujourd’hui en attente ne casse pas la série', () => {
    const list = weighed(['2026-11-23', '2026-11-25', '2026-11-30', '2026-12-02', '2026-12-04'])
    const opts = { schedule: lmv, entries: list, now: NOW }
    expect(scheduleAdherence({ ...opts, from: '2026-11-23', to: '2026-12-07' })).toEqual({ expected: 6, done: 5 })
    expect(scheduleStreak({ ...opts, from: '2026-11-23' })).toBe(3)
  })

  it('la pesée du jour compte dès qu’elle est faite', () => {
    const list = weighed(['2026-12-02', '2026-12-04', '2026-12-07'])
    expect(scheduleStreak({ schedule: lmv, entries: list, from: '2026-12-01', now: NOW })).toBe(3)
    expect(scheduleAdherence({ schedule: lmv, entries: list, from: '2026-12-01', to: '2026-12-13', now: NOW })).toEqual({ expected: 3, done: 3 })
  })

  it('une pesée un jour non prévu ne compte pas mais ne casse rien', () => {
    const list = weighed(['2026-12-02', '2026-12-03', '2026-12-04'])
    expect(scheduleAdherence({ schedule: lmv, entries: list, from: '2026-12-01', to: '2026-12-06', now: NOW })).toEqual({ expected: 2, done: 2 })
    expect(scheduleStreak({ schedule: lmv, entries: list, from: '2026-12-01', now: NOW })).toBe(2)
  })

  it('jour prévu manqué : série remise à zéro', () => {
    const list = weighed(['2026-11-30', '2026-12-02'])
    expect(scheduleStreak({ schedule: lmv, entries: list, from: '2026-11-30', now: NOW })).toBe(0)
  })

  it('quotidien : jours consécutifs', () => {
    const list = weighed(['2026-12-04', '2026-12-05', '2026-12-06'])
    expect(scheduleStreak({ schedule: { mode: 'daily' }, entries: list, from: '2026-12-01', now: NOW })).toBe(3)
  })

  it('intervalle de 3 jours : échéances comptées depuis la dernière pesée', () => {
    const list = weighed(['2026-11-28', '2026-12-01', '2026-12-05'])
    const days = scheduledDays({ schedule: { mode: 'interval', every: 3 }, entries: list, from: '2026-11-28', to: '2026-12-07', now: NOW })
    // 28 (fait), 1er (fait), 4 (manqué), 5 (pesée en retard : compte), 8 hors période.
    expect(days.map((d) => [d.date, d.done])).toEqual([
      ['2026-11-28', true],
      ['2026-12-01', true],
      ['2026-12-04', false],
      ['2026-12-05', true],
    ])
  })

  it('stats : régularité et série bornées au défi', () => {
    const list = entries([['2026-11-20', 82], ['2026-11-23', 81.5], ['2026-11-25', 81], ['2026-11-27', 80.5]])
    const settings = { ...user, weighInSchedule: lmv, challengeStartDate: '2026-11-23' }
    const s = computeChallengeStats({ entries: list, settings, now: NOW })
    // 23, 25, 27 faits ; 30, 2, 4 manqués ; 7 en attente.
    expect(s.adherence).toEqual({ expected: 6, done: 3 })
    expect(s.streak).toBe(0)
    expect(s.adherenceIn('2026-11-23', '2026-11-29')).toEqual({ expected: 3, done: 3 })
  })
})
