import { useMemo, useState } from 'react'
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import SegmentedControl from './ui/SegmentedControl'
import { AreaGradient, LastPointDot, TooltipPill } from './charts/ChartKit'
import { AXIS_TICK, CURSOR } from '../utils/chartColors'
import { formatWeight, formatWeightWithUnit } from '../utils/format'
import { DAY_MS, formatTimeTick, isoToTs, niceTicks, timeTicks } from '../utils/chartScale'
import { daysAgoIso } from '../utils/dates'
import usePrefersReducedMotion from '../hooks/usePrefersReducedMotion'

const PERIODS = [
  { value: '7d', label: '7 J', days: 7, caption: 'sur 7 jours' },
  { value: '30d', label: '30 J', days: 30, caption: 'sur 30 jours' },
  { value: '3m', label: '3 M', days: 90, caption: 'sur 3 mois' },
  { value: 'all', label: 'Tout', days: null, caption: 'depuis le début' },
]

const AVG_STROKE = 'rgba(235, 235, 245, 0.42)'
const PLAN_STROKE = 'rgba(255, 192, 138, 0.5)'
const GOAL_STROKE = 'rgba(255, 214, 10, 0.45)'

/** Libellés de l'axe X : le premier ancré à gauche, le dernier à droite (jamais rognés). */
function EdgeTick({ x, y, payload, index, visibleTicksCount, span }) {
  const anchor = index === 0 ? 'start' : index === visibleTicksCount - 1 ? 'end' : 'middle'
  return (
    <text x={x} y={y + 12} textAnchor={anchor} {...AXIS_TICK}>
      {formatTimeTick(payload.value, span)}
    </text>
  )
}

