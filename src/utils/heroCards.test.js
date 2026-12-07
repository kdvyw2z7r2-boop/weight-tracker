import { describe, expect, it } from 'vitest'
import {
  CARD_THRESHOLDS,
  HERO_LINES,
  cardImagePath,
  computeHeroCards,
  formatCardNumber,
  BONUS_CARD_ID,
  computeBonusProgress,
  heroCardIds,
  heroCollectionHint,
  newlyUnlockedCards,
  normalizeHeroCardName,
} from './heroCards'
import { computeChallengeStats } from './challengeStats'
import { defaultSettings } from './syncMerge'

const NOW = new Date(2026, 11, 7, 10)
const entries = (list) =>
  list
    .map(([date, weight], i) => ({ id: `e${i}`, date, weight, note: '', createdAt: i }))
    .sort((a, b) => (a.date < b.date ? 1 : -1))

const goalSettings = (extra = {}) => ({
  ...defaultSettings,
  targetWeight: 80,
  height: 180,
  profileSetAt: 1,
  challengeStartDate: '2026-11-01',
  challengeStartWeight: 90,
  ...extra,
})

const statsFor = (list, settings) => computeChallengeStats({ entries: entries(list), settings, now: NOW })
const byId = (cards) => Object.fromEntries(cards.map((card) => [card.id, card]))

describe('catalogue', () => {
  it('deux lignes de 6 cartes, ids stables, seuils 0→100 %', () => {
    expect(HERO_LINES.map((line) => [line.id, line.label])).toEqual([
      ['bat', 'Batman'],
      ['spider', 'Spider-Man'],
    ])
    expect(CARD_THRESHOLDS).toEqual([0, 20, 40, 60, 80, 100])
    expect(heroCardIds()).toHaveLength(13)
    expect(heroCardIds()).toContain('bat-bonus')
    expect(heroCardIds()[0]).toBe('bat-1')
    expect(heroCardIds().at(-1)).toBe('spider-6')
    expect(heroCardIds()[6]).toBe('bat-bonus')
  })

  it('noms par défaut', () => {
    const cards = computeHeroCards(null, {})
    expect(cards.filter((c) => c.line === 'bat').map((c) => c.name)).toEqual([
      'Bruce Wayne',
      'Le Justicier',
      'Le Chevalier noir',
      'Le Protecteur de Gotham',
      'Le Dark Knight',
      'Dark Knight Shiny',
      'Le Survivant',
    ])
    expect(cards.filter((c) => c.line === 'spider').map((c) => c.name)).toEqual([
      'Peter Parker',
      'L’Apprenti tisseur',
      'Spider-Man',
      'L’Araignée de New York',
      'Spider-Man Ultime',
      'Spider-Man Shiny',
    ])
    expect(cards.find((c) => c.id === 'bat-6').shiny).toBe(true)
    expect(cards.find((c) => c.id === 'bat-5').shiny).toBe(false)
  })

  it('numéro « #03 » et chemin de stockage', () => {
    expect(formatCardNumber(3)).toBe('#03')
    expect(cardImagePath('u1', 'bat-3')).toBe('u1/cards/bat-3.webp')
  })
})

