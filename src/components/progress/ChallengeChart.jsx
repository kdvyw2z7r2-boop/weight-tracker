import { useMemo } from 'react'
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
import { AreaGradient, LastPointDot, TooltipPill } from '../charts/ChartKit'
import { AXIS_TICK, CURSOR } from '../../utils/chartColors'
import { DAY_MS, formatTimeTick, isoToTs, niceTicks, timeTicks } from '../../utils/chartScale'
import { formatWeight, formatWeightWithUnit } from '../../utils/format'
import { localIsoDate } from '../../utils/dates'
import { expectedWeightAt } from '../../utils/weightPlan'
import usePrefersReducedMotion from '../../hooks/usePrefersReducedMotion'

const RAW_DOT = 'var(--color-chart-dot)'
const PLAN_STROKE = 'var(--color-plan)'
const GOAL_STROKE = 'var(--color-goal-soft)'

function EdgeTick({ x, y, payload, index, visibleTicksCount, span }) {
  const anchor = index === 0 ? 'start' : index === visibleTicksCount - 1 ? 'end' : 'middle'
  return (
    <text x={x} y={y + 12} textAnchor={anchor} {...AXIS_TICK}>
      {formatTimeTick(payload.value, span)}
    </text>
  )
}

function RawDot({ cx, cy, payload }) {
  if (cx == null || cy == null || payload?.weight == null) return null
  return <circle cx={cx} cy={cy} r={2.5} fill={RAW_DOT} />
}

function LegendItem({ swatch, dashed = false, dot = false, children }) {
  return (
    <span className="flex items-center gap-1.5 text-[12px] font-medium text-text-secondary">
      {dot ? (
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full" style={{ background: swatch }} />
      ) : (
        <span
          aria-hidden="true"
          className="h-0 w-4"
          style={{ borderTop: `2px ${dashed ? 'dashed' : 'solid'} ${swatch}` }}
        />
      )}
      {children}
    </span>
  )
}

/**
 * Poids du défi : tendance (trait plein accent), pesées brutes (points discrets), plan (pointillé)
 * et projection jusqu'à la date estimée (pointillé accent). Axe borné au défi (départ → aujourd'hui
 * ou date estimée).
 */
