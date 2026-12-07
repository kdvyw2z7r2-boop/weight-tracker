import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns'
import { formatPace } from './format'
import { KG_TO_LBS } from './units'

export { formatPace, formatWeight } from './format'

export const PACE_MIN = 0.1
export const PACE_MAX = 0.9
export const PACE_RECOMMENDED_MIN = 0.25
export const PACE_RECOMMENDED_MAX = 0.6
export const DEFAULT_WEEKLY_PACE = 0.4

export function toIsoDate(date) {
  return format(date, 'yyyy-MM-dd')
}

export function toChartLabel(isoDate) {
  if (!isoDate) return ''
  const [year, month, day] = isoDate.split('-')
  return `${day}/${month}/${year.slice(2)}`
}

export function resolvePlanAnchor(settings, entries) {
  if (settings.planStartDate && settings.planStartWeight != null) {
    return {
      startDate: settings.planStartDate,
      startWeight: settings.planStartWeight,
    }
  }

  const latest = entries?.[0]
  if (!latest) return null

  return {
    startDate: latest.date,
    startWeight: latest.weight,
  }
}

// Pace bounds are defined in kg/week; the planner shows them in the user's unit.
export function getPaceRange(unit = 'kg') {
  const factor = unit === 'lbs' ? KG_TO_LBS : 1
  const scale = (value) => Math.round(value * factor * 100) / 100
  return {
    min: scale(PACE_MIN),
    max: scale(PACE_MAX),
    recommendedMin: scale(PACE_RECOMMENDED_MIN),
    recommendedMax: scale(PACE_RECOMMENDED_MAX),
    step: unit === 'lbs' ? 0.02 : 0.05,
    defaultPace: scale(DEFAULT_WEEKLY_PACE),
  }
}

/**
 * Plan linéaire de `startWeight` à `targetWeight` au rythme `weeklyPace` (valeur absolue, unité/sem.),
 * en perte comme en prise de poids. `direction` : 'loss' | 'gain'. `totalLoss` (historique) = départ − cible.
 */
export function computeWeightPlan({ startWeight, targetWeight, weeklyPace, startDate }) {
  if (!startWeight || !targetWeight || !weeklyPace || !startDate) return null

  const totalChange = targetWeight - startWeight
  if (Math.abs(totalChange) < 1e-9 || weeklyPace <= 0) return null
  const direction = totalChange < 0 ? 'loss' : 'gain'

  const totalWeeks = Math.abs(totalChange) / weeklyPace
  const totalDays = Math.ceil(totalWeeks * 7)
  const start = parseISO(startDate)
  const endDate = addDays(start, totalDays)
  const endDateIso = toIsoDate(endDate)

  const checkpointCount = Math.min(3, Math.max(1, Math.round(totalWeeks / 6)))
  const checkpoints = Array.from({ length: checkpointCount }, (_, index) => {
    const fraction = (index + 1) / (checkpointCount + 1)
    const weight = Number((startWeight + totalChange * fraction).toFixed(1))
    const days = Math.round(totalDays * fraction)
    const date = toIsoDate(addDays(start, days))
    return { id: index + 1, weight, date, days, fraction, label: toChartLabel(date) }
  })

  const trajectory = buildTrajectory({ startWeight, targetWeight, startDate, endDateIso, checkpoints })

  return {
    startWeight,
    targetWeight,
    weeklyPace,
    startDate,
    endDate: endDateIso,
    direction,
    totalChange,
    totalWeeks,
    totalDays,
    totalLoss: startWeight - targetWeight,
    checkpoints,
    trajectory,
  }
}

/** Rythme signé : « −0,45 kg/sem. », « +0,30 lbs/sem. », « 0,00 kg/sem. » ; « — » si inconnu. */
export function formatSignedPace(perWeek, unit = 'kg') {
  if (perWeek == null || !Number.isFinite(perWeek)) return '—'
  const rounded = Math.round(perWeek * 100) / 100
  const sign = rounded < 0 ? '−' : rounded > 0 ? '+' : ''
  return `${sign}${formatPace(Math.abs(rounded), unit)}`
}

/** Poids prévu par le plan à une date (linéaire, borné au départ / à l'objectif). */
export function expectedWeightAt(plan, isoDate) {
  if (!plan || !isoDate) return null
  const days = differenceInCalendarDays(parseISO(isoDate), parseISO(plan.startDate))
  const ratio = Math.min(1, Math.max(0, days / Math.max(1, plan.totalDays)))
  return plan.startWeight + (plan.targetWeight - plan.startWeight) * ratio
}

/** Tolérance « dans les temps » (unité de l'utilisateur). */
const onTrackTolerance = (unit) => (unit === 'lbs' ? 0.7 : 0.3)

/**
 * Où en est-on par rapport au plan ? Compare la tendance (poids réel) au poids prévu aujourd'hui.
 * -> { status: 'ahead' | 'on-track' | 'behind', gap (unité, > 0 = d'avance), expected,
 *      targetPerWeek (signé), measuredPerWeek (signé | null) } ; null sans plan ou sans tendance.
 */
