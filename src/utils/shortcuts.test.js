import { describe, expect, it } from 'vitest'
import { shortcutFor } from './shortcuts'

const key = (props) => ({ key: '', code: '', target: { tagName: 'BODY' }, ...props })

describe('shortcutFor', () => {
  it('N ouvre une nouvelle pesée', () => {
    expect(shortcutFor(key({ key: 'n', code: 'KeyN' }))).toEqual({ type: 'add' })
    expect(shortcutFor(key({ key: 'N', code: 'KeyN' }))).toEqual({ type: 'add' })
  })
  it('1 à 5 choisissent un écran, y compris en AZERTY (touche physique) et au pavé numérique', () => {
    expect(shortcutFor(key({ key: '1', code: 'Digit1' }))).toEqual({ type: 'tab', index: 0 })
    expect(shortcutFor(key({ key: '(', code: 'Digit5' }))).toEqual({ type: 'tab', index: 4 })
    expect(shortcutFor(key({ key: '3', code: 'Numpad3' }))).toEqual({ type: 'tab', index: 2 })
    expect(shortcutFor(key({ key: '6', code: 'Digit6' }))).toBeNull()
  })
  it('laisse passer les raccourcis du navigateur et la répétition', () => {
    for (const mod of ['metaKey', 'ctrlKey', 'altKey', 'repeat', 'defaultPrevented']) {
      expect(shortcutFor(key({ key: 'n', [mod]: true }))).toBeNull()
    }
  })
  it('ne fait rien pendant la saisie', () => {
    for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) {
      expect(shortcutFor(key({ key: 'n', target: { tagName } }))).toBeNull()
    }
    expect(shortcutFor(key({ key: 'n', target: { tagName: 'DIV', isContentEditable: true } }))).toBeNull()
  })
})
