import { bestScheduleStreak } from './challengeStats'
import { localIsoDate } from './dates'
import { listMeasurements, MEASUREMENT_ZONES, normalizeMeasurement } from './measurements'

/**
 * Rapport du mois (onglet Progrès) : calcul pur à partir des stats du défi (useChallengeStats).
 * Mois = 'yyyy-MM'. Tout est borné au défi en cours et à aujourd'hui.
 */

const DAY_MS = 86400000
const MIN_PACE_SPAN_DAYS = 7
const RECAP_DAYS = 7

const dayNumber = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / DAY_MS
}
const round2 = (value) => Math.round(value * 100) / 100
const round1 = (value) => Math.round(value * 10) / 10

export const monthKeyOf = (iso) => iso.slice(0, 7)

/** Premier et dernier jour d'un mois 'yyyy-MM'. */
export function monthBounds(month) {
  const [y, m] = month.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { first: `${month}-01`, last: `${month}-${String(last).padStart(2, '0')}` }
}

function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

/** Mois du défi, du plus récent au plus ancien (mois courant inclus). [] sans défi. */
export function reportMonths(startDate, now = new Date()) {
  if (!startDate) return []
  const current = monthKeyOf(localIsoDate(now))
  const first = monthKeyOf(startDate)
  if (first > current) return []
  const months = []
  for (let month = current; month >= first; month = shiftMonth(month, -1)) months.push(month)
  return months
}

/** Mois mis en avant : le mois écoulé pendant les 7 premiers jours du mois suivant, sinon le mois en cours. */
export function defaultReportMonth(startDate, now = new Date()) {
  const months = reportMonths(startDate, now)
  if (!months.length) return null
  if (now.getDate() <= RECAP_DAYS && months[1]) return months[1]
  return months[0]
}

const MONTH_NAMES = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

/** « novembre », « avril 2025 » (année seulement si ≠ année en cours). */
export function monthName(month, now = new Date()) {
  const [y, m] = month.split('-').map(Number)
  const name = MONTH_NAMES[m - 1]
  return y === now.getFullYear() ? name : `${name} ${y}`
}

/** « Rapport de novembre », « Rapport d’avril » (élision devant une voyelle). */
export function reportTitle(month, now = new Date()) {
  const name = monthName(month, now)
  return /^[aeiouéâ]/i.test(name) ? `Rapport d’${name}` : `Rapport de ${name}`
}

function toList(measurements) {
  if (!measurements) return []
  if (Array.isArray(measurements)) {
    return measurements
      .map(normalizeMeasurement)
      .filter(Boolean)
      .sort((a, b) => (a.date === b.date ? a.updatedAt - b.updatedAt : a.date < b.date ? -1 : 1))
  }
  return listMeasurements(measurements)
}

/** Écarts de cm par zone sur le mois : dernier relevé du mois vs dernier relevé avant le mois (sinon 1er du mois). */
function measurementDeltas(list, from, to) {
  const zones = []
  for (const { key, label } of MEASUREMENT_ZONES) {
    const points = list.filter((record) => typeof record[key] === 'number' && record.date <= to)
    const inMonth = points.filter((record) => record.date >= from)
    if (!inMonth.length) continue
    const before = points.filter((record) => record.date < from).at(-1)
    const base = before ?? inMonth[0]
    const end = inMonth.at(-1)
    if (base === end) continue
    zones.push({ key, label, delta: round1(end[key] - base[key]) })
  }
  const total = zones.length ? round1(zones.reduce((sum, zone) => sum + zone.delta, 0)) : null
  return { zones, total }
}

/**
 * Rapport d'un mois.
 * - stats : computeChallengeStats (start, trend.series, adherenceIn…).
 * - photos : liste triée [{ date, url, storagePath, weight }] ; badges : computeBadges.
 * -> { month, from, to, isCurrent, hasData, entriesCount, trend { start, end, delta } | null,
 *      min, max (pesées brutes), pacePerWeek | null, measurements { zones, total },
 *      adherence { expected, done }, bestStreak, badges[], photoPair { before, after } | null }
 */
export function computeMonthlyReport({ month, stats, settings = {}, measurements = null, photos = [], badges = [], now = new Date() }) {
  const today = localIsoDate(now)
  const bounds = monthBounds(month)
  const challengeStart = stats?.start?.date ?? null
  const from = challengeStart && challengeStart > bounds.first ? challengeStart : bounds.first
  const to = bounds.last < today ? bounds.last : today
  const isCurrent = monthKeyOf(today) === month
  const empty = {
    month,
    from,
    to,
    isCurrent,
    hasData: false,
    entriesCount: 0,
    trend: null,
    min: null,
    max: null,
    pacePerWeek: null,
    measurements: { zones: [], total: null },
    adherence: { expected: 0, done: 0 },
    bestStreak: 0,
    badges: [],
    photoPair: null,
  }
  if (!challengeStart || from > to) return empty

  const series = stats.trend?.series ?? []
  const inMonth = series.filter((point) => point.date >= from && point.date <= to)
  const previous = series.filter((point) => point.date < from).at(-1) ?? null

  let trend = null
  let pacePerWeek = null
  if (inMonth.length) {
    const startPoint = previous ?? inMonth[0]
    const endPoint = inMonth.at(-1)
    trend = {
      start: round2(startPoint.trend),
      end: round2(endPoint.trend),
      delta: round2(endPoint.trend - startPoint.trend),
    }
    const span = dayNumber(endPoint.date) - dayNumber(startPoint.date)
    if (span >= MIN_PACE_SPAN_DAYS) pacePerWeek = round2(((endPoint.trend - startPoint.trend) / span) * 7)
  }

  const weights = inMonth.map((point) => point.weight)
  const adherence = stats.adherenceIn ? stats.adherenceIn(from, to) : { expected: 0, done: 0 }
  const bestStreak = bestScheduleStreak({
    schedule: settings?.weighInSchedule,
    entries: stats.entriesInChallenge ?? [],
    from,
    to,
    now,
  })

  const monthPhotos = (photos ?? []).filter((photo) => photo?.date >= from && photo.date <= to)
  const photoPair = monthPhotos.length >= 2 ? { before: monthPhotos[0], after: monthPhotos.at(-1) } : null

  const monthBadges = (badges ?? []).filter((badge) => badge.earned && badge.earnedAt >= from && badge.earnedAt <= to)

  const cm = measurementDeltas(toList(measurements), from, to)

  return {
    ...empty,
    hasData: inMonth.length > 0 || cm.zones.length > 0 || monthPhotos.length > 0,
    entriesCount: inMonth.length,
    trend,
    min: weights.length ? Math.min(...weights) : null,
    max: weights.length ? Math.max(...weights) : null,
    pacePerWeek,
    measurements: cm,
    adherence,
    bestStreak,
    badges: monthBadges,
    photoPair,
  }
}
