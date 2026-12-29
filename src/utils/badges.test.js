import { describe, expect, it } from 'vitest'
import {
  BADGE_SECTIONS,
  BADGES,
  BADGES_SEEN_PREFIX,
  badgeProgressRatio,
  badgesHint,
  canInitSeenBadges,
  computeBadges,
  formatBadgeProgress,
  formatBadgeRemaining,
  groupBadges,
  newlyEarned,
  nextBadges,
} from './badges'

// Pesées au format useSync (date DESC).
const entries = (list) =>
  list.map(([date, weight], i) => ({ id: `e${i}`, date, weight, note: '', createdAt: i })).sort((a, b) => (a.date < b.date ? 1 : -1))
const byId = (badges) => Object.fromEntries(badges.map((badge) => [badge.id, badge]))
const iso = (start, offset) => {
  const [y, m, d] = start.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d + offset))
  return date.toISOString().slice(0, 10)
}
const daily = (start, count, weightAt) => Array.from({ length: count }, (_, i) => [iso(start, i), weightAt(i)])

// Utilisateur réel : 80 → 73 kg, 0,5 kg/sem., pesées mar. + ven.
const REAL_SETTINGS = {
  unit: 'kg',
  targetWeight: 73,
  height: 176,
  weeklyPace: 0.5,
  challengeStartDate: '2026-12-04',
  challengeStartWeight: 80,
  weighInSchedule: { mode: 'weekdays', days: [2, 5], time: '10:00' },
}
const REAL_ENTRIES = entries([
  ['2026-12-04', 80], ['2026-12-08', 78.9], ['2026-12-10', 78.6], ['2026-12-12', 79], ['2026-12-15', 80.4],
  ['2026-12-18', 79.6], ['2026-12-22', 79.6], ['2026-12-27', 78.8], ['2026-12-29', 78.9],
])

describe('BADGES', () => {
  it('catalogue de 16 badges relatifs à l’objectif, par section', () => {
    expect(BADGES.map((b) => b.id)).toEqual([
      'path-first', 'path-25', 'path-50', 'path-75', 'path-100', 'path-hold',
      'plan-ontrack', 'plan-ahead',
      'reg-week', 'reg-4weeks', 'reg-month',
      'low-new', 'rebound',
      'photo-first', 'photo-weekly', 'cm-waist',
    ])
    expect(BADGE_SECTIONS.map((s) => s.label)).toEqual(['Chemin', 'Plan', 'Régularité', 'Constance', 'Photos & mensurations'])
  })

  it('liste « vus » versionnée : nouveau catalogue = nouvelle clé (anciens ids ignorés)', () => {
    expect(BADGES_SEEN_PREFIX).toBe('wt_badges_seen_v2:')
    const badges = computeBadges({ entries: REAL_ENTRIES, settings: REAL_SETTINGS, today: '2026-12-29' })
    // Une ancienne liste (ids loss-*, goal-*…) ne masque rien et ne casse rien.
    expect(newlyEarned(badges, ['loss-1', 'goal-25', 'streak-7']).map((b) => b.id)).toEqual(['reg-week', 'low-new', 'rebound'])
  })
})

