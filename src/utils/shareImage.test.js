import { describe, expect, it } from 'vitest'
import { buildReportContent, buildShareCaption, reportLayout, shareLayout } from './shareImage'

const inside = (r, w, h) => r.x >= 0 && r.y >= 0 && r.x + r.width <= w && r.y + r.height <= h
const overlap = (a, b) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

describe('shareLayout', () => {
  const { before, after, caption } = shareLayout({ width: 1080, height: 960 })

  it('reste dans les bornes', () => {
    for (const r of [before, after, caption]) expect(inside(r, 1080, 960)).toBe(true)
  })

  it('images au ratio 9:16 (±1 px)', () => {
    for (const r of [before, after]) expect(Math.abs(r.width / r.height - 9 / 16) * r.height).toBeLessThanOrEqual(1)
  })

  it('pas de chevauchement, avant à gauche, centré, légende en bas', () => {
    expect(overlap(before, after)).toBe(false)
    expect(overlap(before, caption)).toBe(false)
    expect(overlap(after, caption)).toBe(false)
    expect(before.x).toBeLessThan(after.x)
    expect(before.x + (after.x + after.width - before.x) / 2).toBeCloseTo(540, 0)
    expect(caption.y).toBeGreaterThanOrEqual(before.y + before.height)
  })
})

describe('buildShareCaption', () => {
  it('perte', () => expect(buildShareCaption({ delta: -5.2, days: 46 }, 'kg')).toBe('−5,2\u00a0kg en 46 jours'))
  it('gain', () => expect(buildShareCaption({ delta: 1.5, days: 10 }, 'kg')).toBe('+1,5\u00a0kg en 10 jours'))
  it('sans delta', () => expect(buildShareCaption({ delta: null, days: 1 }, 'kg')).toBe('1 jour'))
})

describe('reportLayout (1080×1350)', () => {
  for (const withPhotos of [false, true]) {
    it(`dans les bornes, sans chevauchement (${withPhotos ? 'avec' : 'sans'} photos)`, () => {
      const layout = reportLayout({ withPhotos, tileCount: 6 })
      const rects = [layout.header, layout.footer, ...layout.tiles, ...(layout.photos ? [layout.photos.before, layout.photos.after] : [])]
      for (const r of rects) expect(inside(r, 1080, 1350)).toBe(true)
      for (let i = 0; i < rects.length; i += 1) {
        for (let j = i + 1; j < rects.length; j += 1) expect(overlap(rects[i], rects[j])).toBe(false)
      }
      expect(layout.tiles.every((t) => t.height >= 100)).toBe(true)
    })
  }

  it('photos au ratio 9:16', () => {
    const { photos } = reportLayout({ withPhotos: true })
    expect(Math.abs(photos.before.width / photos.before.height - 9 / 16) * photos.before.height).toBeLessThanOrEqual(1)
  })
})

describe('buildReportContent', () => {
  const report = {
    trend: { start: 84, end: 82.2, delta: -1.8 },
    min: 81.6,
    max: 84,
    pacePerWeek: -0.45,
    adherence: { expected: 10, done: 9 },
    entriesCount: 9,
    bestStreak: 5,
    measurements: { zones: [], total: -2.5 },
    badges: [{ id: 'path-first' }],
  }
  it('titre, chiffre clé coloré selon l’objectif, tuiles', () => {
    const content = buildReportContent(report, {
      unit: 'kg',
      title: 'Rapport de novembre 2026',
      rangeLabel: '9 → 30 nov.',
      isGood: (d) => d < 0,
      formatCmDelta: (d) => `${d} cm`,
    })
    expect(content.title).toBe('Rapport de novembre 2026')
    expect(content.hero).toBe('−1,8 kg')
    expect(content.tone).toBe('good')
    expect(content.heroCaption).toBe('Tendance 84,0 → 82,2 kg')
    expect(content.tiles.map((t) => t.label)).toEqual(['Min – max', 'Rythme moyen', 'Régularité', 'Meilleure série', 'Mensurations', 'Badges'])
    expect(content.tiles[1].value).toBe('−0,45 kg/sem.')
    expect(content.tiles[2].value).toBe('9/10 pesées')
  })
  it('mois sans pesée', () => {
    const content = buildReportContent(
      { ...report, trend: null, min: null, max: null, pacePerWeek: null, adherence: { expected: 0, done: 0 }, entriesCount: 0, bestStreak: 0, measurements: { total: null }, badges: [] },
      { title: 'Rapport de décembre', rangeLabel: '' },
    )
    expect(content.hero).toBe('—')
    expect(content.tone).toBe('neutral')
    expect(content.tiles).toHaveLength(3)
  })
})
