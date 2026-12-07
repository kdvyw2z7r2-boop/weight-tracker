import { describe, expect, it } from 'vitest'
import { bmiCategory, bmiPercent, bmiThresholds, bmiZoneLayout, formatBmi } from './bmiGauge'

describe('bmiPercent', () => {
  it('échelle 15–40, bornée', () => {
    expect(bmiPercent(15)).toBe(0)
    expect(bmiPercent(40)).toBe(100)
    expect(bmiPercent(25)).toBe(40)
    expect(bmiPercent(12)).toBe(0)
    expect(bmiPercent(45)).toBe(100)
    expect(bmiPercent(null)).toBeNull()
  })
})

describe('bmiZoneLayout / bmiThresholds', () => {
  it('zones contiguës qui couvrent 100 %', () => {
    const zones = bmiZoneLayout()
    expect(zones.reduce((sum, zone) => sum + zone.widthPercent, 0)).toBeCloseTo(100, 6)
    for (let i = 1; i < zones.length; i += 1) {
      expect(zones[i].leftPercent).toBeCloseTo(zones[i - 1].leftPercent + zones[i - 1].widthPercent, 6)
    }
  })

  it('seuils alignés sur les frontières', () => {
    const zones = bmiZoneLayout()
    const thresholds = bmiThresholds()
    expect(thresholds.map((t) => t.label)).toEqual(['18,5', '25', '30'])
    thresholds.forEach((t, i) => expect(t.percent).toBeCloseTo(zones[i + 1].leftPercent, 6))
  })
})

describe('bmiCategory', () => {
  it('seuil = zone supérieure', () => {
    expect(bmiCategory(18.4).key).toBe('under')
    expect(bmiCategory(18.5).key).toBe('normal')
    expect(bmiCategory(25).key).toBe('over')
    expect(bmiCategory(30).key).toBe('obese')
    expect(bmiCategory(45).key).toBe('obese')
    expect(bmiCategory(null)).toBeNull()
  })
  it('format', () => expect(formatBmi(25.46)).toBe('25,5'))
})
