import { describe, expect, it } from 'vitest'
import { CARD_ASPECT, PHOTO_ASPECT, cropOutputSize, photoStoragePath } from './photo'

describe('cropOutputSize', () => {
  it('photos : 9:16 par défaut (720 × 1280), inchangé', () => {
    expect(cropOutputSize()).toEqual({ width: 720, height: 1280 })
    expect(cropOutputSize(PHOTO_ASPECT)).toEqual({ width: 720, height: 1280 })
  })
  it('cartes : 3:4', () => {
    expect(cropOutputSize(CARD_ASPECT, 600)).toEqual({ width: 600, height: 800 })
  })
  it('chemin des photos inchangé', () => {
    expect(photoStoragePath('u', '2026-12-07')).toBe('u/2026-12-07.webp')
  })
})
