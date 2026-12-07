import { DAY_MS, isoToTs, niceTicks, timeTicks } from './chartScale'
import { daysAgoIso } from './dates'

/** Modèle du graphique d'accueil : tendance + pesées brutes, borné au défi, plan dans la plage visible. */

export const CHART_PERIODS = [
  { value: '7d', label: '7 J', days: 7, caption: 'sur 7 jours' },
  { value: '30d', label: '30 J', days: 30, caption: 'sur 30 jours' },
  { value: '3m', label: '3 M', days: 90, caption: 'sur 3 mois' },
  { value: 'challenge', label: 'Défi', days: null, caption: 'depuis le début du défi' },
]

const round2 = (value) => Math.round(value * 100) / 100

/** Valeur du plan à un instant (interpolation linéaire), null hors de la trajectoire. */
export function planValueAt(trajectory, ts) {
  if (!trajectory?.length) return null
  const points = trajectory.map((p) => ({ ts: isoToTs(p.date), weight: Number(p.weight) })).sort((a, b) => a.ts - b.ts)
  if (ts < points[0].ts || ts > points.at(-1).ts) return null
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i]
    const b = points[i + 1]
    if (ts >= a.ts && ts <= b.ts) {
      if (b.ts === a.ts) return a.weight
      return a.weight + ((ts - a.ts) / (b.ts - a.ts)) * (b.weight - a.weight)
    }
  }
  return null
}

/**
 * `series` : tendance du défi [{ date, weight, trend }] (ordre chronologique).
 * Renvoie null sans pesée dans la période, sinon
 * { points[{ date, ts, weight, trend, plan }], x { domain, ticks }, y { domain, ticks }, span, last, goalVisible }.
 */
export function buildWeightChartModel({ series = [], period = 'challenge', plan = null, targetWeight = null, now = new Date() }) {
  const selected = CHART_PERIODS.find((p) => p.value === period) ?? CHART_PERIODS.at(-1)
  const cutoff = selected.days ? daysAgoIso(selected.days, now) : null
  const visible = cutoff ? series.filter((p) => p.date >= cutoff) : series
  if (!visible.length) return null

  const firstTs = isoToTs(visible[0].date)
  const lastTs = isoToTs(visible.at(-1).date)
  const byDate = new Map(
    visible.map((p) => [
      p.date,
      { date: p.date, ts: isoToTs(p.date), weight: Number(p.weight), trend: round2(p.trend), plan: null },
    ]),
  )

  // Plan : seulement dans la plage des pesées visibles (interpolé aux bornes).
  const trajectory = plan?.trajectory ?? []
  if (trajectory.length && lastTs > firstTs) {
    const setPlan = (date, ts, value) => {
      if (value == null) return
      const existing = byDate.get(date)
      if (existing) existing.plan = round2(value)
      else byDate.set(date, { date, ts, weight: null, trend: null, plan: round2(value) })
    }
    setPlan(visible[0].date, firstTs, planValueAt(trajectory, firstTs))
    for (const point of trajectory) {
      const ts = isoToTs(point.date)
      if (ts > firstTs && ts < lastTs) setPlan(point.date, ts, Number(point.weight))
    }
    setPlan(visible.at(-1).date, lastTs, planValueAt(trajectory, lastTs))
  }

  const points = [...byDate.values()].sort((a, b) => a.ts - b.ts)
  const values = points.flatMap((p) => [p.weight, p.trend, p.plan]).filter(Number.isFinite)
  let lo = Math.min(...values)
  let hi = Math.max(...values)
  const goalVisible =
    Number.isFinite(targetWeight) && targetWeight >= lo - Math.max(1.5, (hi - lo) * 0.6) && targetWeight <= hi + 1.5
  if (goalVisible) {
    lo = Math.min(lo, targetWeight)
    hi = Math.max(hi, targetWeight)
  }
  const span = lastTs - firstTs
  const last = byDate.get(visible.at(-1).date)
  return {
    period: selected,
    points,
    x: {
      domain: span > 0 ? [firstTs, lastTs] : [firstTs - DAY_MS, lastTs + DAY_MS],
      ticks: span > 0 ? timeTicks(firstTs, lastTs, span > 3 * DAY_MS ? 3 : 2) : [firstTs],
    },
    y: niceTicks(lo, hi, 3),
    span,
    last,
    goalVisible,
  }
}
