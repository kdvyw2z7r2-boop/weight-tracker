import { addMonths, endOfMonth, format, getDaysInMonth, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { dedupeAsc, scheduleAdherence, scheduledDays } from './challengeStats'
import { localIsoDate } from './dates'
import { formatWeightWithUnit } from './format'
import { formatDateCompact } from './locale'
import { weekBounds } from './weeklyReview'

/** Journal : liste par semaine et calendrier de régularité. Fonctions pures. */

const round2 = (value) => Math.round(value * 100) / 100
const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1)

/** Écart affiché arrondi à 0,1 : « −0,4 kg », « +0,3 kg », « 0,0 kg » (neutre) ; '' si inconnu. */
export function formatEntryDelta(delta, unit = 'kg') {
  if (delta == null || !Number.isFinite(delta)) return ''
  const rounded = Math.round(delta * 10) / 10
  if (rounded === 0) return formatWeightWithUnit(0, unit)
  return `${rounded < 0 ? '−' : '+'}${formatWeightWithUnit(Math.abs(rounded), unit)}`
}

/** Vrai si l'écart s'affiche « 0,0 » (toujours neutre). */
export const isZeroDelta = (delta) => delta != null && Math.round(delta * 10) === 0

/** « Lun. 7 décembre » (année si différente de l'année courante). */
export function entryDayLabel(iso, now = new Date()) {
  const date = parseISO(iso)
  const pattern = date.getFullYear() === now.getFullYear() ? 'EEE d MMMM' : 'EEE d MMMM yyyy'
  return capitalize(format(date, pattern, { locale: fr }))
}

/**
 * Pesées (une par jour, ordre décroissant) groupées par semaine lundi → dimanche :
 * [{ weekStart, label: 'Semaine du 30 nov.', avg, count, items }].
 * items : { type: 'entry', entry, delta (vs pesée précédente, tous mois confondus), beforeChallenge }
 * et { type: 'challenge-start', date } placé sous la première pesée du défi.
 */
export function groupEntriesByWeek(entriesDesc, { challengeStart = null } = {}) {
  // Doublons du même jour : la plus récente (createdAt), comme les stats.
  const list = dedupeAsc(entriesDesc).reverse()
  if (!list.length) return []
  const weeks = []
  let current = null
  let markerPlaced = false

  const ensureWeek = (date) => {
    const { start } = weekBounds(date)
    if (!current || current.weekStart !== start) {
      current = { weekStart: start, label: `Semaine du ${format(parseISO(start), 'd MMM', { locale: fr })}`, items: [], weights: [] }
      weeks.push(current)
    }
    return current
  }

  list.forEach((entry, index) => {
    const beforeChallenge = Boolean(challengeStart && entry.date < challengeStart)
    if (challengeStart && !markerPlaced && beforeChallenge) {
      // Marqueur à la fin de la semaine de la pesée la plus ancienne du défi.
      const week = current ?? ensureWeek(challengeStart)
      week.items.push({ type: 'challenge-start', date: challengeStart })
      markerPlaced = true
    }
    const week = ensureWeek(entry.date)
    const previous = list[index + 1]
    week.items.push({
      type: 'entry',
      entry,
      delta: previous ? round2(Number(entry.weight) - Number(previous.weight)) : null,
      beforeChallenge,
    })
    week.weights.push(Number(entry.weight))
  })

  if (challengeStart && !markerPlaced && list.at(-1).date >= challengeStart) {
    current.items.push({ type: 'challenge-start', date: challengeStart })
  }

  return weeks.map(({ weights, ...week }) => ({
    ...week,
    count: weights.length,
    avg: round2(weights.reduce((sum, w) => sum + w, 0) / weights.length),
  }))
}

/**
 * Suppression annulable : `pending` = Map id → createdAt de la version supprimée. Une pesée
 * ré-enregistrée le même jour (même id, createdAt neuf) n'est plus masquée.
 */
const isPendingVersion = (pending, entry) =>
  pending.has(entry.id) && (pending.get(entry.id) == null || pending.get(entry.id) === entry.createdAt)

export function hideByPending(entries, pending) {
  if (!pending?.size) return entries
  return entries.filter((entry) => !isPendingVersion(pending, entry))
}

