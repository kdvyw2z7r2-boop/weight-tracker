import { isHeroCardId, normalizeHeroCardName } from './heroCards'
import { normalizeMeasurement } from './measurements'
import { normalizeMeasurementSchedule } from './measurementSchedule'
import { normalizeWeighInSchedule } from './weighInSchedule'

export const TOMBSTONE_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000

export const defaultSettings = {
  // Valeurs de repli conservées pour compatibilité : sans `profileSetAt` (ni signe d'un profil déjà
  // personnalisé, cf. isProfileSet), elles ne sont pas utilisées pour l'IMC ni l'objectif.
  targetWeight: 70,
  height: 178,
  // Horodatage de la première saisie de la taille / du poids cible par l'utilisateur.
  profileSetAt: null,
  unit: 'kg',
  reminderEnabled: false,
  reminderTime: '08:00',
  // Rythme de pesée { mode, days, every, time } (cf. weighInSchedule.js) ; reminderEnabled reste l'interrupteur.
  weighInSchedule: normalizeWeighInSchedule(null, '08:00'),
  theme: 'dark',
  weeklyPace: null,
  planSetupComplete: false,
  planStartDate: null,
  planStartWeight: null,
  challengeStartDate: null,
  challengeStartWeight: null,
  deletedEntries: {},
  restoredEntries: {},
  // Mensurations { [id]: relevé } ; suppressions via deletedEntries/restoredEntries (ids UUID partagés).
  measurements: {},
  // Rythme des mensurations { everyWeeks, weekday, enabled } (cf. measurementSchedule.js), rappel dans l'app seulement.
  measurementSchedule: normalizeMeasurementSchedule(null),
  // Cartes de la collection { [cardId]: { name?, imagePath?, updatedAt } } : fusion carte par carte.
  heroCards: {},
}

export const sortByDateDesc = (items) => [...items].sort((a, b) => (a.date < b.date ? 1 : -1))

function normalizeTombstones(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  return Object.fromEntries(
    Object.entries(raw).filter(([id, at]) => id && typeof at === 'number' && Number.isFinite(at)),
  )
}

/** Table des relevés, clés triées (JSON stable : pas de re-sauvegarde inutile), relevés invalides ignorés. */
export function normalizeMeasurements(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const records = Object.values(raw).map(normalizeMeasurement).filter(Boolean)
  records.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  return Object.fromEntries(records.map((record) => [record.id, record]))
}

function normalizeHeroCard(raw) {
  if (!raw || typeof raw !== 'object' || !Number.isFinite(raw.updatedAt)) return null
  const card = {}
  const name = normalizeHeroCardName(raw.name)
  if (name) card.name = name
  if (typeof raw.imagePath === 'string' && raw.imagePath) card.imagePath = raw.imagePath
  card.updatedAt = raw.updatedAt
  return card
}

/** Table des cartes personnalisées : ids connus, champs valides, clés triées (JSON stable). */
export function normalizeHeroCards(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  return Object.fromEntries(
    Object.keys(raw)
      .filter(isHeroCardId)
      .sort()
      .map((id) => [id, normalizeHeroCard(raw[id])])
      .filter(([, card]) => card),
  )
}

/** Union carte par carte : updatedAt le plus récent gagne (`b` à égalité). */
export function mergeHeroCards(a, b) {
  const result = { ...normalizeHeroCards(a) }
  for (const [id, card] of Object.entries(normalizeHeroCards(b))) {
    if (!result[id] || card.updatedAt >= result[id].updatedAt) result[id] = card
  }
  return normalizeHeroCards(result)
}

export function normalizeSettings(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      ...defaultSettings,
      deletedEntries: {},
      restoredEntries: {},
      measurements: {},
      heroCards: {},
      weighInSchedule: normalizeWeighInSchedule(null, defaultSettings.reminderTime),
      measurementSchedule: normalizeMeasurementSchedule(null),
    }
  }
  return {
    ...defaultSettings,
    ...raw,
    deletedEntries: normalizeTombstones(raw.deletedEntries),
    restoredEntries: normalizeTombstones(raw.restoredEntries),
    measurements: normalizeMeasurements(raw.measurements),
    heroCards: normalizeHeroCards(raw.heroCards),
    weighInSchedule: normalizeWeighInSchedule(raw.weighInSchedule, raw.reminderTime),
    measurementSchedule: normalizeMeasurementSchedule(raw.measurementSchedule),
  }
}

