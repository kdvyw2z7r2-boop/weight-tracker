import { describe, expect, it } from 'vitest'
import {
  buildMonthCalendar,
  entryDayLabel,
  formatEntryDelta,
  groupEntriesByWeek,
  hideByPending,
  monthNavBounds,
  replaceHint,
  sameDayEntry,
  stillPendingIds,
  monthTitle,
  shiftMonth,
} from './journal'

// Pesées au format useSync (date DESC).
const entries = (list) =>
  list
    .map(([date, weight], i) => ({ id: `e${i}`, date, weight, note: '', createdAt: i }))
    .sort((a, b) => (a.date < b.date ? 1 : -1))

const NOW = new Date(2026, 11, 7, 10) // lundi 7 déc. 2026
const lmv = { mode: 'weekdays', days: [1, 3, 5], every: 2, time: '08:00' }

describe('groupEntriesByWeek', () => {
  const list = entries([
    ['2026-11-25', 82],
    ['2026-11-27', 81.6],
    ['2026-11-30', 81.2],
    ['2026-12-02', 80.8],
    ['2026-12-04', 80.8],
  ])

  it('semaines lundi → dimanche, la plus récente d’abord, moyenne', () => {
    const weeks = groupEntriesByWeek(list)
    expect(weeks.map((w) => w.weekStart)).toEqual(['2026-11-30', '2026-11-23'])
    expect(weeks[0].label).toBe('Semaine du 30 nov.')
    expect(weeks[0].avg).toBe(80.93)
    expect(weeks[1].avg).toBe(81.8)
  })

  it('écart vs pesée précédente, y compris à travers les mois et les semaines', () => {
    const weeks = groupEntriesByWeek(list)
    const rows = weeks.flatMap((w) => w.items.filter((i) => i.type === 'entry'))
    expect(rows.map((r) => [r.entry.date, r.delta])).toEqual([
      ['2026-12-04', 0],
      ['2026-12-02', -0.4],
      ['2026-11-30', -0.4],
      ['2026-11-27', -0.4],
      ['2026-11-25', null],
    ])
  })

  it('marqueur « Début du défi » sous la première pesée du défi', () => {
    const weeks = groupEntriesByWeek(list, { challengeStart: '2026-11-27' })
    const older = weeks[1].items.map((i) => (i.type === 'entry' ? i.entry.date : i.type))
    expect(older).toEqual(['2026-11-27', 'challenge-start', '2026-11-25'])
    expect(weeks[1].items.find((i) => i.type === 'challenge-start').date).toBe('2026-11-27')
    // Pesées antérieures au défi signalées.
    expect(weeks[1].items.at(-1).beforeChallenge).toBe(true)
  })

  it('défi démarré sans pesée avant : marqueur tout en bas', () => {
    const weeks = groupEntriesByWeek(list, { challengeStart: '2026-11-01' })
    expect(weeks.at(-1).items.at(-1)).toMatchObject({ type: 'challenge-start', date: '2026-11-01' })
  })

  it('aucune pesée → []', () => {
    expect(groupEntriesByWeek([])).toEqual([])
  })
})

describe('formatEntryDelta / entryDayLabel', () => {
  it('écart arrondi à 0,1, neutre à 0', () => {
    expect(formatEntryDelta(-0.4, 'kg')).toBe('−0,4 kg')
    expect(formatEntryDelta(0.31, 'kg')).toBe('+0,3 kg')
    expect(formatEntryDelta(0.04, 'kg')).toBe('0,0 kg')
    expect(formatEntryDelta(-0.04, 'kg')).toBe('0,0 kg')
    expect(formatEntryDelta(null, 'kg')).toBe('')
  })
  it('« Lun. 7 décembre » (pas de majuscule au mois)', () => {
    expect(entryDayLabel('2026-12-07')).toBe('Lun. 7 décembre')
    expect(entryDayLabel('2025-12-30', NOW)).toBe('Mar. 30 décembre 2025')
  })
})