describe('computeHeroCards — déblocage', () => {
  it('sans pesée dans le défi : rien de débloqué', () => {
    const cards = computeHeroCards(statsFor([], goalSettings()), goalSettings())
    expect(cards.every((c) => !c.unlocked && c.unlockedAt === null)).toBe(true)
  })

  it('première pesée du défi : stade 1 des deux lignes débloqué à sa date', () => {
    const settings = goalSettings()
    const cards = byId(computeHeroCards(statsFor([['2026-11-01', 90]], settings), settings))
    expect(cards['bat-1']).toMatchObject({ unlocked: true, unlockedAt: '2026-11-01', threshold: 0, stage: 1 })
    expect(cards['spider-1']).toMatchObject({ unlocked: true, unlockedAt: '2026-11-01' })
    expect(cards['bat-2'].unlocked).toBe(false)
  })

  it('pesées avant le défi ignorées pour le stade 1', () => {
    const settings = goalSettings()
    const cards = byId(computeHeroCards(statsFor([['2026-10-01', 95], ['2026-11-03', 90]], settings), settings))
    expect(cards['bat-1'].unlockedAt).toBe('2026-11-03')
  })

  it('perte ~45 % : stades 1-3 débloqués en parallèle, dates = premier passage de la tendance', () => {
    const settings = goalSettings()
    // Paliers successifs : la tendance (EMA) franchit 20 % puis 40 %.
    const list = [
      ['2026-11-01', 90],
      ['2026-11-08', 87],
      ['2026-11-15', 86],
      ['2026-11-22', 85],
      ['2026-11-29', 85],
      ['2026-12-06', 85],
    ]
    const stats = statsFor(list, settings)
    expect(stats.progressPct).toBeGreaterThanOrEqual(40)
    expect(stats.progressPct).toBeLessThan(60)
    const cards = byId(computeHeroCards(stats, settings))
    for (const line of ['bat', 'spider']) {
      expect(cards[`${line}-1`].unlocked).toBe(true)
      expect(cards[`${line}-2`].unlocked).toBe(true)
      expect(cards[`${line}-3`].unlocked).toBe(true)
      expect(cards[`${line}-4`].unlocked).toBe(false)
    }
    // Premier point où round(pct(tendance)) ≥ 20 / 40.
    const pctAt = (p) => Math.round(((p.trend - 90) / (80 - 90)) * 100)
    const first = (t) => stats.trend.series.find((p) => pctAt(p) >= t).date
    expect(cards['bat-2'].unlockedAt).toBe(first(20))
    expect(cards['bat-3'].unlockedAt).toBe(first(40))
    expect(cards['spider-3'].unlockedAt).toBe(cards['bat-3'].unlockedAt)
  })

  it('progression vers la prochaine carte (0–1)', () => {
    const settings = goalSettings()
    const stats = { ...statsFor([['2026-11-01', 90]], settings), progressPct: 50 }
    const cards = byId(computeHeroCards(stats, settings))
    // 50 % entre 40 et 60 % : à mi-chemin de la carte 4.
    expect(cards['bat-4'].progressToNext).toBeCloseTo(0.5)
    expect(cards['bat-5'].progressToNext).toBe(0)
    // Carte débloquée : progression vers la suivante non débloquée.
    expect(cards['bat-3'].progressToNext).toBeCloseTo(0.5)
    expect(cards['bat-3'].nextThreshold).toBe(60)
  })

  it('objectif atteint (pesée brute) : stade 6 shiny débloqué, même si la tendance n’y est pas', () => {
    const settings = goalSettings()
    const list = [
      ['2026-11-01', 90],
      ['2026-11-10', 85],
      ['2026-11-20', 82],
      ['2026-12-01', 79.8],
    ]
    const stats = statsFor(list, settings)
    expect(stats.goal.reached).toBe(true)
    const cards = byId(computeHeroCards(stats, settings))
    expect(cards['bat-6']).toMatchObject({ unlocked: true, unlockedAt: '2026-12-01', progressToNext: 1 })
    expect(cards['spider-6'].unlocked).toBe(true)
  })

  it('objectif de prise de poids : même logique dans le bon sens', () => {
    const settings = goalSettings({ targetWeight: 70, challengeStartWeight: 60 })
    const list = [
      ['2026-11-01', 60],
      ['2026-11-10', 63],
      ['2026-11-20', 64],
      ['2026-12-01', 64],
    ]
    const stats = statsFor(list, settings)
    expect(stats.goal.direction).toBe('gain')
    const cards = byId(computeHeroCards(stats, settings))
    expect(cards['bat-2'].unlocked).toBe(true)
    expect(cards['bat-3'].unlocked).toBe(stats.progressPct >= 40)
  })

  it('une carte débloquée le reste si la tendance recule ensuite', () => {
    const settings = goalSettings()
    const list = [
      ['2026-11-01', 90],
      ['2026-11-10', 86],
      ['2026-11-20', 86],
      ['2026-11-25', 90],
      ['2026-12-05', 90],
    ]
    const stats = statsFor(list, settings)
    expect(stats.progressPct).toBeLessThan(20)
    const cards = byId(computeHeroCards(stats, settings))
    expect(cards['bat-2'].unlocked).toBe(true)
    expect(cards['bat-2'].unlockedAt).not.toBeNull()
  })

  it('sans objectif renseigné : seul le stade 1 + indice', () => {
    const settings = { ...defaultSettings, challengeStartDate: '2026-11-01' }
    const stats = statsFor([['2026-11-01', 90], ['2026-12-01', 70]], settings)
    const cards = computeHeroCards(stats, settings)
    expect(cards.filter((c) => c.unlocked).map((c) => c.id)).toEqual(['bat-1', 'spider-1'])
    expect(heroCollectionHint(stats)).toBe('Renseigne ton objectif pour faire évoluer tes cartes')
  })

  it('objectif de maintien : seul le stade 1, indice dédié', () => {
    const settings = goalSettings({ targetWeight: 90 })
    const stats = statsFor([['2026-11-01', 90]], settings)
    expect(computeHeroCards(stats, settings).filter((c) => c.unlocked)).toHaveLength(2)
    expect(heroCollectionHint(stats)).toMatch(/perte ou de prise/)
    expect(heroCollectionHint(statsFor([['2026-11-01', 90]], goalSettings()))).toBeNull()
  })
})

