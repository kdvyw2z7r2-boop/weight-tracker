import { resolveChallengeStart } from './challenge'
import { localIsoDate } from './dates'
import { listMeasurements, measurementProgress } from './measurements'
import { getBmi } from './stats'
import { defaultSettings } from './syncMerge'
import { convertWeightValue } from './units'
import { isScheduledDay, normalizeWeighInSchedule } from './weighInSchedule'

/**
 * Statistiques du défi en cours : source unique pour tous les écrans (départ, tendance, rythme,
 * objectif, date estimée, régularité). Tout est calculé sur les pesées depuis `challengeStartDate`.
 */

export const TREND_TAU_DAYS = 7
const PACE_WINDOWS = [14, 28]
const PACE_MIN_POINTS = 3
const PACE_MIN_SPAN_DAYS = 7
const ETA_MIN_ENTRIES = 5
const ETA_MIN_SPAN_DAYS = 10
const ETA_MAX_DAYS = 3 * 365
const NEUTRAL_EPSILON = 0.05
const DAY_MS = 86400000

// Jours entiers (calcul UTC : insensible au changement d'heure).
const dayNumber = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / DAY_MS
}
const isoFromDayNumber = (n) => {
  const d = new Date(n * DAY_MS)
  return localIsoDate(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
}
const parseIso = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const round2 = (value) => Math.round(value * 100) / 100

/** Tolérance du maintien (unité de l'utilisateur). */
const maintainTolerance = (unit) => (unit === 'lbs' ? 1 : 0.5)

/**
 * Le profil (taille, objectif) a-t-il été renseigné par l'utilisateur ? Drapeau `profileSetAt`,
 * sinon (utilisateurs existants) : plan défini ou valeur différente du défaut. Un rythme de pesée
 * personnalisé ne dit rien de la taille ni de l'objectif : il ne compte pas.
 */
export function isProfileSet(settings) {
  if (!settings) return false
  if (settings.profileSetAt != null) return true
  if (settings.weeklyPace != null || settings.planStartDate) return true
  const defaultTarget =
    settings.unit === 'lbs' ? convertWeightValue(defaultSettings.targetWeight, 'lbs') : defaultSettings.targetWeight
  return settings.height !== defaultSettings.height || Number(settings.targetWeight) !== defaultTarget
}

/** 'loss' | 'gain' | 'maintain' selon le départ et l'objectif ; null si l'un manque. */
export function goalDirection(startWeight, target, unit = 'kg') {
  if (!Number.isFinite(startWeight) || !Number.isFinite(target)) return null
  if (Math.abs(target - startWeight) <= maintainTolerance(unit)) return 'maintain'
  return target < startWeight ? 'loss' : 'gain'
}

/** Un écart va-t-il dans le bon sens ? true / false, null si neutre (≈ 0, maintien ou sans objectif). */
export function isGoodChange(delta, direction) {
  if (delta == null || !Number.isFinite(delta) || Math.abs(delta) < NEUTRAL_EPSILON) return null
  if (direction === 'loss') return delta < 0
  if (direction === 'gain') return delta > 0
  return null
}

/** Sens de l'objectif depuis les réglages (null si l'objectif n'a jamais été renseigné). */
export function resolveGoalDirection(settings, entries) {
  if (!isProfileSet(settings)) return null
  const start = resolveChallengeStart(settings, entries ?? [])
  return goalDirection(start ? Number(start.startWeight) : null, Number(settings?.targetWeight), settings?.unit)
}

/** Une pesée par jour (doublons legacy : la plus récente gagne), ordre chronologique. */
export function dedupeAsc(entries) {
  const byDate = new Map()
  for (const entry of entries ?? []) {
    if (!entry?.date || !Number.isFinite(Number(entry.weight))) continue
    const existing = byDate.get(entry.date)
    if (!existing || (entry.createdAt ?? 0) >= (existing.createdAt ?? 0)) byDate.set(entry.date, entry)
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

/**
 * Tendance « poids réel » : moyenne mobile exponentielle pondérée par le temps,
 * trend_i = trend_{i-1} + (1 − e^(−Δj/τ)) · (poids_i − trend_{i-1}), initialisée au premier poids.
 * `entriesAsc` : une pesée par jour, ordre chronologique. Renvoie [{ date, weight, trend }].
 */
export function computeTrend(entriesAsc, tau = TREND_TAU_DAYS) {
  const series = []
  let previous = null
  for (const entry of entriesAsc ?? []) {
    const weight = Number(entry.weight)
    let trend = weight
    if (previous) {
      const gap = Math.max(0, dayNumber(entry.date) - dayNumber(previous.date))
      trend = previous.trend + (1 - Math.exp(-gap / tau)) * (weight - previous.trend)
    }
    previous = { date: entry.date, trend }
    series.push({ date: entry.date, weight, trend })
  }
  return series
}

/** Pente (unité/jour) par moindres carrés, null si indéfinie. */
function slope(points) {
  const n = points.length
  if (n < 2) return null
  const meanX = points.reduce((s, p) => s + p.x, 0) / n
  const meanY = points.reduce((s, p) => s + p.y, 0) / n
  const sxx = points.reduce((s, p) => s + (p.x - meanX) ** 2, 0)
  if (sxx === 0) return null
  return points.reduce((s, p) => s + (p.x - meanX) * (p.y - meanY), 0) / sxx
}

/** Rythme = pente de la tendance sur 14 jours (28 si trop peu de points), null si < 3 points ou < 7 jours. */
function computePace(series) {
  if (!series.length) return null
  const lastDay = dayNumber(series.at(-1).date)
  for (const windowDays of PACE_WINDOWS) {
    const points = series
      .filter((point) => lastDay - dayNumber(point.date) <= windowDays)
      .map((point) => ({ x: dayNumber(point.date), y: point.trend }))
    if (points.length < PACE_MIN_POINTS) continue
    if (points.at(-1).x - points[0].x < PACE_MIN_SPAN_DAYS) continue
    const perDay = slope(points)
    if (perDay == null) continue
    return { perWeek: round2(perDay * 7), perDay, windowDays, points: points.length }
  }
  return null
}

/**
 * Jours de pesée prévus dans [from, to] (bornés à aujourd'hui) : [{ date, done, pending }].
 * Jours fixes / quotidien : chaque jour prévu, honoré s'il a une pesée. Intervalle : échéance comptée
 * depuis la dernière pesée ; une échéance manquée compte une fois, la pesée en retard suivante compte.
 * `pending` : aujourd'hui, prévu et pas encore pesé (ni fait ni manqué).
 */
export function scheduledDays({ schedule, entries = [], from, to, now = new Date() }) {
  const s = normalizeWeighInSchedule(schedule)
  const todayIso = localIsoDate(now)
  const end = !to || to > todayIso ? todayIso : to
  if (!from || from > end) return []
  const weighed = new Set((entries ?? []).map((entry) => entry?.date).filter(Boolean))
  const result = []
  const first = dayNumber(from)
  const last = dayNumber(end)

  if (s.mode === 'interval') {
    const before = [...weighed].filter((date) => date < from).sort().at(-1)
    let due = before ? Math.max(first, dayNumber(before) + s.every) : first
    let overdue = before ? dayNumber(before) + s.every < first : false
    for (let day = first; day <= last; day += 1) {
      const iso = isoFromDayNumber(day)
      if (weighed.has(iso)) {
        if (day >= due || overdue) result.push({ date: iso, done: true, pending: false })
        due = day + s.every
        overdue = false
      } else if (day === due) {
        if (iso === todayIso) result.push({ date: iso, done: false, pending: true })
        else {
          result.push({ date: iso, done: false, pending: false })
          overdue = true
          due = day + s.every
        }
      }
    }
    return result
  }

  for (let day = first; day <= last; day += 1) {
    const iso = isoFromDayNumber(day)
    if (!isScheduledDay(s, parseIso(iso))) continue
    const done = weighed.has(iso)
    result.push({ date: iso, done, pending: !done && iso === todayIso })
  }
  return result
}

/** Régularité sur une période : { expected, done } (aujourd'hui en attente non compté). */
export function scheduleAdherence(options) {
  const days = scheduledDays(options).filter((day) => !day.pending)
  return { expected: days.length, done: days.filter((day) => day.done).length }
}

/** Série en pesées prévues honorées d'affilée jusqu'à aujourd'hui (aujourd'hui en attente ne la casse pas). */
export function scheduleStreak({ schedule, entries, from, now = new Date() }) {
  const days = scheduledDays({ schedule, entries, from, to: localIsoDate(now), now })
  let streak = 0
  for (let i = days.length - 1; i >= 0; i -= 1) {
    if (days[i].pending) continue
    if (!days[i].done) break
    streak += 1
  }
  return streak
}

/** Meilleure série de pesées prévues honorées sur la période. */
export function bestScheduleStreak(options) {
  let best = 0
  let run = 0
  for (const day of scheduledDays(options)) {
    if (day.pending) continue
    run = day.done ? run + 1 : 0
    best = Math.max(best, run)
  }
  return best
}

function photoDatesSince(photosByDate, from) {
  if (!photosByDate) return []
  const dates = Array.isArray(photosByDate) ? photosByDate.map((photo) => photo?.date) : Object.keys(photosByDate)
  return [...new Set(dates.filter((date) => date && (!from || date >= from)))].sort()
}

function computeEta({ goal, current, trendValue, pace, entriesInChallenge }) {
  if (!goal || !Number.isFinite(goal.target)) return { date: null, reason: 'no-goal' }
  if (goal.reached) return { date: null, reason: 'reached' }
  if (goal.direction === 'maintain') return { date: null, reason: 'maintain' }
  const span = entriesInChallenge.length
    ? dayNumber(entriesInChallenge.at(-1).date) - dayNumber(entriesInChallenge[0].date)
    : 0
  if (entriesInChallenge.length < ETA_MIN_ENTRIES || span < ETA_MIN_SPAN_DAYS || !pace || trendValue == null) {
    return { date: null, reason: 'not-enough-data' }
  }
  const gap = goal.target - trendValue
  if (pace.perDay === 0 || Math.sign(gap) !== Math.sign(pace.perDay)) return { date: null, reason: 'wrong-direction' }
  const days = Math.ceil(gap / pace.perDay)
  if (days > ETA_MAX_DAYS) return { date: null, reason: 'too-far' }
  return { date: isoFromDayNumber(dayNumber(current.date) + Math.max(1, days)), reason: 'ok' }
}

/**
 * Stats du défi en cours.
 * - start { date, weight } : ancre du défi (resolveChallengeStart).
 * - current { date, weight, isToday, daysAgo } : dernière pesée.
 * - goal { target, direction, reached } | null (objectif jamais renseigné).
 * - trend { value, series[{ date, weight, trend }] } ; hasTrend : ≥ 2 pesées dans le défi.
 * - pace { perWeek (unité de l'utilisateur/sem.), perDay, windowDays, points } | null.
 * - deltaFromStart { trend, raw } ; progressPct 0–100 | null ; eta { date, reason }.
 * - adherence { expected, done } depuis le départ ; adherenceIn(from, to) ; streak ; bestStreak ; bestStreakIn(from, to).
 * - isGood(delta) : true / false / null selon la direction de l'objectif.
 */
export function computeChallengeStats({ entries = [], settings = {}, photosByDate = null, measurements = null, now = new Date() } = {}) {
  const unit = settings?.unit === 'lbs' ? 'lbs' : 'kg'
  const todayIso = localIsoDate(now)
  const all = dedupeAsc(entries)
  const profileComplete = isProfileSet(settings)

  const resolved = resolveChallengeStart(settings, all)
  const start = resolved ? { date: resolved.startDate, weight: Number(resolved.startWeight) } : null
  const entriesInChallenge = start ? all.filter((entry) => entry.date >= start.date) : []

  const latest = all.at(-1) ?? null
  const current = latest
    ? {
        date: latest.date,
        weight: Number(latest.weight),
        isToday: latest.date === todayIso,
        daysAgo: Math.max(0, dayNumber(todayIso) - dayNumber(latest.date)),
      }
    : null

  const series = computeTrend(entriesInChallenge)
  const trendValue = series.at(-1)?.trend ?? null
  const pace = computePace(series)
  const reference = trendValue ?? current?.weight ?? null

  const target = Number(settings?.targetWeight)
  let goal = null
  if (profileComplete && Number.isFinite(target)) {
    const direction = goalDirection(start?.weight ?? null, target, unit)
    let reached = false
    if (current && direction === 'loss') reached = current.weight <= target
    else if (current && direction === 'gain') reached = current.weight >= target
    else if (current && direction === 'maintain') reached = Math.abs(current.weight - target) <= maintainTolerance(unit)
    goal = { target, direction, reached }
  }

  let progressPct = null
  if (goal && start && reference != null && (goal.direction === 'loss' || goal.direction === 'gain')) {
    const raw = goal.reached ? 100 : ((reference - start.weight) / (goal.target - start.weight)) * 100
    progressPct = Math.round(Math.max(0, Math.min(100, raw)))
  }

  const deltaFromStart = {
    trend: start && trendValue != null ? round2(trendValue - start.weight) : null,
    raw: start && current ? round2(current.weight - start.weight) : null,
  }

  const eta = goal
    ? computeEta({ goal, current, trendValue, pace, entriesInChallenge })
    : { date: null, reason: entriesInChallenge.length ? 'no-goal' : 'not-enough-data' }

  const schedule = settings?.weighInSchedule
  const from = start?.date ?? null
  const adherenceIn = (rangeFrom, rangeTo) =>
    scheduleAdherence({ schedule, entries: all, from: from && rangeFrom < from ? from : rangeFrom, to: rangeTo, now })
  const adherence = from ? adherenceIn(from, todayIso) : { expected: 0, done: 0 }
  const streak = from ? scheduleStreak({ schedule, entries: all, from, now }) : 0
  // Même jeu de pesées et même borne de départ que adherenceIn (rapport du mois cohérent).
  const bestStreakIn = (rangeFrom, rangeTo) =>
    bestScheduleStreak({ schedule, entries: all, from: from && rangeFrom < from ? from : rangeFrom, to: rangeTo, now })
  const bestStreak = from ? bestStreakIn(from, todayIso) : 0

  const direction = goal?.direction ?? null
  const height = Number(settings?.height)
  const bmi = profileComplete && current && height > 0 ? getBmi(current.weight, height, unit) : null

  return {
    unit,
    profileComplete,
    start,
    current,
    goal,
    entriesInChallenge,
    trend: { value: trendValue, series },
    hasTrend: entriesInChallenge.length >= 2,
    pace,
    deltaFromStart,
    progressPct,
    eta,
    adherence,
    adherenceIn,
    bestStreakIn,
    streak,
    bestStreak,
    bmi,
    photoDates: photoDatesSince(photosByDate, from),
    measurementProgress: measurements
      ? measurementProgress(
          Array.isArray(measurements) ? measurements : listMeasurements(measurements),
          settings?.challengeStartDate ?? null,
        )
      : null,
    isGood: (delta) => isGoodChange(delta, direction),
  }
}