/** Ids à supprimer réellement à l'échéance : pas ceux dont la pesée a été ré-enregistrée entre-temps. */
export function stillPendingIds(ids, pending, entries) {
  const byId = new Map((entries ?? []).map((entry) => [entry.id, entry]))
  return ids.filter((id) => {
    const entry = byId.get(id)
    return !entry || !pending?.has(id) || isPendingVersion(pending, entry)
  })
}

/** Pesée existante à cette date (autre que celle en cours de modification), sinon null. */
export function sameDayEntry(entries, date, excludeId = null) {
  if (!date) return null
  const sameDay = dedupeAsc((entries ?? []).filter((entry) => entry.date === date && entry.id !== excludeId))
  return sameDay.at(-1) ?? null
}

/** « Remplacera la pesée du 4 déc. (80,0 kg) ». */
export function replaceHint(entry, unit = 'kg', now = new Date()) {
  return `Remplacera la pesée du ${formatDateCompact(entry.date, now)} (${formatWeightWithUnit(entry.weight, unit)})`
}

/** « Décembre 2026 ». */
export function monthTitle(monthKey) {
  return capitalize(format(parseISO(`${monthKey}-01`), 'MMMM yyyy', { locale: fr }))
}

/** 'yyyy-MM' décalé de n mois. */
export function shiftMonth(monthKey, n) {
  return format(addMonths(parseISO(`${monthKey}-01`), n), 'yyyy-MM')
}

/** Mois navigables : du début du défi (sinon 1ʳᵉ pesée) au mois courant. */
export function monthNavBounds({ challengeStart = null, firstEntryDate = null, now = new Date() }) {
  const max = localIsoDate(now).slice(0, 7)
  const from = challengeStart ?? firstEntryDate
  const min = from ? from.slice(0, 7) : max
  return { min: min > max ? max : min, max }
}

/**
 * Grille du mois (semaines lundi → dimanche, null hors du mois) :
 * cellule { date, day, weighed, entryId, photo, missed (prévu passé non pesé, dans le défi),
 * pending (aujourd'hui prévu, pas encore pesé), isToday, future, outside (avant le défi) }.
 * adherence { expected, done } : pesées prévues du mois dans le défi (aujourd'hui en attente exclu).
 */
export function buildMonthCalendar({ month, entries = [], schedule, photoDates = [], challengeStart = null, now = new Date() }) {
  const first = parseISO(`${month}-01`)
  const monthStart = `${month}-01`
  const monthEnd = format(endOfMonth(first), 'yyyy-MM-dd')
  const todayIso = localIsoDate(now)
  const byDate = new Map((entries ?? []).map((entry) => [entry.date, entry]))
  const photos = new Set(photoDates ?? [])

  const from = challengeStart && challengeStart > monthStart ? challengeStart : monthStart
  const inChallenge = !challengeStart || challengeStart <= monthEnd
  const scheduled = inChallenge ? scheduledDays({ schedule, entries, from, to: monthEnd, now }) : []
  const missed = new Set(scheduled.filter((d) => !d.done && !d.pending).map((d) => d.date))
  const pending = new Set(scheduled.filter((d) => d.pending).map((d) => d.date))
  const adherence = inChallenge ? scheduleAdherence({ schedule, entries, from, to: monthEnd, now }) : { expected: 0, done: 0 }

  const offset = (first.getDay() + 6) % 7 // lundi = 0
  const cells = Array.from({ length: offset }, () => null)
  for (let day = 1; day <= getDaysInMonth(first); day += 1) {
    const date = `${month}-${String(day).padStart(2, '0')}`
    const entry = byDate.get(date)
    cells.push({
      date,
      day,
      weighed: Boolean(entry),
      entryId: entry?.id ?? null,
      photo: photos.has(date),
      missed: missed.has(date),
      pending: pending.has(date),
      isToday: date === todayIso,
      future: date > todayIso,
      outside: Boolean(challengeStart && date < challengeStart),
    })
  }
  while (cells.length % 7) cells.push(null)
  const weeks = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return { month, title: monthTitle(month), weeks, adherence }
}
