import { parseBoundedNumber } from './number'

/** Champ « poids » de la fenêtre de pesée : texte à virgule, pas de ±0,1. */

const round = (value, decimals) => Math.round(value * 10 ** decimals) / 10 ** decimals

/** 80 → « 80,0 », 79.45 → « 79,45 », vide si absent. */
export function toWeightFieldText(value) {
  if (value == null || value === '' || !Number.isFinite(Number(value))) return ''
  const r = round(Number(value), 2)
  return (Number.isInteger(round(r * 10, 6)) ? r.toFixed(1) : String(r)).replace('.', ',')
}

/** Ajoute `step` (±0,1) au texte saisi ; vide ou invalide → part de `fallback` (sinon inchangé). */
export function stepWeightText(text, step, fallback = null) {
  const parsed = parseBoundedNumber(text, { min: 0, max: 10000 })
  const base = parsed ?? (fallback != null && Number.isFinite(Number(fallback)) ? Number(fallback) : null)
  if (base == null) return text ?? ''
  return toWeightFieldText(round(round(base, 1) + step, 1))
}

/** Bornes de saisie selon l'unité. */
export function weightBounds(unit = 'kg') {
  return unit === 'lbs' ? { min: 66, max: 660 } : { min: 30, max: 300 }
}