describe('noms personnalisés', () => {
  it('le nom saisi remplace le défaut ; vide = défaut', () => {
    const settings = goalSettings({ heroCards: { 'bat-2': { name: '  Mon héros ', updatedAt: 1 }, 'bat-3': { name: '   ', updatedAt: 1 } } })
    const cards = byId(computeHeroCards(null, settings))
    expect(cards['bat-2'].name).toBe('Mon héros')
    expect(cards['bat-2'].defaultName).toBe('Le Justicier')
    expect(cards['bat-3'].name).toBe('Le Chevalier noir')
  })

  it('normalizeHeroCardName : espaces réduits, 32 caractères max', () => {
    expect(normalizeHeroCardName('  a   b ')).toBe('a b')
    expect(normalizeHeroCardName('x'.repeat(50))).toHaveLength(32)
    expect(normalizeHeroCardName(null)).toBe('')
  })

  it('imagePath exposé quand présent', () => {
    const settings = goalSettings({ heroCards: { 'spider-1': { imagePath: 'u/cards/spider-1.webp', updatedAt: 2 } } })
    expect(byId(computeHeroCards(null, settings))['spider-1'].imagePath).toBe('u/cards/spider-1.webp')
    expect(byId(computeHeroCards(null, settings))['spider-2'].imagePath).toBeNull()
  })
})

describe('newlyUnlockedCards', () => {
  const cards = [
    { id: 'bat-1', unlocked: true },
    { id: 'bat-2', unlocked: true },
    { id: 'bat-3', unlocked: false },
  ]
  it('liste « vus » absente (null) : rien à révéler', () => {
    expect(newlyUnlockedCards(cards, null)).toEqual([])
  })
  it('cartes débloquées non vues', () => {
    expect(newlyUnlockedCards(cards, ['bat-1']).map((c) => c.id)).toEqual(['bat-2'])
  })
})

const daily = (n, weightAt) =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(2026, 10, 1 + i))
    return [d.toISOString().slice(0, 10), weightAt(i)]
  })
const bonusSettings = (extra = {}) => goalSettings({ challengeStartWeight: 90, ...extra })

