import { describe, expect, it } from 'vitest'
import { computeWeightPlan, expectedWeightAt, formatSignedPace, nextMilestone, planStatus } from './weightPlan'

const loss = computeWeightPlan({ startWeight: 80, targetWeight: 72, weeklyPace: 0.5, startDate: '2026-12-04' })
const gain = computeWeightPlan({ startWeight: 150, targetWeight: 165, weeklyPace: 0.5, startDate: '2026-11-09' })

describe('computeWeightPlan', () => {
  it('perte : 16 semaines, paliers décroissants', () => {
    expect(loss.direction).toBe('loss')
    expect(loss.totalWeeks).toBe(16)
    expect(loss.endDate).toBe('2027-03-26')
    expect(loss.checkpoints.map((cp) => cp.weight)).toEqual([78, 76, 74])
    expect(loss.totalLoss).toBe(8)
  })

  it('prise de poids : paliers croissants, trajectoire montante', () => {
    expect(gain.direction).toBe('gain')
    expect(gain.totalWeeks).toBe(30)
    expect(gain.checkpoints.map((cp) => cp.weight)).toEqual([153.8, 157.5, 161.3])
    expect(gain.trajectory[0].weight).toBe(150)
    expect(gain.trajectory.at(-1).weight).toBe(165)
  })

  it('objectif = départ ou rythme nul : pas de plan', () => {
    expect(computeWeightPlan({ startWeight: 80, targetWeight: 80, weeklyPace: 0.5, startDate: '2026-12-04' })).toBeNull()
    expect(computeWeightPlan({ startWeight: 80, targetWeight: 70, weeklyPace: 0, startDate: '2026-12-04' })).toBeNull()
  })
})

describe('formatSignedPace', () => {
  it('signe explicite', () => {
    expect(formatSignedPace(-0.454, 'kg')).toBe('−0,45 kg/sem.')
    expect(formatSignedPace(0.3, 'lbs')).toBe('+0,30 lbs/sem.')
    expect(formatSignedPace(0.001, 'kg')).toBe('0,00 kg/sem.')
    expect(formatSignedPace(null)).toBe('—')
  })
})

describe('expectedWeightAt', () => {
  it('linéaire et borné', () => {
    expect(expectedWeightAt(loss, '2026-12-04')).toBe(80)
    expect(expectedWeightAt(loss, '2026-12-18')).toBeCloseTo(79, 5)
    expect(expectedWeightAt(loss, '2030-01-01')).toBe(72)
    expect(expectedWeightAt(loss, '2026-01-01')).toBe(80)
  })
})

describe('planStatus', () => {
  it('en avance / dans les temps / en retard (perte)', () => {
    const at = (trendValue) => planStatus({ plan: loss, trendValue, today: '2026-12-18' }).status
    expect(at(78.5)).toBe('ahead')
    expect(at(79.1)).toBe('on-track')
    expect(at(79.6)).toBe('behind')
  })

  it('prise de poids : être au-dessus du prévu = en avance', () => {
    const s = planStatus({ plan: gain, trendValue: 152, pace: { perWeek: 0.6 }, unit: 'lbs', today: '2026-11-23' })
    expect(s.status).toBe('ahead')
    expect(s.targetPerWeek).toBe(0.5)
    expect(s.measuredPerWeek).toBe(0.6)
  })

  it('sans tendance ou avant le départ : null', () => {
    expect(planStatus({ plan: loss, trendValue: null, today: '2026-12-18' })).toBeNull()
    expect(planStatus({ plan: loss, trendValue: 80, today: '2026-12-01' })).toBeNull()
  })
})

describe('nextMilestone', () => {
  it('prochain palier par date, « déjà atteint » si dépassé', () => {
    expect(nextMilestone(loss, 79.5, '2026-12-07')).toEqual({ checkpoint: loss.checkpoints[0], reached: false })
    expect(nextMilestone(loss, 77.9, '2026-12-07').reached).toBe(true)
    expect(nextMilestone(gain, 154, '2026-11-20').reached).toBe(true)
    expect(nextMilestone(loss, 75, '2027-12-01')).toBeNull()
  })
})