describe('computeBadges — utilisateur réel (80 → 73 kg, mar./ven.)', () => {
  const b = byId(computeBadges({ entries: REAL_ENTRIES, settings: REAL_SETTINGS, today: '2026-12-29' }))

  it('Chemin : sur la tendance (≈ 79,1 kg), pas encore le premier kilo', () => {
    expect(b['path-first']).toMatchObject({ title: 'Premier kilo', earned: false, earnedAt: null, category: 'path' })
    expect(b['path-first'].progress).toEqual({ current: 0.9, target: 1, unit: 'kg' })
    expect(b['path-first'].description).toContain('Ta tendance passe sous 79,0 kg')
    expect(b['path-25'].progress).toEqual({ current: 0.9, target: 1.8, unit: 'kg' })
    expect(b['path-25'].description).toContain('Ta tendance passe sous 78,2 kg')
    expect(b['path-50'].description).toContain('76,5 kg')
    expect(b['path-75'].progress.target).toBe(5.3)
    expect(b['path-100'].description).toContain('73,0 kg')
    expect(b['path-100'].progress).toEqual({ current: 0.9, target: 7, unit: 'kg' })
    expect(b['path-hold'].progress).toEqual({ current: 0, target: 14, unit: 'jours' })
  })

  it('Plan : décroché depuis la remontée du 15/12', () => {
    expect(b['plan-ontrack'].earned).toBe(false)
    expect(b['plan-ontrack'].progress).toEqual({ current: 0, target: 14, unit: 'jours' })
    expect(b['plan-ontrack'].description).toContain('78,4 kg')
    expect(b['plan-ahead'].earned).toBe(false)
    expect(b['plan-ahead'].progress).toEqual({ current: 0, target: 7, unit: 'jours' })
    expect(b['plan-ahead'].description).toContain('77,7 kg')
  })

  it('Régularité : semaine du 14/12 parfaite (mar. 15 + ven. 18), Noël manqué', () => {
    expect(b['reg-week']).toMatchObject({ earned: true, earnedAt: '2026-12-18' })
    expect(b['reg-4weeks'].earned).toBe(false)
    expect(b['reg-4weeks'].progress).toEqual({ current: 0, target: 4, unit: 'semaines' })
    // Décembre commence avant le défi : premier mois complet = janvier (4 mar. + 5 ven.).
    expect(b['reg-month'].earned).toBe(false)
    expect(b['reg-month'].progress).toEqual({ current: 0, target: 9, unit: 'pesées' })
    expect(b['reg-month'].description).toContain('janvier')
  })

  it('Constance : nouveau plancher et rebond maîtrisé le 27/12', () => {
    expect(b['low-new']).toMatchObject({ earned: true, earnedAt: '2026-12-27' })
    expect(b.rebound).toMatchObject({ earned: true, earnedAt: '2026-12-27' })
  })

  it('Photos & mensurations : rien encore ; tout est pertinent', () => {
    expect(b['photo-first'].earned).toBe(false)
    expect(b['cm-waist'].earned).toBe(false)
    expect(Object.values(b).every((badge) => badge.relevant)).toBe(true)
  })
})

describe('computeBadges — Chemin', () => {
  it('seuils sur la tendance, pas sur une pesée chanceuse', () => {
    const list = entries([['2026-10-01', 80], ['2026-10-05', 78.8], ['2026-10-06', 79.9]])
    const b = byId(computeBadges({ entries: list, settings: { ...REAL_SETTINGS, challengeStartDate: '2026-10-01' }, today: '2026-10-06' }))
    expect(b['path-first'].earned).toBe(false)
  })

  it('earnedAt = première date de franchissement par la tendance ; path-100 puis objectif tenu 14 jours', () => {
    const list = entries(daily('2026-10-01', 60, (i) => (i < 30 ? 80 - i * 0.3 : 70)))
    const settings = { ...REAL_SETTINGS, challengeStartDate: '2026-10-01', targetWeight: 73, weeklyPace: null }
    const b = byId(computeBadges({ entries: list, settings, today: '2026-11-29' }))
    expect(b['path-first'].earnedAt).toBe('2026-10-09')
    expect(b['path-50'].earnedAt).toBe('2026-10-19')
    expect(b['path-100']).toMatchObject({ earned: true, earnedAt: '2026-10-31' })
    expect(b['path-hold']).toMatchObject({ earned: true, earnedAt: '2026-11-14' })
  })

  it('prise de poids : seuils et libellés miroirs (« pris », « au-dessus de »)', () => {
    const list = entries(daily('2026-10-01', 30, (i) => 60 + i * 0.2))
    const settings = { unit: 'kg', targetWeight: 66, height: 170, challengeStartDate: '2026-10-01' }
    const b = byId(computeBadges({ entries: list, settings, today: '2026-10-30' }))
    expect(b['path-first'].description).toContain('au-dessus de 61,0 kg')
    expect(b['path-first'].description).toContain('pris')
    expect(b['path-first'].earnedAt).toBe('2026-10-11')
    expect(b['path-25'].progress.target).toBe(1.5)
    expect(b['cm-waist'].title).toBe('+3 cm de mensurations')
    expect(b['low-new'].title).toBe('Nouveau sommet')
  })

  it('lbs : premier palier à 2 lbs, montants arrondis au dixième', () => {
    const list = entries([['2026-10-01', 200], ['2026-10-10', 199]])
    const settings = { unit: 'lbs', targetWeight: 180, height: 170, challengeStartDate: '2026-10-01' }
    const b = byId(computeBadges({ entries: list, settings, today: '2026-10-10' }))
    expect(b['path-first'].title).toBe('Premières 2 lbs')
    expect(b['path-first'].progress).toEqual({ current: 0.7, target: 2, unit: 'lbs' })
    expect(b['path-first'].description).toContain('198,0 lbs')
    expect(b['path-25'].progress.target).toBe(5)
  })

  it('petit objectif (< 1,5 kg) : premier palier = 15 % du chemin', () => {
    const list = entries([['2026-10-01', 80]])
    const settings = { unit: 'kg', targetWeight: 78.8, height: 170, challengeStartDate: '2026-10-01' }
    const b = byId(computeBadges({ entries: list, settings, today: '2026-10-01' }))
    expect(b['path-first'].title).toBe('Premier pas')
    expect(b['path-first'].progress.target).toBe(0.2)
  })
})