/** Une entrée est supprimée ssi deletedAt > (restoredAt ?? 0). */
export function isDeletedEntry(id, deleted = {}, restored = {}) {
  const deletedAt = deleted?.[id]
  if (deletedAt == null) return false
  return deletedAt > (restored?.[id] ?? 0)
}

/** Union par id (createdAt le plus récent gagne, local à égalité), sans les ids supprimés ; tri date DESC. */
export function mergeEntries(cloudEntries, localEntries, tombstones = {}, restores = {}) {
  const byId = new Map()

  for (const entry of [...cloudEntries, ...localEntries]) {
    if (isDeletedEntry(entry.id, tombstones, restores)) continue
    const existing = byId.get(entry.id)
    if (!existing || (entry.createdAt ?? 0) >= (existing.createdAt ?? 0)) {
      byId.set(entry.id, entry)
    }
  }

  return sortByDateDesc([...byId.values()])
}

/** Union par id des relevés (updatedAt le plus récent gagne, `b` à égalité), sans les ids supprimés. */
export function mergeMeasurements(a, b, tombstones = {}, restores = {}) {
  const byId = new Map()
  for (const record of [...Object.values(normalizeMeasurements(a)), ...Object.values(normalizeMeasurements(b))]) {
    if (isDeletedEntry(record.id, tombstones, restores)) continue
    const existing = byId.get(record.id)
    if (!existing || record.updatedAt >= existing.updatedAt) byId.set(record.id, record)
  }
  return normalizeMeasurements(Object.fromEntries(byId))
}

export function mergeTombstones(a, b) {
  const result = { ...normalizeTombstones(a) }
  for (const [id, at] of Object.entries(normalizeTombstones(b))) {
    if (!(id in result) || at > result[id]) result[id] = at
  }
  return result
}

export function pruneTombstones(tombstones, now, maxAgeMs = TOMBSTONE_MAX_AGE_MS) {
  return Object.fromEntries(
    Object.entries(normalizeTombstones(tombstones)).filter(([, at]) => now - at <= maxAgeMs),
  )
}

/**
 * Marqueurs de synchro après un changement local : deletedAt = now pour les ids retirés,
 * restoredAt = now pour les ids (ré)ajoutés qui étaient supprimés — ou pour tout id ajouté avec
 * { restoreAdded: true } (import : le tombstone peut n'exister que dans le cloud).
 */
export function updateSyncMarkers(markers, prevEntries, nextEntries, now, { restoreAdded = false } = {}) {
  const deletedEntries = normalizeTombstones(markers?.deletedEntries)
  const restoredEntries = normalizeTombstones(markers?.restoredEntries)
  const prevIds = new Set(prevEntries.map((entry) => entry.id))
  const nextIds = new Set(nextEntries.map((entry) => entry.id))
  for (const id of prevIds) {
    if (!nextIds.has(id)) deletedEntries[id] = now
  }
  for (const id of nextIds) {
    if (prevIds.has(id)) continue
    if (restoreAdded || isDeletedEntry(id, deletedEntries, restoredEntries)) restoredEntries[id] = now
  }
  return { deletedEntries, restoredEntries }
}

export function pruneMarkers(settings, now) {
  return {
    ...settings,
    deletedEntries: pruneTombstones(settings.deletedEntries, now),
    restoredEntries: pruneTombstones(settings.restoredEntries, now),
  }
}

function unionMarkers(a, b, now) {
  return {
    deletedEntries: pruneTombstones(mergeTombstones(a.deletedEntries, b.deletedEntries), now),
    restoredEntries: pruneTombstones(mergeTombstones(a.restoredEntries, b.restoredEntries), now),
  }
}

function unionMeasurements(a, b, markers) {
  return mergeMeasurements(a.measurements, b.measurements, markers.deletedEntries, markers.restoredEntries)
}

export function sameTombstones(a, b) {
  const left = normalizeTombstones(a)
  const right = normalizeTombstones(b)
  const keys = Object.keys(left)
  return keys.length === Object.keys(right).length && keys.every((id) => left[id] === right[id])
}

/** Chargement : le cloud écrase le local, sauf les marqueurs (union élaguée). */
export function mergeSettings(localSettings, cloudSettings, now = Date.now()) {
  const local = normalizeSettings(localSettings)
  if (!cloudSettings) return pruneMarkers(local, now)
  const cloud = normalizeSettings(cloudSettings)
  const markers = unionMarkers(local, cloud, now)
  return {
    ...local,
    ...cloud,
    ...markers,
    measurements: unionMeasurements(cloud, local, markers),
    heroCards: mergeHeroCards(cloud.heroCards, local.heroCards),
  }
}