describe('carte BONUS « Un mois sans reprise »', () => {
  it('7e carte de la ligne Batman, id bat-bonus, nom par défaut, sans seuil', () => {
    const cards = computeHeroCards(statsFor([['2026-11-01', 90]], bonusSettings()), {})
    const bonus = cards.find((c) => c.id === BONUS_CARD_ID)
    expect(cards).toHaveLength(13)
    expect(cards.filter((c) => c.line === 'bat').at(-1).id).toBe('bat-bonus')
    expect(bonus).toMatchObject({ name: 'Le Survivant', bonus: true, unlocked: false, threshold: null })
    expect(cardImagePath('u1', 'bat-bonus')).toBe('u1/cards/bat-bonus.webp')
  })

  it('débloquée à D1 : ≥ 30 jours, ≥ 8 pesées, tendance qui descend', () => {
    const list = daily(40, (i) => 90 - i * 0.1)
    const bonus = byId(computeHeroCards(statsFor(list, bonusSettings()), {}))['bat-bonus']
    expect(bonus.unlocked).toBe(true)
    expect(bonus.unlockedAt).toBe('2026-12-01')
  })

  it('rename via settings.heroCards', () => {
    const list = daily(40, (i) => 90 - i * 0.1)
    const settings = bonusSettings({ heroCards: { 'bat-bonus': { name: 'Rescapé', updatedAt: 1 } } })
    expect(byId(computeHeroCards(statsFor(list, settings), settings))['bat-bonus'].name).toBe('Rescapé')
  })

  it('reprise de plus de 0,5 kg sur toute la période : reste verrouillée', () => {
    const list = daily(40, (i) => 80 + i * 0.3)
    const stats = statsFor(list, bonusSettings({ challengeStartWeight: 80, targetWeight: 70 }))
    expect(byId(computeHeroCards(stats, {}))['bat-bonus'].unlocked).toBe(false)
  })

  it('moins de 8 pesées sur 30 jours : verrouillée', () => {
    const list = [0, 5, 10, 15, 20, 25, 31].map((i) => daily(40, (k) => 90 - k * 0.1)[i])
    expect(computeBonusProgress(statsFor(list, bonusSettings())).unlocked).toBe(false)
    const eight = [0, 4, 8, 12, 16, 20, 25, 31].map((i) => daily(40, (k) => 90 - k * 0.1)[i])
    expect(computeBonusProgress(statsFor(eight, bonusSettings()))).toMatchObject({ unlocked: true, unlockedAt: '2026-12-02' })
  })

  it('une fenêtre plus tardive suffit après une reprise initiale', () => {
    // Remonte 30 jours puis stable/baisse 35 jours.
    const list = daily(70, (i) => (i < 25 ? 80 + i * 0.4 : 90 - (i - 25) * 0.1))
    const p = computeBonusProgress(statsFor(list, bonusSettings({ challengeStartWeight: 80, targetWeight: 70 })))
    expect(p.unlocked).toBe(true)
    expect(p.unlockedAt > '2026-11-30').toBe(true)
  })

  it('objectif de prise : la tendance ne doit pas baisser de plus de 0,5', () => {
    const settings = bonusSettings({ challengeStartWeight: 70, targetWeight: 80 })
    expect(computeBonusProgress(statsFor(daily(40, (i) => 70 + i * 0.1), settings)).unlocked).toBe(true)
    expect(computeBonusProgress(statsFor(daily(40, (i) => 70 - i * 0.3), settings)).unlocked).toBe(false)
  })

  it('maintien : ±0,5 autour de la tendance de départ', () => {
    const settings = bonusSettings({ challengeStartWeight: 80, targetWeight: 80 })
    expect(computeBonusProgress(statsFor(daily(40, (i) => 80 + (i % 2) * 0.2), settings)).unlocked).toBe(true)
    expect(computeBonusProgress(statsFor(daily(40, (i) => 80 - i * 0.2), settings)).unlocked).toBe(false)
  })

  it('progression : jours sans reprise (plafonnés à 30) et reste', () => {
    const p = computeBonusProgress(statsFor(daily(10, (i) => 90 - i * 0.1), bonusSettings()))
    expect(p).toMatchObject({ unlocked: false, days: 9, remainingDays: 21 })
    const done = computeBonusProgress(statsFor(daily(60, (i) => 90 - i * 0.1), bonusSettings()))
    expect(done.days).toBe(30)
    expect(done.remainingDays).toBe(0)
  })

  it('progression : repart à zéro après une reprise', () => {
    const list = daily(20, (i) => (i < 10 ? 90 - i * 0.1 : 89 + (i - 9) * 0.6))
    const p = computeBonusProgress(statsFor(list, bonusSettings()))
    expect(p.days).toBeLessThan(5)
  })

  it('sans pesée : 0 jour', () => {
    expect(computeBonusProgress(null)).toMatchObject({ unlocked: false, days: 0, remainingDays: 30 })
  })

  it('sans objectif : traité comme une perte', () => {
    const settings = { ...defaultSettings, challengeStartDate: '2026-11-01', challengeStartWeight: 90 }
    expect(computeBonusProgress(statsFor(daily(40, (i) => 90 - i * 0.1), settings)).unlocked).toBe(true)
  })
})
