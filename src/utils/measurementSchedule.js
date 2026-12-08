import { format } from 'date-fns'
import { fr } from 'date-fns/locale'
import { localIsoDate } from './dates'

export const MEASUREMENT_INTERVALS = [1, 2, 4]
const DEFAULT_SCHEDULE = { everyWeeks: 2, weekday: 1, enabled: true }
/** Marge : l'échéance peut tomber jusqu'à 3 jours avant « dernier + everyWeeks », pour s'aligner sur le jour choisi. */
const SLACK_DAYS = 3

/** Rythme des mensurations normalisé (JSON stable) : { everyWeeks: 1|2|4, weekday: 0–6, enabled }. */
export function normalizeMeasurementSchedule(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const everyWeeks = Number(source.everyWeeks)
  const weekday = Number(source.weekday)
  return {
    everyWeeks: MEASUREMENT_INTERVALS.includes(everyWeeks) ? everyWeeks : DEFAULT_SCHEDULE.everyWeeks,
    weekday: Number.isInteger(weekday) && weekday >= 0 && weekday <= 6 ? weekday : DEFAULT_SCHEDULE.weekday,
    enabled: typeof source.enabled === 'boolean' ? source.enabled : DEFAULT_SCHEDULE.enabled,
  }
}

const parseIso = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const addDays = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n)
const dayDiff = (a, b) => Math.round((a - b) / 86400000)
const onOrAfterWeekday = (date, weekday) => addDays(date, (weekday - date.getDay() + 7) % 7)

/**
 * Prochain relevé : { date, status: 'upcoming'|'due'|'overdue'|'done', daysLate, daysUntil, lastDate }, ou null si désactivé.
 * Échéance = premier `weekday` à partir de (dernier relevé du défi + everyWeeks×7 − 3 j). Sans relevé : premier
 * `weekday` à partir du début du défi, ou aujourd'hui s'il est passé. 'done' : relevé aujourd'hui (date = la suivante).
 */
export function nextMeasurement({ schedule, measurements = [], challengeStartDate = null, today = new Date() }) {
  const s = normalizeMeasurementSchedule(schedule)
  if (!s.enabled) return null
  const todayIso = typeof today === 'string' ? today : localIsoDate(today)
  const todayDate = parseIso(todayIso)

  let lastDate = null
  for (const record of measurements ?? []) {
    const date = record?.date
    if (!date || date > todayIso || (challengeStartDate && date < challengeStartDate)) continue
    if (!lastDate || date > lastDate) lastDate = date
  }

  const fromLast = (iso) => onOrAfterWeekday(addDays(parseIso(iso), s.everyWeeks * 7 - SLACK_DAYS), s.weekday)

  if (lastDate === todayIso) {
    const due = fromLast(todayIso)
    return { date: localIsoDate(due), status: 'done', daysLate: 0, daysUntil: dayDiff(due, todayDate), lastDate }
  }

  let due
  if (lastDate) {
    due = fromLast(lastDate)
  } else {
    const start = challengeStartDate && challengeStartDate > todayIso ? parseIso(challengeStartDate) : null
    due = start ? onOrAfterWeekday(start, s.weekday) : todayDate
  }

  const diff = dayDiff(todayDate, due)
  const status = diff > 0 ? 'overdue' : diff === 0 ? 'due' : 'upcoming'
  return { date: localIsoDate(due), status, daysLate: Math.max(0, diff), daysUntil: Math.max(0, -diff), lastDate }
}

/** Libellé court de l'échéance (carte Progrès) : « lun. 21 déc. », « Aujourd’hui », « En retard ». */
export function describeNextMeasurement(next) {
  if (next.status === 'overdue') return 'En retard'
  if (next.status === 'due') return 'Aujourd’hui'
  return format(parseIso(next.date), 'EEE d MMM', { locale: fr })
}

/** Texte du rappel dans l'app (accueil). */
export function measurementReminderText(next) {
  if (next.status === 'overdue') return `Mensurations en retard de ${next.daysLate} jour${next.daysLate > 1 ? 's' : ''}`
  return 'Mensurations aujourd’hui'
}
