import { describe, expect, it } from 'vitest'
import { stepWeightText, toWeightFieldText, weightBounds } from './weightField'

describe('champ poids', () => {
  it('texte pré-rempli à la française, 1 décimale (2 si besoin)', () => {
    expect(toWeightFieldText(80)).toBe('80,0')
    expect(toWeightFieldText(79.45)).toBe('79,45')
    expect(toWeightFieldText(null)).toBe('')
    expect(toWeightFieldText('')).toBe('')
  })
  it('±0,1 avec arrondi propre, virgule ou point acceptés', () => {
    expect(stepWeightText('80,0', 0.1)).toBe('80,1')
    expect(stepWeightText('80.2', -0.1)).toBe('80,1')
    expect(stepWeightText('79,45', 0.1)).toBe('79,6')
  })
  it('champ vide ou invalide : part du repli', () => {
    expect(stepWeightText('', 0.1, 72)).toBe('72,1')
    expect(stepWeightText('abc', -0.1)).toBe('abc')
  })
  it('bornes selon l’unité', () => {
    expect(weightBounds('kg')).toEqual({ min: 30, max: 300 })
    expect(weightBounds('lbs')).toEqual({ min: 66, max: 660 })
  })
})