describe('computeBadges — Plan', () => {
  it('dans les temps 2 semaines puis en avance d’une semaine', () => {
    const list = entries(daily('2026-10-01', 30, (i) => 80 - i * 0.15))
    const settings = { ...REAL_SETTINGS, challengeStartDate: '2026-10-01', weighInSchedule: { mode: 'daily' } }
    const b = byId(computeBadges({ entries: list, settings, today: '2026-10-30' }))
    expect(b['plan-ontrack']).toMatchObject({ earned: true, earnedAt: '2026-10-15' })
    expect(b['plan-ahead']).toMatchObject({ earned: true, earnedAt: '2026-10-19' })
  })

  it('sans rythme de plan : badges Plan masqués', () => {
    const b = byId(computeBadges({ entries: REAL_ENTRIES, settings: { ...REAL_SETTINGS, weeklyPace: null }, today: '2026-12-29' }))
    expect(b['plan-ontrack']).toMatchObject({ relevant: false, hiddenReason: 'no-plan' })
    expect(b['path-first'].relevant).toBe(true)
  })
})

describe('computeBadges — Régularité', () => {
  it('mois sans oubli et 4 semaines parfaites (quotidien, novembre complet)', () => {
    const list = entries(daily('2026-10-26', 36, () => 80))
    const settings = { ...REAL_SETTINGS, challengeStartDate: '2026-10-26', weighInSchedule: { mode: 'daily' } }
    const b = byId(computeBadges({ entries: list, settings, today: '2026-12-02' }))
    expect(b['reg-week'].earnedAt).toBe('2026-11-01')
    expect(b['reg-4weeks'].earnedAt).toBe('2026-11-22')
    expect(b['reg-month'].earnedAt).toBe('2026-11-30')
  })

  it('un oubli casse la série de semaines ; la semaine en cours ne compte pas encore', () => {
    const days = daily('2026-10-26', 20, () => 80).filter(([date]) => date !== '2026-11-04')
    const settings = { ...REAL_SETTINGS, challengeStartDate: '2026-10-26', weighInSchedule: { mode: 'daily' } }
    const b = byId(computeBadges({ entries: entries(days), settings, today: '2026-11-14' }))
    expect(b['reg-week'].earnedAt).toBe('2026-11-01')
    expect(b['reg-4weeks'].progress).toEqual({ current: 0, target: 4, unit: 'semaines' })
    // Novembre déjà manqué : on vise décembre.
    expect(b['reg-month'].progress).toEqual({ current: 0, target: 31, unit: 'pesées' })
    expect(b['reg-month'].description).toContain('décembre')
  })
})

