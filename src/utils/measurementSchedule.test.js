import { describe, expect, it } from 'vitest'
import {
  describeNextMeasurement,
  measurementReminderText,
  nextMeasurement,
  normalizeMeasurementSchedule,
} from './measurementSchedule'

// Mardi 8 déc. 2026.
const today = '2026-12-08'
const m = (...dates) => dates.map((date, i) => ({ id: String(i), date, waist: 90 }))
const every = (n, weekday = 1) => ({ everyWeeks: n, weekday, enabled: true })

describe('normalizeMeasurementSchedule', () => {
  it('défauts : toutes les 2 semaines, lundi, activé', () => {
    expect(normalizeMeasurementSchedule(undefined)).toEqual({ everyWeeks: 2, weekday: 1, enabled: true })
    expect(normalizeMeasurementSchedule([])).toEqual({ everyWeeks: 2, weekday: 1, enabled: true })
  })
  it('valeurs invalides → défauts, valides conservées', () => {
    expect(normalizeMeasurementSchedule({ everyWeeks: 3, weekday: 9, enabled: 'oui' })).toEqual({ everyWeeks: 2, weekday: 1, enabled: true })
    expect(normalizeMeasurementSchedule({ everyWeeks: 4, weekday: 0, enabled: false })).toEqual({ everyWeeks: 4, weekday: 0, enabled: false })
    expect(normalizeMeasurementSchedule({ everyWeeks: '1', weekday: '6' })).toEqual({ everyWeeks: 1, weekday: 6, enabled: true })
  })
})

describe('nextMeasurement', () => {
  it('désactivé → null', () => {
    expect(nextMeasurement({ schedule: { enabled: false }, measurements: [], today })).toBeNull()
  })

  it('toutes les 2 semaines, dernier relevé un lundi → lundi + 14 j', () => {
    const next = nextMeasurement({ schedule: every(2), measurements: m('2026-11-30'), today })
    expect(next).toEqual({ date: '2026-12-14', status: 'upcoming', daysLate: 0, daysUntil: 6, lastDate: '2026-11-30' })
  })

  it('chaque semaine / toutes les 4 semaines', () => {
    expect(nextMeasurement({ schedule: every(1), measurements: m('2026-11-30'), today }).date).toBe('2026-12-07')
    expect(nextMeasurement({ schedule: every(4), measurements: m('2026-11-30'), today }).date).toBe('2026-12-28')
  })

  it('aligné sur le jour préféré, jamais avant ~everyWeeks (marge de 3 jours)', () => {
    // Relevé un dimanche (veille du lundi) : 29 nov + 11 = jeu 10 déc → lundi 14 déc.
    expect(nextMeasurement({ schedule: every(2), measurements: m('2026-11-29'), today }).date).toBe('2026-12-14')
    // Relevé un mardi (lendemain) : 1er déc + 11 = sam 12 → lundi 14 déc.
    expect(nextMeasurement({ schedule: every(2), measurements: m('2026-12-01'), today }).date).toBe('2026-12-14')
    // Relevé un vendredi : 27 nov + 11 = mar 8 déc → lundi 14 déc.
    expect(nextMeasurement({ schedule: every(2), measurements: m('2026-11-27'), today }).date).toBe('2026-12-14')
    // Relevé un jeudi : 26 nov + 11 = lun 7 déc → lundi 7 déc (en retard d'1 jour).
    const late = nextMeasurement({ schedule: every(2), measurements: m('2026-11-26'), today })
    expect(late).toMatchObject({ date: '2026-12-07', status: 'overdue', daysLate: 1, daysUntil: 0 })
  })

  it('dû aujourd’hui', () => {
    const next = nextMeasurement({ schedule: every(2, 2), measurements: m('2026-11-24'), today })
    expect(next).toMatchObject({ date: today, status: 'due', daysLate: 0, daysUntil: 0, lastDate: '2026-11-24' })
  })

  it('en retard de N jours', () => {
    const next = nextMeasurement({ schedule: every(1), measurements: m('2026-11-16'), today })
    expect(next).toMatchObject({ date: '2026-11-23', status: 'overdue', daysLate: 15 })
  })

  it('relevé aujourd’hui → done, prochaine échéance calculée depuis aujourd’hui', () => {
    const next = nextMeasurement({ schedule: every(2), measurements: m('2026-11-01', today), today })
    expect(next).toEqual({ date: '2026-12-21', status: 'done', daysLate: 0, daysUntil: 13, lastDate: today })
  })

  it('aucun relevé : premier jour préféré à partir du début du défi', () => {
    const next = nextMeasurement({ schedule: every(2, 4), measurements: [], challengeStartDate: '2026-12-09', today })
    expect(next).toMatchObject({ date: '2026-12-10', status: 'upcoming', daysUntil: 2, lastDate: null })
  })

  it('aucun relevé et jour du défi déjà passé → aujourd’hui', () => {
    const next = nextMeasurement({ schedule: every(2), measurements: [], challengeStartDate: '2026-11-01', today })
    expect(next).toMatchObject({ date: today, status: 'due', daysLate: 0 })
    expect(nextMeasurement({ schedule: every(2), measurements: [], today })).toMatchObject({ date: today, status: 'due' })
  })

  it('ignore les relevés antérieurs au défi et ceux dans le futur', () => {
    const next = nextMeasurement({
      schedule: every(2),
      measurements: m('2026-10-01', '2026-12-20'),
      challengeStartDate: '2026-12-14',
      today,
    })
    expect(next).toMatchObject({ date: '2026-12-14', status: 'upcoming', lastDate: null })
  })

  it('limites de semaine : jour préféré = dimanche, relevé un samedi', () => {
    // Sam 28 nov + 4 = mer 2 déc → dimanche 6 déc (en retard de 2 jours).
    const next = nextMeasurement({ schedule: every(1, 0), measurements: m('2026-11-28'), today })
    expect(next).toMatchObject({ date: '2026-12-06', status: 'overdue', daysLate: 2 })
  })

  it('accepte un objet Date pour today', () => {
    expect(nextMeasurement({ schedule: every(2), measurements: m('2026-11-30'), today: new Date(2026, 11, 8, 23, 30) }).date).toBe('2026-12-14')
  })
})

describe('libellés', () => {
  it('describeNextMeasurement', () => {
    expect(describeNextMeasurement({ date: '2026-12-21', status: 'upcoming' })).toBe('lun. 21 déc.')
    expect(describeNextMeasurement({ date: '2026-12-21', status: 'done' })).toBe('lun. 21 déc.')
    expect(describeNextMeasurement({ date: today, status: 'due' })).toBe('Aujourd’hui')
    expect(describeNextMeasurement({ date: '2026-12-01', status: 'overdue' })).toBe('En retard')
  })
  it('measurementReminderText', () => {
    expect(measurementReminderText({ status: 'due', daysLate: 0 })).toBe('Mensurations aujourd’hui')
    expect(measurementReminderText({ status: 'overdue', daysLate: 1 })).toBe('Mensurations en retard de 1 jour')
    expect(measurementReminderText({ status: 'overdue', daysLate: 2 })).toBe('Mensurations en retard de 2 jours')
  })
})