/**
 * Import d'une sauvegarde JSON : comme mergeSettings, mais les mensurations de la sauvegarde font
 * foi (comme les pesées), sans filtrage par les tombstones locales ; persist(restoreAdded) pose
 * ensuite les marqueurs de restauration. Sauvegarde sans mensurations : on garde les actuelles.
 */
export function settingsForImport(currentSettings, backupSettings, now = Date.now()) {
  const merged = mergeSettings(currentSettings, backupSettings, now)
  if (!backupSettings || typeof backupSettings !== 'object' || !('measurements' in backupSettings)) {
    return { ...merged, measurements: normalizeSettings(currentSettings).measurements }
  }
  return { ...merged, measurements: normalizeMeasurements(backupSettings.measurements) }
}

/**
 * Sauvegarde (lecture-fusion-écriture) : les réglages locaux l'emportent (l'utilisateur vient de
 * les changer), les marqueurs sont unis, et les entrées du cloud non supprimées sont conservées.
 */
export function mergeForSave(local, cloud, now = Date.now()) {
  const localSettings = normalizeSettings(local.settings)
  if (!cloud) {
    const pruned = pruneMarkers(localSettings, now)
    const settings = { ...pruned, measurements: unionMeasurements(pruned, {}, pruned) }
    return { entries: mergeEntries([], local.entries, settings.deletedEntries, settings.restoredEntries), settings }
  }
  const cloudSettings = normalizeSettings(cloud.settings)
  const markers = unionMarkers(localSettings, cloudSettings, now)
  const settings = {
    ...cloudSettings,
    ...localSettings,
    ...markers,
    measurements: unionMeasurements(cloudSettings, localSettings, markers),
    heroCards: mergeHeroCards(cloudSettings.heroCards, localSettings.heroCards),
  }
  const entries = mergeEntries(cloud.entries ?? [], local.entries, settings.deletedEntries, settings.restoredEntries)
  return { entries, settings }
}

/**
 * Chargement : le cloud écrase les réglages locaux, sauf si des changements locaux n'ont pas encore
 * été synchronisés (hasUnsynced) — alors le local l'emporte, comme pour une sauvegarde.
 */
export function mergeForLoad(local, cloud, { hasUnsynced = false, now = Date.now() } = {}) {
  if (hasUnsynced) return mergeForSave(local, cloud, now)
  const settings = mergeSettings(local.settings, cloud?.settings ?? null, now)
  const entries = mergeEntries(cloud?.entries ?? [], local.entries, settings.deletedEntries, settings.restoredEntries)
  return { entries, settings }
}

/**
 * Une pesée par jour : remplace la pesée existante à cette date (id conservé, poids mis à jour,
 * note remplacée si fournie, createdAt = now pour gagner la fusion), sinon ajoute `entry`.
 * Doublons legacy à cette date : la plus récente est gardée, les autres sont retirées.
 */
export function upsertEntryByDate(entries, entry, now = Date.now()) {
  const sameDay = entries.filter((item) => item.date === entry.date)
  if (!sameDay.length) return sortByDateDesc([...entries, entry])
  const kept = sameDay.reduce((best, item) => ((item.createdAt ?? 0) > (best.createdAt ?? 0) ? item : best))
  const note = entry.note?.trim() ? entry.note.trim() : (kept.note ?? '')
  const updated = { ...kept, weight: Number(entry.weight), note, createdAt: now }
  return sortByDateDesc([...entries.filter((item) => item.date !== entry.date), updated])
}

/**
 * Modifie une pesée (poids, note, date) ; createdAt = now. Si la nouvelle date a déjà une pesée,
 * celle-ci est retirée (une pesée par jour). Id inconnu : liste inchangée.
 */
export function editEntryById(entries, id, patch, now = Date.now()) {
  const target = entries.find((item) => item.id === id)
  if (!target) return entries
  const updated = {
    ...target,
    ...(patch.date ? { date: patch.date } : {}),
    ...(patch.weight != null ? { weight: Number(patch.weight) } : {}),
    ...(patch.note != null ? { note: String(patch.note).trim() } : {}),
    createdAt: now,
  }
  const rest = entries.filter((item) => item.id !== id && item.date !== updated.date)
  return sortByDateDesc([...rest, updated])
}