describe('computeBadges — objectif absent ou maintien', () => {
  it('sans profil : Chemin et Plan masqués avec une indication', () => {
    const settings = { unit: 'kg', targetWeight: 70, height: 178, challengeStartDate: '2026-12-04' }
    const badges = computeBadges({ entries: REAL_ENTRIES, settings, today: '2026-12-29' })
    const b = byId(badges)
    expect(b['path-first']).toMatchObject({ relevant: false, hiddenReason: 'no-goal' })
    expect(b['plan-ahead']).toMatchObject({ relevant: false, hiddenReason: 'no-goal' })
    expect(b['reg-week'].relevant).toBe(true)
    expect(badgesHint(badges)).toMatch(/objectif/)
  })

  it('maintien : seuls régularité, constance, photos et mensurations', () => {
    const list = entries([['2026-10-01', 70], ['2026-10-10', 70.2]])
    const settings = { unit: 'kg', targetWeight: 70.2, height: 170, challengeStartDate: '2026-10-01' }
    const badges = computeBadges({ entries: list, settings, today: '2026-10-10' })
    const relevant = badges.filter((badge) => badge.relevant).map((badge) => badge.category)
    expect(new Set(relevant)).toEqual(new Set(['regularity', 'constancy', 'media']))
    expect(badgesHint(badges)).toBeNull()
    expect(nextBadges(badges, 16).some((badge) => badge.category === 'path')).toBe(false)
  })

  it('aucune donnée → rien d’obtenu, pas d’erreur', () => {
    const badges = computeBadges({ entries: [], settings: {} })
    expect(badges).toHaveLength(16)
    expect(badges.every((badge) => !badge.earned && badge.earnedAt === null && badge.progress)).toBe(true)
  })
})

describe('computeBadges — Photos & mensurations', () => {
  it('première photo et 4 semaines d’affilée en photos', () => {
    const photos = { '2026-11-03': {}, '2026-11-12': {}, '2026-11-25': {}, '2026-12-01': {} }
    const settings = { ...REAL_SETTINGS, challengeStartDate: '2026-11-01' }
    const b = byId(computeBadges({ entries: entries([['2026-11-01', 80]]), settings, photos, today: '2026-12-02' }))
    expect(b['photo-first'].earnedAt).toBe('2026-11-03')
    expect(b['photo-weekly']).toMatchObject({ earned: false })
    // Semaine du 16/11 sans photo : série courante = 2 (semaines du 23/11 et du 30/11).
    expect(b['photo-weekly'].progress).toEqual({ current: 2, target: 4, unit: 'semaines' })
    const full = { ...photos, '2026-11-18': {} }
    const b2 = byId(computeBadges({ entries: entries([['2026-11-01', 80]]), settings, photos: full, today: '2026-12-02' }))
    expect(b2['photo-weekly'].earnedAt).toBe('2026-11-25')
  })

  it('−3 cm de tour de taille depuis le premier relevé du défi', () => {
    const measurements = [
      { id: 'a', date: '2026-11-20', waist: 95, updatedAt: 1 },
      { id: 'b', date: '2026-12-05', waist: 90, hips: 100, updatedAt: 2 },
      { id: 'c', date: '2026-12-15', waist: 88.5, updatedAt: 3 },
      { id: 'd', date: '2026-12-28', waist: 87, updatedAt: 4 },
    ]
    const b = byId(computeBadges({ entries: REAL_ENTRIES, settings: REAL_SETTINGS, measurements: measurements.slice(0, 3), today: '2026-12-29' }))
    expect(b['cm-waist'].progress).toEqual({ current: 1.5, target: 3, unit: 'cm' })
    expect(b['cm-waist'].description).toContain('87,0 cm')
    const done = byId(computeBadges({ entries: REAL_ENTRIES, settings: REAL_SETTINGS, measurements, today: '2026-12-29' }))
    expect(done['cm-waist'].earnedAt).toBe('2026-12-28')
  })

  it('prise de poids : +3 cm au total', () => {
    const measurements = [
      { id: 'a', date: '2026-10-01', arm: 30, chest: 95, updatedAt: 1 },
      { id: 'b', date: '2026-11-01', arm: 31, chest: 97, updatedAt: 2 },
    ]
    const settings = { unit: 'kg', targetWeight: 66, height: 170, challengeStartDate: '2026-10-01' }
    const b = byId(computeBadges({ entries: entries([['2026-10-01', 60]]), settings, measurements, today: '2026-11-01' }))
    expect(b['cm-waist'].earnedAt).toBe('2026-11-01')
  })
})

