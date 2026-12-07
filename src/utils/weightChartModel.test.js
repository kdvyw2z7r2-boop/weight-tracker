import { describe, expect, it } from 'vitest'
import { buildWeightChartModel, planValueAt } from './weightChartModel'
import { isoToTs } from './chartScale'

const NOW = new Date(2026, 11, 7, 10)
const series = [
  { date: '2026-11-09', weight: 83, trend: 83 },
  { date: '2026-11-20', weight: 82, trend: 82.5 },
  { date: '2026-12-02', weight: 81, trend: 81.6 },
  { date: '2026-12-07', weight: 80.6, trend: 81.2 },
]
const plan = {
  trajectory: [
    { date: '2026-11-09', weight: 83 },
    { date: '2026-11-23', weight: 82 },
    { date: '2026-12-07', weight: 81 },
    { date: '2026-12-21', weight: 80 },
  ],
}

describe('planValueAt', () => {
  it('interpole linéairement, null hors du plan', () => {
    expect(planValueAt(plan.trajectory, isoToTs('2026-11-16'))).toBeCloseTo(82.5, 5)
    expect(planValueAt(plan.trajectory, isoToTs('2026-11-01'))).toBeNull()
    expect(planValueAt(plan.trajectory, isoToTs('2027-01-01'))).toBeNull()
  })
})

describe('buildWeightChartModel', () => {
  it('défi : borné à la première et à la dernière pesée (le plan n’étire pas l’axe)', () => {
    const m = buildWeightChartModel({ series, period: 'challenge', plan, now: NOW })
    expect(m.x.domain).toEqual([isoToTs('2026-11-09'), isoToTs('2026-12-07')])
    expect(Math.max(...m.points.map((p) => p.ts))).toBe(isoToTs('2026-12-07'))
    // Plan aux bornes visibles + points intermédiaires.
    const planPts = m.points.filter((p) => p.plan != null)
    expect(planPts[0]).toMatchObject({ date: '2026-11-09', plan: 83 })
    expect(planPts.at(-1)).toMatchObject({ date: '2026-12-07', plan: 81 })
    expect(m.last).toMatchObject({ date: '2026-12-07', weight: 80.6, trend: 81.2 })
  })

  it('7 J : seulement les pesées des 7 derniers jours, plan interpolé à la borne', () => {
    const m = buildWeightChartModel({ series, period: '7d', plan, now: NOW })
    const weighed = m.points.filter((p) => p.weight != null).map((p) => p.date)
    expect(weighed).toEqual(['2026-12-02', '2026-12-07'])
    expect(m.x.domain[0]).toBe(isoToTs('2026-12-02'))
    const firstPlan = m.points.find((p) => p.plan != null)
    expect(firstPlan.date).toBe('2026-12-02')
    expect(firstPlan.plan).toBeCloseTo(81 + (5 / 14) * 1, 2)
  })

  it('aucune pesée dans la période → null', () => {
    expect(buildWeightChartModel({ series: series.slice(0, 1), period: '7d', now: NOW })).toBeNull()
    expect(buildWeightChartModel({ series: [], period: 'challenge', now: NOW })).toBeNull()
  })

  it('objectif affiché seulement s’il est proche des valeurs', () => {
    expect(buildWeightChartModel({ series, period: 'challenge', targetWeight: 80, now: NOW }).goalVisible).toBe(true)
    expect(buildWeightChartModel({ series, period: 'challenge', targetWeight: 60, now: NOW }).goalVisible).toBe(false)
  })

  it('axe Y couvre pesées et tendance', () => {
    const m = buildWeightChartModel({ series, period: 'challenge', now: NOW })
    expect(m.y.domain[0]).toBeLessThanOrEqual(80.6)
    expect(m.y.domain[1]).toBeGreaterThanOrEqual(83)
  })
})
