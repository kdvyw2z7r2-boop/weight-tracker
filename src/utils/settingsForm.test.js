import { describe, expect, it } from 'vitest'
import { buildProfilePatch, splitTime, timeSelectOptions } from './settingsForm'

describe('buildProfilePatch', () => {
  it('retourne null tant que la taille ou le poids cible manque', () => {
    expect(buildProfilePatch({ height: 170, targetWeight: null }, 5)).toBeNull()
    expect(buildProfilePatch({ height: null, targetWeight: 65 }, 5)).toBeNull()
    expect(buildProfilePatch({}, 5)).toBeNull()
  })
  it('enregistre les deux valeurs ensemble et date le profil', () => {
    expect(buildProfilePatch({ height: 170, targetWeight: 65 }, 1234)).toEqual({
      height: 170,
      targetWeight: 65,
      profileSetAt: 1234,
    })
  })
  it('refuse les valeurs non finies', () => {
    expect(buildProfilePatch({ height: Number.NaN, targetWeight: 65 }, 1)).toBeNull()
  })
})

describe('splitTime', () => {
  it('découpe HH:mm', () => {
    expect(splitTime('07:30')).toEqual({ hour: '07', minute: '30' })
  })
  it('retombe sur 08:00 si invalide', () => {
    expect(splitTime('bad')).toEqual({ hour: '08', minute: '00' })
  })
})

describe('timeSelectOptions', () => {
  it('propose 24 heures au format 24 h', () => {
    const { hours } = timeSelectOptions('07:30')
    expect(hours).toHaveLength(24)
    expect(hours[0]).toBe('00')
    expect(hours[23]).toBe('23')
  })
  it('propose les minutes par pas de 5', () => {
    const { minutes } = timeSelectOptions('07:30')
    expect(minutes).toHaveLength(12)
    expect(minutes).toContain('55')
  })
  it('garde une minute hors pas déjà enregistrée, triée', () => {
    const { minutes } = timeSelectOptions('07:32')
    expect(minutes).toHaveLength(13)
    expect(minutes.indexOf('32')).toBe(minutes.indexOf('30') + 1)
  })
})
