import { describe, expect, it } from 'vitest'
import { formatTimeTick, isoToTs, niceTicks, timeTicks } from './chartScale'

describe('niceTicks', () => {
  it('pas rond couvrant la plage', () => {
    const { domain, ticks } = niceTicks(83.2, 89.4, 3)
    expect(domain[0]).toBeLessThanOrEqual(83.2)
    expect(domain[1]).toBeGreaterThanOrEqual(89.4)
    expect(ticks.length).toBeGreaterThanOrEqual(3)
    expect(ticks.length).toBeLessThanOrEqual(5)
    const step = ticks[1] - ticks[0]
    expect([1, 2, 2.5, 5, 10]).toContain(step)
  })
  it('série plate : plage minimale', () => {
    const { domain } = niceTicks(80, 80)
    expect(domain[1] - domain[0]).toBeGreaterThanOrEqual(1)
  })
  it('valeurs invalides', () => {
    expect(niceTicks(NaN, 3).ticks).toEqual([])
  })
})

describe('timeTicks', () => {
  it('bornes incluses, minuit local', () => {
    const start = isoToTs('2026-11-01')
    const end = isoToTs('2026-11-30')
    const ticks = timeTicks(start, end, 4)
    expect(ticks).toHaveLength(4)
    expect(ticks[0]).toBe(start)
    expect(ticks[3]).toBe(end)
    for (const ts of ticks) expect(new Date(ts).getHours()).toBe(0)
  })
  it('un seul point', () => {
    expect(timeTicks(5, 5)).toEqual([5])
  })
})

describe('formatTimeTick', () => {
  it('jour + mois sur une courte période, mois + année sinon', () => {
    const ts = isoToTs('2026-12-06')
    expect(formatTimeTick(ts, 30 * 86400000)).toBe('6 déc.')
    expect(formatTimeTick(ts, 365 * 86400000)).toBe('déc. 26')
  })
})
