import { describe, expect, it } from 'vitest'
import { etaLabel, lastWeighInLabel, signedPerWeek, trendLabel } from './dashboardCopy'

const NOW = new Date(2026, 11, 7, 10) // lundi 7 déc. 2026

describe('lastWeighInLabel', () => {
  it('« Aujourd’hui » si la pesée est du jour', () => {
    expect(lastWeighInLabel({ date: '2026-12-07', isToday: true })).toBe('Aujourd’hui')
  })
  it('« Dernière pesée · ven. 4 déc. » sinon', () => {
    expect(lastWeighInLabel({ date: '2026-12-04', isToday: false }, NOW)).toBe('Dernière pesée · ven. 4 déc.')
  })
  it('« Hier » la veille', () => {
    expect(lastWeighInLabel({ date: '2026-12-06', isToday: false }, NOW)).toBe('Dernière pesée · hier')
  })
  it('année affichée pour une pesée d’une autre année', () => {
    expect(lastWeighInLabel({ date: '2025-12-30', isToday: false }, NOW)).toBe('Dernière pesée · mar. 30 déc. 2025')
  })
})

describe('signedPerWeek / trendLabel', () => {
  it('signe typographique, une décimale', () => {
    expect(signedPerWeek(-0.34, 'kg')).toBe('−0,3\u00A0kg/sem.')
    expect(signedPerWeek(0.26, 'lbs')).toBe('+0,3\u00A0lbs/sem.')
  })
  it('stable sous 0,05', () => {
    expect(signedPerWeek(0.04, 'kg')).toBe('stable')
  })
  it('« Tendance 79,4 kg · −0,3 kg/sem. », sans rythme si inconnu', () => {
    expect(trendLabel(79.42, { perWeek: -0.31 }, 'kg')).toBe('Tendance 79,4\u00A0kg · −0,3\u00A0kg/sem.')
    expect(trendLabel(79.42, null, 'kg')).toBe('Tendance 79,4\u00A0kg')
  })
})

describe('etaLabel', () => {
  it('date estimée', () => {
    expect(etaLabel({ date: '2027-03-12', reason: 'ok' }, NOW)).toBe('Objectif estimé le 12 mars 2027')
    expect(etaLabel({ date: '2026-12-24', reason: 'ok' }, NOW)).toBe('Objectif estimé le 24 décembre')
  })
  it('pas assez de données', () => {
    expect(etaLabel({ date: null, reason: 'not-enough-data' })).toBe('Encore quelques pesées pour estimer')
  })
  it('atteint, mauvais sens, trop loin', () => {
    expect(etaLabel({ date: null, reason: 'reached' })).toBe('Objectif atteint, bravo !')
    expect(etaLabel({ date: null, reason: 'wrong-direction' })).toMatch(/tendance/i)
    expect(etaLabel({ date: null, reason: 'too-far' })).toMatch(/plus de 3 ans/)
  })
})

