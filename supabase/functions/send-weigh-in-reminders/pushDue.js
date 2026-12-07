// Décision pure « faut-il envoyer le rappel de pesée maintenant ? », partagée entre l'app et
// l'Edge Function send-weigh-in-reminders. Aucune dépendance : ce fichier est copié à l'identique
// dans supabase/functions/send-weigh-in-reminders/pushDue.js (un test vérifie que les deux sont identiques).
// Les règles de jour reprennent src/utils/weighInSchedule.js (isScheduledDay).

const MODES = ['daily', 'weekdays', 'interval']
const DEFAULT_DAYS = [1, 3, 5]
const DEFAULT_TIME = '08:00'
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Rythme normalisé { mode, days, every, time } (mêmes règles que normalizeWeighInSchedule). */
export function normalizePushSchedule(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const mode = MODES.includes(source.mode) ? source.mode : 'daily'
  const days = Array.isArray(source.days)
    ? [...new Set(source.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
    : []
  const every = Number.isFinite(Number(source.every)) ? Math.min(14, Math.max(2, Math.round(Number(source.every)))) : 2
  const time = typeof source.time === 'string' && TIME_RE.test(source.time) ? source.time : DEFAULT_TIME
  return { mode, days: days.length ? days : [...DEFAULT_DAYS], every, time }
}

const dayNumber = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86400000
}

/** Jour de la semaine (0 = dimanche) d'une date 'yyyy-MM-dd', indépendant du fuseau. */
export function weekdayOf(iso) {
  return new Date(dayNumber(iso) * 86400000).getUTCDay()
}

/**
 * Vrai si le rappel doit partir maintenant. Le fuseau est géré par l'appelant : localDate
 * ('yyyy-MM-dd') et localTime ('HH:mm') sont déjà exprimés dans le fuseau de l'utilisateur.
 * - jour de pesée prévu (quotidien ; jours choisis ; intervalle : dernière pesée + every atteint) ;
 * - heure locale ≥ heure du rythme ;
 * - pas encore pesé aujourd'hui ; pas déjà envoyé aujourd'hui (lastSentDate).
 */
export function isReminderDue({ schedule, lastEntryDate = null, hasEntryToday = false, localDate, localTime, lastSentDate = null }) {
  if (typeof localDate !== 'string' || !DATE_RE.test(localDate)) return false
  if (typeof localTime !== 'string' || !TIME_RE.test(localTime)) return false
  const s = normalizePushSchedule(schedule)
  if (hasEntryToday || lastEntryDate === localDate) return false
  if (lastSentDate === localDate) return false
  if (localTime < s.time) return false
  if (s.mode === 'weekdays') return s.days.includes(weekdayOf(localDate))
  if (s.mode === 'interval') {
    if (typeof lastEntryDate !== 'string' || !DATE_RE.test(lastEntryDate)) return true
    return dayNumber(localDate) - dayNumber(lastEntryDate) >= s.every
  }
  return true
}

/** Date et heure locales { localDate: 'yyyy-MM-dd', localTime: 'HH:mm' } de `date` dans le fuseau IANA `timeZone`. */
export function zonedDateTime(date, timeZone) {
  const parts = {}
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  for (const part of formatter.formatToParts(date)) parts[part.type] = part.value
  const hour = parts.hour === '24' ? '00' : parts.hour
  return { localDate: `${parts.year}-${parts.month}-${parts.day}`, localTime: `${hour}:${parts.minute}` }
}