export function planStatus({ plan, trendValue, pace = null, unit = 'kg', today }) {
  if (!plan || !Number.isFinite(trendValue) || !today) return null
  if (today < plan.startDate) return null
  const expected = expectedWeightAt(plan, today)
  const sign = plan.direction === 'gain' ? 1 : -1
  const gap = (trendValue - expected) * sign
  const tolerance = onTrackTolerance(unit)
  const status = gap > tolerance ? 'ahead' : gap < -tolerance ? 'behind' : 'on-track'
  return {
    status,
    gap: Math.round(gap * 100) / 100,
    expected: Math.round(expected * 100) / 100,
    targetPerWeek: sign * plan.weeklyPace,
    measuredPerWeek: pace?.perWeek ?? null,
  }
}

/**
 * Prochain palier par date (aujourd'hui compris) et s'il est déjà atteint par `weight`
 * (dans le sens du plan). -> { checkpoint, reached } | null si tous les paliers sont passés.
 */
export function nextMilestone(plan, weight, today) {
  if (!plan?.checkpoints?.length || !today) return null
  const checkpoint = plan.checkpoints.find((cp) => cp.date >= today)
  if (!checkpoint) return null
  const reached =
    Number.isFinite(weight) && (plan.direction === 'gain' ? weight >= checkpoint.weight : weight <= checkpoint.weight)
  return { checkpoint, reached }
}

function buildTrajectory({ startWeight, targetWeight, startDate, endDateIso, checkpoints }) {
  const milestones = [
    { date: startDate, weight: startWeight, type: 'start' },
    ...checkpoints.map((cp) => ({ date: cp.date, weight: cp.weight, type: 'checkpoint' })),
    { date: endDateIso, weight: targetWeight, type: 'goal' },
  ]

  const points = []
  for (let i = 0; i < milestones.length - 1; i += 1) {
    const from = milestones[i]
    const to = milestones[i + 1]
    const segmentDays = Math.max(1, differenceInCalendarDays(parseISO(to.date), parseISO(from.date)))
    const steps = Math.min(12, Math.max(4, Math.round(segmentDays / 7)))
    for (let step = 0; step <= steps; step += 1) {
      const ratio = step / steps
      const date = toIsoDate(addDays(parseISO(from.date), Math.round(segmentDays * ratio)))
      const weight = Number((from.weight + (to.weight - from.weight) * ratio).toFixed(2))
      points.push({
        date,
        weight,
        label: toChartLabel(date),
      })
    }
  }

  milestones.forEach((milestone) => {
    if (!points.some((point) => point.date === milestone.date)) {
      points.push({
        date: milestone.date,
        weight: milestone.weight,
        label: toChartLabel(milestone.date),
      })
    }
  })

  const seen = new Set()
  return points
    .filter((point) => {
      if (seen.has(point.date)) return false
      seen.add(point.date)
      return true
    })
    .sort((a, b) => (a.date > b.date ? 1 : -1))
}

export function getNextCheckpoint(plan, referenceDate = new Date()) {
  if (!plan?.checkpoints?.length) return null
  const ref = toIsoDate(referenceDate)
  return plan.checkpoints.find((cp) => cp.date >= ref) ?? plan.checkpoints.at(-1)
}

export function computeWeeklyRates(entries, plan) {
  if (!plan) return []

  const start = parseISO(plan.startDate)
  const weeks = []
  let weekStart = start

  while (weekStart <= parseISO(plan.endDate)) {
    const weekEnd = addDays(weekStart, 6)
    const weekEndIso = toIsoDate(weekEnd)
    const weekStartIso = toIsoDate(weekStart)

    const entriesInWeek = entries.filter((entry) => entry.date >= weekStartIso && entry.date <= weekEndIso)
    const latestInWeek = entriesInWeek[0]

    const daysFromStart = differenceInCalendarDays(weekStart, start)
    const expectedWeight = Number(
      (plan.startWeight + (plan.direction === 'gain' ? 1 : -1) * (daysFromStart / 7) * plan.weeklyPace).toFixed(1),
    )

    weeks.push({
      weekStart: weekStartIso,
      weekEnd: weekEndIso,
      label: `${weekStartIso.slice(8, 10)}/${weekStartIso.slice(5, 7)} – ${weekEndIso.slice(8, 10)}/${weekEndIso.slice(5, 7)}/${weekEndIso.slice(2, 4)}`,
      actualWeight: latestInWeek?.weight ?? null,
      expectedWeight,
      rate: null,
    })

    weekStart = addDays(weekStart, 7)
    if (weeks.length >= 20) break
  }

  for (let i = 1; i < weeks.length; i += 1) {
    const prev = weeks[i - 1]
    const curr = weeks[i]
    if (prev.actualWeight != null && curr.actualWeight != null) {
      curr.rate = Number((prev.actualWeight - curr.actualWeight).toFixed(2))
    }
  }

  return weeks
}
