const LBS_TO_KG = 2.20462

// Jauge, zones et catégories de l'IMC : voir bmiGauge.js.

function toKg(weight, unit = 'kg') {
  if (!Number.isFinite(weight)) return null
  return unit === 'lbs' ? weight / LBS_TO_KG : weight
}

export function getBmi(weight, heightCm, unit = 'kg') {
  if (!heightCm || !weight) return null
  const weightKg = toKg(weight, unit)
  if (weightKg == null) return null
  const h = heightCm / 100
  return weightKg / (h * h)
}
