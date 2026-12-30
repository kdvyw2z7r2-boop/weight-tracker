import { describe, expect, it } from 'vitest'
import { normalizeUserId, parseUserIdCookie, pickUserId } from './useUserId'

describe('normalizeUserId', () => {
  it('accepte un code seul, espaces compris', () => {
    expect(normalizeUserId('  user_c63e545689574079895c715ce2796292 ')).toBe('user_c63e545689574079895c715ce2796292')
  })
  it('extrait le code d’un lien', () => {
    expect(normalizeUserId('https://exemple.app/?id=user_abc123&x=1')).toBe('user_abc123')
  })
  it('refuse un texte invalide', () => {
    expect(normalizeUserId('')).toBeNull()
    expect(normalizeUserId('pas un code !')).toBeNull()
    expect(normalizeUserId('ab')).toBeNull()
  })
})

describe('compte dans l’app du Dock', () => {
  it('lit le code dans les cookies', () => {
    expect(parseUserIdCookie('a=1; wt_user_id=user_abc123; b=2')).toBe('user_abc123')
    expect(parseUserIdCookie('xwt_user_id=user_abc123')).toBeNull()
    expect(parseUserIdCookie('wt_user_id=<x>')).toBeNull()
    expect(parseUserIdCookie('')).toBeNull()
  })
  it('priorité : lien, puis stockage local, puis cookie', () => {
    expect(pickUserId({ url: 'user_url', stored: 'user_loc', cookie: 'user_cook' })).toBe('user_url')
    expect(pickUserId({ url: 'non valide !', stored: 'user_loc', cookie: 'user_cook' })).toBe('user_loc')
    expect(pickUserId({ url: null, stored: null, cookie: 'user_cook' })).toBe('user_cook')
    expect(pickUserId({})).toBeNull()
  })
})
