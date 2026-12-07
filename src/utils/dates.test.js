import { describe, expect, test } from 'vitest'
import { daysAgoIso, localIsoDate } from './dates'

describe('dates locales', () => {
  test('daysAgoIso est local', () => expect(daysAgoIso(0, new Date(2026, 10, 25, 23, 30))).toBe('2026-11-25'))
  test('daysAgoIso recule sur le mois précédent', () => expect(daysAgoIso(30, new Date(2026, 10, 25))).toBe('2026-10-26'))
  test('localIsoDate', () => expect(localIsoDate(new Date(2026, 0, 5, 0, 10))).toBe('2026-01-05'))
})
