/**
 * Jauge IMC : échelle 15–40 (en dessous / au-delà, le repère reste au bord), zones OMS,
 * repères aux seuils 18,5 · 25 · 30 placés exactement sur les frontières des zones.
 */
export const BMI_SCALE_MIN = 15
export const BMI_SCALE_MAX = 40

export const BMI_ZONES = [
  // Couleurs = tokens (index.css).
  { key: 'under', label: 'Maigreur', min: BMI_SCALE_MIN, max: 18.5, color: 'var(--color-plan)', textClass: 'text-plan' },
  { key: 'normal', label: 'Normal', min: 18.5, max: 25, color: 'var(--color-good)', textClass: 'text-good-text' },
  { key: 'over', label: 'Surpoids', min: 25, max: 30, color: 'var(--color-streak)', textClass: 'text-streak' },
  { key: 'obese', label: 'Obésité', min: 30, max: BMI_SCALE_MAX, color: 'var(--color-danger)', textClass: 'text-danger-text' },
]

const SPAN = BMI_SCALE_MAX - BMI_SCALE_MIN

/** Position (0–100 %) d'une valeur d'IMC sur l'échelle 15–40, bornée. */
export function bmiPercent(bmi) {
  if (bmi == null || !Number.isFinite(bmi)) return null
  return Math.max(0, Math.min(100, ((bmi - BMI_SCALE_MIN) / SPAN) * 100))
}

/** Zones avec leur position et largeur en %. */
export function bmiZoneLayout() {
  return BMI_ZONES.map((zone) => ({
    ...zone,
    leftPercent: bmiPercent(zone.min),
    widthPercent: ((zone.max - zone.min) / SPAN) * 100,
  }))
}

/** Seuils affichés sous la jauge : { value, label: '18,5', percent }. */
export function bmiThresholds() {
  return BMI_ZONES.slice(1).map((zone) => ({
    value: zone.min,
    label: String(zone.min).replace('.', ','),
    percent: bmiPercent(zone.min),
  }))
}

/** Catégorie d'un IMC (zone), null si inconnu. Les seuils appartiennent à la zone supérieure. */
export function bmiCategory(bmi) {
  if (bmi == null || !Number.isFinite(bmi)) return null
  return BMI_ZONES.find((zone) => bmi < zone.max) ?? BMI_ZONES.at(-1)
}

/** « 25,4 » */
export function formatBmi(bmi) {
  if (bmi == null || !Number.isFinite(bmi)) return '—'
  return bmi.toFixed(1).replace('.', ',')
}