function ChallengeChart({ stats, plan = null, today }) {
  const reducedMotion = usePrefersReducedMotion()
  const unit = stats.unit
  const target = stats.goal?.target ?? null

  const model = useMemo(() => {
    const series = stats.trend.series
    if (!series.length || !stats.start) return null
    const byTs = new Map()
    const at = (iso) => {
      const ts = isoToTs(iso)
      if (!byTs.has(ts)) byTs.set(ts, { ts, date: iso, weight: null, trend: null, plan: null, projection: null })
      return byTs.get(ts)
    }
    for (const point of series) {
      const row = at(point.date)
      row.weight = point.weight
      row.trend = Math.round(point.trend * 100) / 100
    }
    const startTs = isoToTs(stats.start.date)
    const last = series.at(-1)
    const lastTs = isoToTs(last.date)
    const todayTs = isoToTs(today)
    const etaIso = stats.eta?.date ?? null

    // Futur visible borné (≈ autant que le passé, 14 j min.) : les pesées restent lisibles même
    // quand la date estimée est lointaine ; la projection est alors coupée au bord du graphique.
    const horizonTs = lastTs + Math.max(14 * DAY_MS, lastTs - startTs)
    let endTs = Math.max(lastTs, todayTs)
    if (etaIso) endTs = Math.max(endTs, Math.min(isoToTs(etaIso), horizonTs))
    else if (plan) endTs = Math.max(endTs, lastTs + Math.max(7, (lastTs - startTs) / DAY_MS / 3) * DAY_MS)

    let projectionReachesGoal = false
    if (etaIso && target != null) {
      const etaTs = isoToTs(etaIso)
      at(last.date).projection = Math.round(last.trend * 100) / 100
      if (etaTs <= endTs) {
        at(etaIso).projection = target
        projectionReachesGoal = true
      } else {
        const ratio = (endTs - lastTs) / (etaTs - lastTs)
        at(localIsoDate(new Date(endTs))).projection = Math.round((last.trend + (target - last.trend) * ratio) * 100) / 100
      }
    }

    if (plan) {
      const planStartTs = isoToTs(plan.startDate)
      for (const point of plan.trajectory) {
        const ts = isoToTs(point.date)
        if (ts < startTs || ts > endTs) continue
        at(point.date).plan = point.weight
      }
      // Bornes du plan visibles : départ (s'il est dans le défi) et coupe à la fin de l'axe.
      if (endTs < isoToTs(plan.endDate) && endTs >= planStartTs) {
        const cut = at(localIsoDate(new Date(endTs)))
        cut.plan = Math.round(expectedWeightAt(plan, cut.date) * 100) / 100
      }
    }

    const points = [...byTs.values()].sort((a, b) => a.ts - b.ts)
    const values = points.flatMap((p) => [p.weight, p.trend, p.plan, p.projection]).filter(Number.isFinite)
    let lo = Math.min(...values)
    let hi = Math.max(...values)
    const goalVisible = target != null && target >= lo - Math.max(1.5, (hi - lo) * 0.6) && target <= hi + Math.max(1.5, (hi - lo) * 0.6)
    if (goalVisible) {
      lo = Math.min(lo, target)
      hi = Math.max(hi, target)
    }
    const span = endTs - startTs
    return {
      points,
      y: niceTicks(lo, hi, 3),
      x: {
        domain: [startTs, Math.max(endTs, startTs + DAY_MS)],
        ticks: timeTicks(startTs, Math.max(endTs, startTs + DAY_MS), span > 3 * DAY_MS ? 3 : 2),
      },
      span,
      last: { ts: lastTs, value: last.trend },
      goalVisible,
      hasProjection: Boolean(etaIso && target != null),
      etaDot: projectionReachesGoal ? { ts: isoToTs(etaIso), value: target } : null,
      hasPlan: points.some((p) => p.plan != null),
    }
  }, [stats, plan, target, today])

  if (!model) {
    return (
      <div className="flex h-48 items-center justify-center px-6 text-center text-[14px] text-text-secondary">
        Ta courbe apparaîtra dès ta première pesée.
      </div>
    )
  }

  const single = stats.entriesInChallenge.length < 2
  const ariaLabel = single
    ? `Une pesée depuis le départ : ${formatWeightWithUnit(stats.current?.weight, unit)}`
    : `Tendance du poids depuis le départ : ${formatWeightWithUnit(model.last.value, unit)}`

  return (
    <div>
      <div className="h-52 w-full select-none lg:h-80" role="img" aria-label={ariaLabel}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={model.points} margin={{ top: 12, right: 2, left: 2, bottom: 2 }}>
            <defs>
              <AreaGradient id="challengeArea" />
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
              width={38}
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
                y={target}
                stroke={GOAL_STROKE}
                strokeWidth={1}
                label={{
                  value: `Objectif ${formatWeight(target)}`,
                  position: 'insideBottomLeft',
                  fill: 'var(--color-goal)',
                  fontSize: 10,
                  fontWeight: 600,
                }}
              />
            ) : null}
            {model.hasPlan ? (
              <Line
                type="linear"
                dataKey="plan"
                stroke={PLAN_STROKE}
                strokeOpacity={0.6}
                strokeWidth={1.5}
                strokeDasharray="4 4"
                dot={false}
                activeDot={false}
                connectNulls
                isAnimationActive={false}
              />
            ) : null}
            {model.hasProjection ? (
              <Line
                type="linear"
                dataKey="projection"
                stroke="var(--color-accent)"
                strokeOpacity={0.7}
                strokeWidth={1.5}
                strokeLinecap="round"
                strokeDasharray="0.1 5"
                dot={false}
                activeDot={false}
                connectNulls
                isAnimationActive={false}
              />
            ) : null}
            <Area
              type="monotone"
              dataKey="trend"
              stroke="var(--color-accent)"
              strokeWidth={2.5}
              strokeLinecap="round"
              fill="url(#challengeArea)"
              dot={false}
              activeDot={false}
              connectNulls
              isAnimationActive={!reducedMotion}
              animationDuration={700}
            />
            <Line
              dataKey="weight"
              stroke="none"
              dot={<RawDot />}
              activeDot={{ r: 4, fill: 'var(--color-text-primary)', stroke: 'var(--color-bg-primary)', strokeWidth: 2 }}
              isAnimationActive={false}
            />
            {model.etaDot ? (
              <ReferenceDot
                x={model.etaDot.ts}
                y={model.etaDot.value}
                shape={<LastPointDot color="var(--color-goal)" />}
                ifOverflow="visible"
              />
            ) : null}
            <ReferenceDot x={model.last.ts} y={model.last.value} shape={<LastPointDot />} ifOverflow="visible" />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <LegendItem swatch="var(--color-accent)">Tendance</LegendItem>
        <LegendItem swatch={RAW_DOT} dot>
          Pesées
        </LegendItem>
        {model.hasPlan ? (
          <LegendItem swatch={PLAN_STROKE} dashed>
            Plan
          </LegendItem>
        ) : null}
        {model.hasProjection ? (
          <LegendItem swatch="var(--color-accent)" dashed>
            Projection
          </LegendItem>
        ) : null}
      </div>
    </div>
  )
}

export default ChallengeChart