describe('calendrier du mois', () => {
  const list = entries([
    ['2026-11-27', 81.6],
    ['2026-12-02', 80.8],
    ['2026-12-04', 80.8],
  ])
  const cal = () =>
    buildMonthCalendar({
      month: '2026-12',
      entries: list,
      schedule: lmv,
      photoDates: ['2026-12-02'],
      challengeStart: '2026-11-30',
      now: NOW,
    })

  it('grille lundi en premier, 5 semaines en décembre 2026', () => {
    const { weeks } = cal()
    expect(weeks).toHaveLength(5)
    expect(weeks[0][0]).toBeNull() // lundi 30 nov. hors du mois
    expect(weeks[0][1].date).toBe('2026-12-01')
    expect(weeks.at(-1).filter(Boolean).at(-1).date).toBe('2026-12-31')
  })

  it('états des jours : pesé, prévu manqué, photo, aujourd’hui, futur', () => {
    const days = Object.fromEntries(cal().weeks.flat().filter(Boolean).map((d) => [d.date, d]))
    expect(days['2026-12-02']).toMatchObject({ weighed: true, photo: true, missed: false })
    expect(days['2026-12-04']).toMatchObject({ weighed: true, photo: false })
    // lundi 30 nov. prévu (hors mois), mardi 1er non prévu.
    expect(days['2026-12-01']).toMatchObject({ weighed: false, missed: false })
    // Aujourd’hui (lundi 7) prévu, pas encore pesé : en attente, pas manqué.
    expect(days['2026-12-07']).toMatchObject({ isToday: true, missed: false, pending: true })
    expect(days['2026-12-09']).toMatchObject({ future: true, missed: false })
  })

  it('jours manqués et hors défi', () => {
    const cal2 = buildMonthCalendar({ month: '2026-11', entries: list, schedule: lmv, photoDates: [], challengeStart: '2026-11-20', now: NOW })
    const days = Object.fromEntries(cal2.weeks.flat().filter(Boolean).map((d) => [d.date, d]))
    expect(days['2026-11-18']).toMatchObject({ outside: true, missed: false })
    expect(days['2026-11-20']).toMatchObject({ outside: false, missed: true }) // ven. prévu non pesé
    expect(days['2026-11-27']).toMatchObject({ weighed: true, missed: false })
    expect(cal2.adherence).toEqual({ expected: 5, done: 1 })
  })

  it('régularité du mois (aujourd’hui en attente exclu)', () => {
    expect(cal().adherence).toEqual({ expected: 2, done: 2 })
  })

  it('titre « Décembre 2026 »', () => {
    expect(monthTitle('2026-12')).toBe('Décembre 2026')
  })
})

describe('navigation entre mois', () => {
  it('shiftMonth', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
  })
  it('bornée au début du défi et au mois courant', () => {
    expect(monthNavBounds({ challengeStart: '2026-10-15', now: NOW })).toEqual({ min: '2026-10', max: '2026-12' })
    expect(monthNavBounds({ challengeStart: null, firstEntryDate: '2026-09-03', now: NOW })).toEqual({ min: '2026-09', max: '2026-12' })
    expect(monthNavBounds({ challengeStart: null, now: NOW })).toEqual({ min: '2026-12', max: '2026-12' })
  })
})

describe('doublons du même jour (comme les stats)', () => {
  it('groupEntriesByWeek : une ligne par jour (createdAt le plus récent), moyenne sans doublon', () => {
    const list = [
      { id: 'a', date: '2026-12-07', weight: 80, createdAt: 1 },
      { id: 'b', date: '2026-12-07', weight: 82, createdAt: 5 },
      { id: 'c', date: '2026-12-08', weight: 81, createdAt: 2 },
    ]
    const [week] = groupEntriesByWeek(list)
    expect(week.items.map((i) => i.entry.id)).toEqual(['c', 'b'])
    expect(week.count).toBe(2)
    expect(week.avg).toBe(81.5)
  })
})

describe('suppression annulable et ré-ajout le même jour', () => {
  const list = [
    { id: 'a', date: '2026-12-07', weight: 80, createdAt: 1 },
    { id: 'b', date: '2026-12-06', weight: 81, createdAt: 2 },
  ]
  it('hideByPending masque la version supprimée seulement', () => {
    const pending = new Map([['a', 1]])
    expect(hideByPending(list, pending).map((e) => e.id)).toEqual(['b'])
    // Pesée ré-enregistrée ce jour-là (même id, createdAt neuf) : de nouveau visible.
    const readded = [{ ...list[0], weight: 79, createdAt: 9 }, list[1]]
    expect(hideByPending(readded, pending).map((e) => e.id)).toEqual(['a', 'b'])
  })
  it('stillPendingIds : la suppression différée ne retire pas une pesée ré-enregistrée', () => {
    const pending = new Map([['a', 1], ['b', 2]])
    const readded = [{ ...list[0], weight: 79, createdAt: 9 }, list[1]]
    expect(stillPendingIds(['a', 'b'], pending, readded)).toEqual(['b'])
    expect(stillPendingIds(['a'], pending, list)).toEqual(['a'])
    expect(stillPendingIds(['x'], new Map(), list)).toEqual(['x'])
  })
})

describe('remplacement d’une pesée du même jour', () => {
  const list = [
    { id: 'a', date: '2026-12-04', weight: 80, createdAt: 1 },
    { id: 'b', date: '2026-12-05', weight: 81, createdAt: 2 },
  ]
  it('sameDayEntry ignore la pesée en cours de modification', () => {
    expect(sameDayEntry(list, '2026-12-04')?.id).toBe('a')
    expect(sameDayEntry(list, '2026-12-04', 'a')).toBeNull()
    expect(sameDayEntry(list, '2026-12-04', 'b')?.id).toBe('a')
    expect(sameDayEntry(list, '2026-12-06')).toBeNull()
  })
  it('replaceHint : « Remplacera la pesée du 4 déc. (80,0 kg) »', () => {
    expect(replaceHint(list[0], 'kg', NOW)).toBe('Remplacera la pesée du 4 déc. (80,0\u00A0kg)')
  })
})
