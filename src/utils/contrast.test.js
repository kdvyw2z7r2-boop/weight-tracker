import { describe, expect, it } from 'vitest'
import { composite, contrastRatio, parseColor, relativeLuminance } from './contrast'
import { readFileSync } from 'node:fs'

// Source unique : les valeurs sont lues dans index.css (@theme static).
const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
const token = (name) => css.match(new RegExp(`--color-${name}:\\s*([^;]+);`))?.[1].trim()
const TEXT_TOKENS = Object.fromEntries(
  ['text-primary', 'text-secondary', 'text-tertiary'].map((n) => [n, token(n)]),
)

describe('contrast helpers', () => {
  it('relativeLuminance: noir 0, blanc 1', () => {
    expect(relativeLuminance([0, 0, 0])).toBe(0)
    expect(relativeLuminance([255, 255, 255])).toBeCloseTo(1, 5)
  })

  it('contrastRatio: noir/blanc = 21', () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5)
    expect(contrastRatio([255, 255, 255], [0, 0, 0])).toBeCloseTo(21, 5)
  })

  it('composite: alpha 0.5 blanc sur noir', () => {
    expect(composite([255, 255, 255, 0.5], [0, 0, 0])).toEqual([127.5, 127.5, 127.5])
  })

  it('parseColor: hex et rgba', () => {
    expect(parseColor('#05070f')).toEqual([5, 7, 15, 1])
    expect(parseColor('rgba(235,240,255,.62)')).toEqual([235, 240, 255, 0.62])
  })
})

// Surfaces réelles : fond noir, cartes (#1c1c1e), surfaces élevées (#2c2c2e : champs, cartes imbriquées, pastilles).
const SURFACES = Object.fromEntries(
  ['bg-primary', 'bg-card', 'bg-elevated'].map((n) => [n, token(n)]),
)

describe('tokens texte sur les surfaces (≥ 4.5:1)', () => {
  it('les tokens et surfaces sont bien lus dans index.css', () => {
    expect(Object.values(TEXT_TOKENS).every(Boolean)).toBe(true)
    expect(Object.values(SURFACES).every(Boolean)).toBe(true)
  })

  it('fond noir pur et cartes gris iOS', () => {
    expect(token('bg-primary')).toBe('#000000')
    expect(token('bg-card')).toBe('#1c1c1e')
  })

  for (const [surfaceName, surfaceValue] of Object.entries(SURFACES)) {
    const surface = parseColor(surfaceValue)
    for (const [name, value] of Object.entries(TEXT_TOKENS)) {
      it(`${name} sur ${surfaceName}`, () => {
        const fg = composite(parseColor(value), surface)
        expect(contrastRatio(fg, surface)).toBeGreaterThanOrEqual(4.5)
      })
    }
  }
})

describe('tokens texte colorés sur les surfaces (≥ 4.5:1)', () => {
  for (const name of ['danger-text', 'accent-text', 'good-text', 'streak', 'goal', 'plan']) {
    for (const [surfaceName, surfaceValue] of Object.entries(SURFACES)) {
      it(`${name} sur ${surfaceName}`, () => {
        expect(token(name)).toBeTruthy()
        expect(contrastRatio(parseColor(token(name)), parseColor(surfaceValue))).toBeGreaterThanOrEqual(4.5)
      })
    }
  }
})

describe('texte sur les boutons accent (≥ 4.5:1)', () => {
  it('noir sur accent', () => {
    expect(contrastRatio([0, 0, 0], parseColor(token('accent')))).toBeGreaterThanOrEqual(4.5)
  })
})

// Cartes de la collection : étiquettes teintées (stade, numéro) sur le voile noir du bas de carte
// et sur les puces noires à 80 %, même posées sur une image blanche (pire cas).
describe('collection : textes teintés des cartes (≥ 4.5:1)', () => {
  const chip = composite([0, 0, 0, 0.8], [255, 255, 255])
  for (const name of ['hero-bat', 'hero-spider', 'hero-gold', 'text-secondary']) {
    it(`${name} sur la puce et le voile`, () => {
      expect(token(name)).toBeTruthy()
      expect(contrastRatio(parseColor(token(name)), chip)).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(parseColor(token(name)), parseColor(token('hero-locked')))).toBeGreaterThanOrEqual(4.5)
    })
  }
})
