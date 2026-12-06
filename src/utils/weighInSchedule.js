import { format } from 'date-fns'
import { fr } from 'date-fns/locale'
import { localIsoDate } from './dates'

export const WEIGH_IN_MODES = ['daily', 'weekdays', 'interval']
/** Jours au format Date#getDay() (0 = dimanche), affichés lundi en premier. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]
export const DEFAULT_WEEKDAYS = [1, 3, 5]
export const INTERVAL_MIN = 2
export const INTERVAL_MAX = 14
const DEFAULT_TIME = '08:00'
const MAX_SCAN_DAYS = 400

const isTime = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)

/**
 * Rythme de pesée normalisé (toujours complet, JSON stable) : { mode, days, every, time }.
 * `days` : jours Date#getDay() (0 = dimanche), triés, sans doublon ; vide → défaut lun/mer/ven.
 * `every` : 2–14 jours. `time` : 'HH:mm', à défaut l'ancienne heure de rappel, sinon 08:00.
 */
export function normalizeWeighInSchedule(raw, fallbackTime) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const mode = WEIGH_IN_MODES.includes(source.mode) ? source.mode : 'daily'
  const days = Array.isArray(source.days)
    ? [...new Set(source.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
    : []
  const every = Number.isFinite(Number(source.every))
    ? Math.min(INTERVAL_MAX, Math.max(INTERVAL_MIN, Math.round(Number(source.every))))
    : INTERVAL_MIN
  const time = isTime(source.time) ? source.time : isTime(fallbackTime) ? fallbackTime : DEFAULT_TIME
  return { mode, days: days.length ? days : [...DEFAULT_WEEKDAYS], every, time }
}

const parseIso = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const addDays = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n)
const dayDiff = (a, b) => Math.round((parseIso(localIsoDate(a)) - parseIso(localIsoDate(b))) / 86400000)

function lastEntryDate(entries, todayIso) {
  let last = null
  for (const entry of entries ?? []) {
    if (entry?.date && entry.date <= todayIso && (!last || entry.date > last)) last = entry.date
  }
  return last
}

/** Vrai si `date` est un jour de pesée (intervalle : à partir de l'échéance comptée depuis la dernière pesée). */
export function isScheduledDay(schedule, date, lastDate = null) {
  const s = normalizeWeighInSchedule(schedule)
  if (s.mode === 'weekdays') return s.days.includes(date.getDay())
  if (s.mode === 'interval') return !lastDate || dayDiff(date, parseIso(lastDate)) >= s.every
  return true
}

/** Premier jour de pesée strictement après `from` (règle jours/quotidien ; intervalle géré à part). */
function nextScheduledAfter(s, from) {
  for (let i = 1; i <= MAX_SCAN_DAYS; i++) {
    const day = addDays(from, i)
    if (isScheduledDay(s, day)) return day
  }
  return addDays(from, 1)
}

/**
 * Prochaine pesée prévue :
 * { date: 'yyyy-MM-dd', time, isToday, isDone, isOverdue, overdueDays, nextDate }.
 * L'échéance est le premier jour prévu après la dernière pesée (intervalle : dernière + every).
 * isDone : déjà pesé aujourd'hui alors qu'une pesée était due (nextDate = la suivante).
 * isOverdue : l'échéance est passée sans pesée (date = échéance manquée).
 */
export function nextWeighIn({ schedule, entries = [], now = new Date() }) {
  const s = normalizeWeighInSchedule(schedule)
  const today = parseIso(localIsoDate(now))
  const todayIso = localIsoDate(today)
  const last = lastEntryDate(entries, todayIso)
  const base = { time: s.time, isToday: false, isDone: false, isOverdue: false, overdueDays: 0, nextDate: null }

  if (last === todayIso) {
    const following = s.mode === 'interval' ? addDays(today, s.every) : nextScheduledAfter(s, today)
    const dueToday = s.mode === 'interval' || isScheduledDay(s, today)
    if (dueToday) return { ...base, date: todayIso, isToday: true, isDone: true, nextDate: localIsoDate(following) }
    return { ...base, date: localIsoDate(following) }
  }

  let due
  if (!last) {
    due = isScheduledDay(s, today) || s.mode === 'interval' ? today : nextScheduledAfter(s, today)
  } else if (s.mode === 'interval') {
    due = addDays(parseIso(last), s.every)
  } else {
    due = nextScheduledAfter(s, parseIso(last))
  }

  const diff = dayDiff(today, due)
  if (diff > 0) return { ...base, date: localIsoDate(due), isOverdue: true, overdueDays: diff }
  return { ...base, date: localIsoDate(due), isToday: diff === 0 }
}

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1)

/** Libellé court d'une date de pesée : « Aujourd'hui », « Demain », « Lundi 8 déc. ». */
export function formatWeighInDay(iso, now = new Date()) {
  const diff = dayDiff(parseIso(iso), now)
  if (diff === 0) return 'Aujourd’hui'
  if (diff === 1) return 'Demain'
  return capitalize(format(parseIso(iso), 'EEEE d MMM', { locale: fr }))
}

/** Titre + sous-titre de la carte « Prochaine pesée ». */
export function describeNextWeighIn(next, now = new Date()) {
  if (next.isOverdue) {
    return {
      title: `En retard depuis ${next.overdueDays} jour${next.overdueDays > 1 ? 's' : ''}`,
      subtitle: `Prévue ${formatWeighInDay(next.date, now).toLowerCase()} · ${next.time}`,
      tone: 'overdue',
    }
  }
  if (next.isDone) {
    return {
      title: 'Pesée du jour faite',
      subtitle: `Prochaine : ${formatWeighInDay(next.nextDate, now)} · ${next.time}`,
      tone: 'done',
    }
  }
  return { title: `${formatWeighInDay(next.date, now)} · ${next.time}`, subtitle: null, tone: next.isToday ? 'today' : 'later' }
}

/** Résumé du rythme : « Tous les jours », « Lun, mer, ven », « Tous les 3 jours ». */
export function describeSchedule(schedule) {
  const s = normalizeWeighInSchedule(schedule)
  if (s.mode === 'interval') return `Tous les ${s.every} jours`
  if (s.mode === 'weekdays') {
    if (s.days.length === 7) return 'Tous les jours'
    const names = WEEK_ORDER.filter((d) => s.days.includes(d)).map((d) =>
      format(new Date(2024, 0, 7 + d), 'EEE', { locale: fr }).replace('.', ''),
    )
    return capitalize(names.join(', '))
  }
  return 'Tous les jours'
}
