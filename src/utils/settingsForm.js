const pad = (n) => String(n).padStart(2, '0')
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

/**
 * Première saisie du profil : taille et poids cible sont enregistrés ensemble (avec `profileSetAt`)
 * pour ne jamais activer l'IMC ou l'objectif sur une valeur par défaut. null tant qu'il manque l'un des deux.
 */
export function buildProfilePatch({ height, targetWeight } = {}, now = Date.now()) {
  if (!Number.isFinite(height) || !Number.isFinite(targetWeight)) return null
  return { height, targetWeight, profileSetAt: now }
}

/** 'HH:mm' → { hour, minute } (défaut 08:00). */
export function splitTime(value) {
  const match = TIME_RE.exec(value ?? '')
  return match ? { hour: match[1], minute: match[2] } : { hour: '08', minute: '00' }
}

/** Options des listes heure (00–23) et minutes (pas de 5, plus la minute enregistrée si hors pas). */
export function timeSelectOptions(value) {
  const { minute } = splitTime(value)
  const hours = Array.from({ length: 24 }, (_, i) => pad(i))
  const minutes = Array.from({ length: 12 }, (_, i) => pad(i * 5))
  if (!minutes.includes(minute)) minutes.push(minute)
  minutes.sort()
  return { hours, minutes }
}