function ToggleChip({ pressed, onClick, swatch, children }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className="press-button group flex min-h-11 items-center focus-visible:outline-none"
    >
      <span
        className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-colors group-focus-visible:outline-2 group-focus-visible:outline-accent ${
          pressed ? 'bg-bg-elevated text-text-primary' : 'text-text-secondary'
        }`}
      >
        <span
          aria-hidden="true"
          className="h-[3px] w-3.5 rounded-full"
          style={{ background: pressed ? swatch : 'var(--color-text-tertiary)', opacity: pressed ? 1 : 0.5 }}
        />
        {children}
      </span>
    </button>
  )
}

/**
 * Évolution du poids, épurée façon Santé : courbe lissée accent + dégradé, dernier point mis en valeur,
 * 2–3 lignes de grille, objectif en filet fin ; tendance (EMA, useChallengeStats) et plan en lignes
 * discrètes activables. `isGood(delta)` colore l'écart selon le sens de l'objectif.
 */
function WeightChart({ data, trend = [], targetWeight, unit = 'kg', plan = null, isGood = () => null }) {
  const reducedMotion = usePrefersReducedMotion()
  const [period, setPeriod] = useState('30d')
  const [showAvg, setShowAvg] = useState(false)
  const [showPlan, setShowPlan] = useState(Boolean(plan))
  const selected = PERIODS.find((item) => item.value === period) ?? PERIODS[1]

  const model = useMemo(() => {
    const cutoff = selected.days ? daysAgoIso(selected.days) : null
    const history = cutoff ? data.filter((entry) => entry.date >= cutoff) : data
    if (!history.length) return null
    const avgByDate = new Map(trend.map((item) => [item.date, Math.round(item.trend * 100) / 100]))
    const byDate = new Map(
      history.map((entry) => [
        entry.date,
        { date: entry.date, ts: isoToTs(entry.date), weight: entry.weight, avg: avgByDate.get(entry.date) ?? null, projection: null },
      ]),
    )
    const first = history[0]
    const last = history.at(-1)
    const firstTs = isoToTs(first.date)
    const lastTs = isoToTs(last.date)

    if (showPlan && plan?.trajectory?.length) {
      const horizon = selected.days ? lastTs + Math.max(7, selected.days / 2) * DAY_MS : Infinity
      for (const point of plan.trajectory) {
        const ts = isoToTs(point.date)
        if (ts < firstTs || ts > horizon) continue
        const existing = byDate.get(point.date)
        if (existing) existing.projection = point.weight
        else byDate.set(point.date, { date: point.date, ts, weight: null, avg: null, projection: point.weight })
      }
    }

    const points = [...byDate.values()].sort((a, b) => a.ts - b.ts)
    const values = points.flatMap((p) => [p.weight, showAvg ? p.avg : null, p.projection]).filter(Number.isFinite)
    let lo = Math.min(...values)
    let hi = Math.max(...values)
    const goalVisible =
      Number.isFinite(targetWeight) && targetWeight >= lo - Math.max(1.5, (hi - lo) * 0.6) && targetWeight <= hi + 1.5
    if (goalVisible) {
      lo = Math.min(lo, targetWeight)
      hi = Math.max(hi, targetWeight)
    }
    const y = niceTicks(lo, hi, 3)
    const endTs = points.at(-1).ts
    const span = endTs - firstTs
    return {
      points,
      y,
      x: { domain: [firstTs, Math.max(endTs, firstTs + DAY_MS)], ticks: timeTicks(firstTs, endTs, span > 3 * DAY_MS ? 3 : 2) },
      span,
      last,
      lastTs,
      delta: last.weight - first.weight,
      goalVisible,
    }
  }, [data, trend, plan, selected, showAvg, showPlan, targetWeight])

  const good = model ? isGood(model.delta) : null
  const deltaTone = good === true ? 'text-good-text' : good === false ? 'text-danger-text' : 'text-text-secondary'
  const deltaLabel = model
    ? `${model.delta > 0 ? '+' : model.delta < 0 ? '−' : ''}${formatWeightWithUnit(Math.abs(model.delta), unit)}`
    : null

  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[34px] font-bold leading-none tracking-[-0.03em] tabular-nums text-text-primary">
            {model ? formatWeight(model.last.weight) : '—'}
            <span className="ml-1 text-[17px] font-semibold tracking-normal text-text-secondary">{unit}</span>
          </p>
          <p className="mt-1.5 text-[13px] font-medium text-text-secondary">
            {model ? (
              <>
                <span className={`font-semibold tabular-nums ${deltaTone}`}>{deltaLabel}</span> {selected.caption}
              </>
            ) : (
              'Aucune pesée sur cette période'
            )}
          </p>
        </div>
      </div>

      <SegmentedControl
        className="mt-4"
        options={PERIODS.map(({ value, label }) => ({ value, label }))}
        value={period}
        onChange={setPeriod}
        ariaLabel="Période du graphique"
      />

      {model ? (
        <div className="mt-3 h-56 w-full select-none" role="img" aria-label={`Courbe du poids ${selected.caption} : ${formatWeightWithUnit(model.last.weight, unit)}, ${deltaLabel}`}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={model.points} margin={{ top: 12, right: 2, left: 2, bottom: 2 }}>
              <defs>
                <AreaGradient id="weightArea" />
              </defs>
              <CartesianGrid horizontal vertical={false} stroke="var(--color-grid)" />
              <XAxis
                dataKey="ts"
                type="number"
                scale="time"
                domain={model.x.domain}
                ticks={model.x.ticks}
                interval={0}
                axisLine={false}
                tickLine={false}
                tick={<EdgeTick span={model.span} />}
                height={22}
              />
              <YAxis
                orientation="right"
                domain={model.y.domain}
                ticks={model.y.ticks}
                axisLine={false}
                tickLine={false}
                tick={AXIS_TICK}
                width={34}
                tickFormatter={(value) => formatWeight(value)}
              />
              <Tooltip
                content={<TooltipPill valueKey="weight" format={(value) => formatWeightWithUnit(value, unit)} />}
                cursor={CURSOR}
                position={{ y: -6 }}
                allowEscapeViewBox={{ x: false, y: true }}
                isAnimationActive={false}
              />
              {model.goalVisible ? (
                <ReferenceLine
                  y={targetWeight}
                  stroke={GOAL_STROKE}
                  strokeWidth={1}
                  label={{
                    value: `Objectif ${formatWeight(targetWeight)}`,
                    position: 'insideBottomLeft',
                    fill: 'var(--color-goal)',
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                />
              ) : null}
              {showPlan && plan ? (
                <Line
                  type="monotone"
                  dataKey="projection"
                  stroke={PLAN_STROKE}
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  strokeDasharray="0.1 5"
                  dot={false}
                  activeDot={false}
                  connectNulls
                  isAnimationActive={!reducedMotion}
                  animationDuration={700}
                />
              ) : null}
              {showAvg ? (
                <Line
                  type="monotone"
                  dataKey="avg"
                  stroke={AVG_STROKE}
                  strokeWidth={1.5}
                  dot={false}
                  activeDot={false}
                  connectNulls
                  isAnimationActive={!reducedMotion}
                  animationDuration={700}
                />
              ) : null}
              <Area
                type="monotone"
                dataKey="weight"
                stroke="var(--color-accent)"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="url(#weightArea)"
                dot={false}
                activeDot={{ r: 5, fill: 'var(--color-accent)', stroke: '#000', strokeWidth: 2 }}
                connectNulls
                isAnimationActive={!reducedMotion}
                animationDuration={700}
                animationEasing="ease-out"
              />
              <ReferenceDot x={model.lastTs} y={model.last.weight} shape={<LastPointDot />} ifOverflow="visible" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="mt-3 flex h-56 items-center justify-center text-[14px] text-text-secondary">
          Pas encore de données pour cette période
        </div>
      )}

      <div className="-mb-2 mt-1 flex flex-wrap items-center gap-1" role="group" aria-label="Courbes secondaires">
        <ToggleChip pressed={showAvg} onClick={() => setShowAvg((value) => !value)} swatch={AVG_STROKE}>
          Tendance
        </ToggleChip>
        {plan ? (
          <ToggleChip pressed={showPlan} onClick={() => setShowPlan((value) => !value)} swatch={PLAN_STROKE}>
            Plan
          </ToggleChip>
        ) : null}
      </div>
    </div>
  )
}

export default WeightChart
