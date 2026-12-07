import { addWeeks, endOfWeek, format, isMonday, parseISO, startOfWeek } from 'date-fns'
import { resolveChallengeStart } from './challenge'
import { resolveGoalDirection, scheduleAdherence, scheduledDays } from './challengeStats'
import { MEASUREMENT_ZONES, listMeasurements, normalizeMeasurement } from './measurements'

const WEEK = { weekStartsOn: 1 }
const ISO = 'yyyy-MM-dd'
const round2 = (value) => Math.round(value * 100) / 100
const round1 = (value) => Math.round(value * 10) / 10

const toDate = (value) => (typeof value === 'string' ? parseISO(value) : value)

/** Semaine locale lundi → dimanche contenant `date` (Date ou 'yyyy-MM-dd'). */
export function weekBounds(date) {
  const day = toDate(date)
  return { start: format(startOfWeek(day, WEEK), ISO), end: format(endOfWeek(day, WEEK), ISO) }
}

/** Lundi décalé de `n` semaines (calendrier local, insensible aux changements d'heure). */
export function shiftWeek(weekStart, n) {
  return format(addWeeks(parseISO(weekStart), n), ISO)
}

const average = (list) => (list.length ? round2(list.reduce((sum, entry) => sum + entry.weight, 0) / list.length) : null)
const inRange = (date, start, end) => date >= start && date <= end

function toMeasurementList(measurements) {
  if (Array.isArray(measurements)) {
    return measurements
      .map(normalizeMeasurement)
      .filter(Boolean)
      .sort((a, b) => (a.date === b.date ? a.updatedAt - b.updatedAt : a.date < b.date ? -1 : 1))
  }
  return listMeasurements(measurements)
}

/** Variation du dernier relevé de la semaine vs le relevé précédent de chaque zone (somme), ou null. */
function weekMeasurementDelta(measurements, start, end) {
  const list = toMeasurementList(measurements)
  const lastIndex = list.findLastIndex((record) => inRange(record.date, start, end))
  if (lastIndex < 0) return null
  const last = list[lastIndex]
  let total = null
  for (const { key } of MEASUREMENT_ZONES) {
    if (last[key] == null) continue
    const previous = list.slice(0, lastIndex).findLast((record) => record[key] != null && record.date < last.date)
    if (previous) total = round1((total ?? 0) + last[key] - previous[key])
  }
  return total == null ? null : { date: last.date, total }
}

function weekPhoto(photos, start, end) {
  if (!photos) return null
  const list = Array.isArray(photos)
    ? photos.filter((photo) => photo?.date)
    : Object.entries(photos).map(([date, photo]) => ({ ...photo, date }))
  const inWeek = list.filter((photo) => inRange(photo.date, start, end)).sort((a, b) => (a.date < b.date ? 1 : -1))
  return inWeek[0] ?? null
}

/** Pesées prévues honorées d'affilée jusqu'à `to` (aujourd'hui en attente ne casse pas la série). */
function scheduledStreakUntil({ schedule, entries, from, to, now }) {
  if (!from) return 0
  const days = scheduledDays({ schedule, entries, from, to, now })
  let streak = 0
  for (let i = days.length - 1; i >= 0; i -= 1) {
    if (days[i].pending) continue
    if (!days[i].done) break
    streak += 1
  }
  return streak
}

/** Bilan d'une semaine (lundi `weekStart` → dimanche), null-safe. */
export function weeklyReview({ entries = [], settings = {}, photos = null, measurements = null, badges = [], weekStart, now = new Date() }) {
  const start = weekStart
  const end = format(endOfWeek(parseISO(weekStart), WEEK), ISO)
  const prevStart = shiftWeek(weekStart, -1)
  const prevEnd = format(endOfWeek(parseISO(prevStart), WEEK), ISO)

  // Tout est borné au défi en cours (semaine précédente, régularité, série).
  const challengeStart = resolveChallengeStart(settings, entries)?.startDate ?? null
  const inChallenge = (entry) => !challengeStart || entry.date >= challengeStart
  const weekEntries = entries.filter((entry) => inRange(entry.date, start, end))
  const prevEntries = entries.filter((entry) => inRange(entry.date, prevStart, prevEnd) && inChallenge(entry))
  const avg = average(weekEntries)
  const prevAvg = average(prevEntries)
  const deltaAvg = avg != null && prevAvg != null ? round2(avg - prevAvg) : null
  const days = weekEntries.map((entry) => entry.date)

  // Sens de l'objectif : règle unique (challengeStats) ; null sans objectif renseigné.
  const direction = resolveGoalDirection(settings, entries)
  const planPace = settings.weeklyPace ? (direction === 'gain' ? 1 : -1) * Number(settings.weeklyPace) : null
  // Régularité selon le rythme de pesée (pesées prévues de la semaine, bornées au défi et à aujourd'hui).
  const adherence = scheduleAdherence({
    schedule: settings.weighInSchedule,
    entries,
    from: challengeStart && challengeStart > start ? challengeStart : start,
    to: end,
    now,
  })

  return {
    start,
    end,
    avg,
    prevAvg,
    deltaAvg,
    count: weekEntries.length,
    daysLogged: new Set(days).size,
    pace: deltaAvg,
    planPace,
    direction,
    adherence,
    streak: scheduledStreakUntil({ schedule: settings.weighInSchedule, entries, from: challengeStart, to: end, now }),
    photo: weekPhoto(photos, start, end),
    badgesEarned: (badges ?? []).filter((badge) => badge.earned && badge.earnedAt && inRange(badge.earnedAt, start, end)),
    measurementDelta: weekMeasurementDelta(measurements, start, end),
  }
}

/** Le lundi : récap de la semaine écoulée (sauf s'il a été fermé) ; sinon la semaine en cours. */
export function defaultReviewWeek(today, dismissedWeekStart) {
  const day = toDate(today)
  const current = weekBounds(day).start
  if (isMonday(day)) {
    const lastWeek = shiftWeek(current, -1)
    if (dismissedWeekStart !== lastWeek) return { weekStart: lastWeek, isLastWeekRecap: true }
  }
  return { weekStart: current, isLastWeekRecap: false }
}