describe('groupBadges', () => {
  it('sections du « Voir tout », badges pertinents seulement, sections vides omises', () => {
    const list = entries([['2026-10-01', 70]])
    const settings = { unit: 'kg', targetWeight: 70.2, height: 170, challengeStartDate: '2026-10-01' }
    const groups = groupBadges(computeBadges({ entries: list, settings, today: '2026-10-01' }))
    expect(groups.map((g) => g.label)).toEqual(['Régularité', 'Constance', 'Photos & mensurations'])
    expect(groups[2].badges.map((b) => b.id)).toEqual(['photo-first', 'photo-weekly', 'cm-waist'])
  })
})

describe('newlyEarned', () => {
  it('obtenus et pas encore vus', () => {
    const badges = [
      { id: 'a', earned: true },
      { id: 'b', earned: true },
      { id: 'c', earned: false },
    ]
    expect(newlyEarned(badges, ['a']).map((badge) => badge.id)).toEqual(['b'])
    expect(newlyEarned(badges, null)).toEqual([])
  })
})

describe('formatBadgeProgress', () => {
  it('« 3,2 / 5 kg », « 50 / 75 % », « 4 / 7 jours »', () => {
    expect(formatBadgeProgress({ current: 3.24, target: 5, unit: 'kg' })).toBe('3,2 / 5 kg')
    expect(formatBadgeProgress({ current: 0.9, target: 1.8, unit: 'kg' })).toBe('0,9 / 1,8 kg')
    expect(formatBadgeProgress({ current: 50, target: 75, unit: '%' })).toBe('50 / 75 %')
    expect(formatBadgeProgress({ current: 4, target: 7, unit: 'jours' })).toBe('4 / 7 jours')
    expect(formatBadgeProgress({ current: 0, target: 1, unit: 'photos' })).toBe('0 / 1 photo')
  })
})

describe('canInitSeenBadges', () => {
  it('initialises "seen" only after a cloud load or without any cloud configured', () => {
    expect(canInitSeenBadges('cloud')).toBe(true)
    expect(canInitSeenBadges('local-unconfigured')).toBe(true)
    expect(canInitSeenBadges('local-offline')).toBe(false)
  })
})

describe('badgeProgressRatio / formatBadgeRemaining', () => {
  it('ratio borné à [0, 1]', () => {
    expect(badgeProgressRatio({ current: 2, target: 4, unit: 'jours' })).toBe(0.5)
    expect(badgeProgressRatio({ current: 9, target: 4, unit: 'jours' })).toBe(1)
    expect(badgeProgressRatio(null)).toBe(0)
  })
  it('reste à faire, au singulier ou au pluriel', () => {
    expect(formatBadgeRemaining({ current: 3.7, target: 5, unit: 'kg' })).toBe('Encore 1,3 kg')
    expect(formatBadgeRemaining({ current: 6, target: 7, unit: 'jours' })).toBe('Encore 1 jour')
    expect(formatBadgeRemaining({ current: 3, target: 4, unit: 'semaines' })).toBe('Encore 1 semaine')
    expect(formatBadgeRemaining({ current: 8, target: 9, unit: 'pesées' })).toBe('Encore 1 pesée')
    expect(formatBadgeRemaining({ current: 5, target: 5, unit: 'cm' })).toBe('Presque !')
  })
})
