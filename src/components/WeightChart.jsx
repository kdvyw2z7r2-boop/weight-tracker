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
import { formatTimeTick } from '../utils/chartScale'
import { buildWeightChartModel, CHART_PERIODS } from '../utils/weightChartModel'
import usePrefersReducedMotion from '../hooks/usePrefersReducedMotion'

const RAW_DOT = 'var(--color-text-secondary)'
const PLAN_STROKE = 'var(--color-plan-soft)'
const GOAL_STROKE = 'var(--color-goal-soft)'

/** Libellés de l'axe X : le premier ancré à gauche, le dernier à droite (jamais rognés). */
function EdgeTick({ x, y, payload, index, visibleTicksCount, span }) {
  const anchor = visibleTicksCount === 1 ? 'middle' : index === 0 ? 'start' : index === visibleTicksCount - 1 ? 'end' : 'middle'
  return (
    <text x={x} y={y + 12} textAnchor={anchor} {...AXIS_TICK}>
      {formatTimeTick(payload.value, span)}
    </text>
  )
}

function RawDot({ cx, cy, payload }) {
  if (cx == null || cy == null || payload?.weight == null) return null
  return <circle cx={cx} cy={cy} r={2.6} fill={RAW_DOT} fillOpacity={0.75} />
}

function LegendItem({ swatch, children }) {
  return (
    <span className="flex items-center gap-1.5">
      {swatch}
      {children}
    </span>
  )
}

/**
 * Évolution : tendance (EMA de useChallengeStats) en trait plein orange, pesées brutes en petits points,
 * bornée aux pesées du défi ; plan en filet discret seulement dans la plage visible ; objectif s'il est proche.
 */
function WeightChart({ trend = [], targetWeight, unit = 'kg', plan = null }) {
  const reducedMotion = usePrefersReducedMotion()
  const [period, setPeriod] = useState('challenge')

  const model = useMemo(
    () => buildWeightChartModel({ series: trend, period, plan, targetWeight }),
    [trend, period, plan, targetWeight],
  )
  const selected = CHART_PERIODS.find((p) => p.value === period)
  const hasPlan = Boolean(model?.points.some((p) => p.plan != null))

  return (
    <div>
      <SegmentedControl
        options={CHART_PERIODS.map(({ value, label }) => ({ value, label }))}
        value={period}
        onChange={setPeriod}
        ariaLabel="Période du graphique"
      />

      {model ? (
        <div
          className="mt-3 h-52 w-full lg:h-80 select-none"
          role="img"
          aria-label={`Courbe de tendance ${selected.caption} : ${formatWeightWithUnit(model.last.trend, unit)}`}
        >
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={model.points} margin={{ top: 12, right: 2, left: 2, bottom: 2 }}>
              <defs>
                <AreaGradient id="trendArea" opacity={0.28} />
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
                content={
                  <TooltipPill
                    valueKey="weight"
                    format={(value) => formatWeightWithUnit(value, unit)}
                    extra={(point) =>
                      point.trend != null ? (
                        <span className="text-[12px] font-semibold tabular-nums text-accent-text">
                          tend. {formatWeight(point.trend)}
                        </span>
                      ) : null
                    }
                  />
                }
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
              {hasPlan ? (
                <Line
                  type="linear"
                  dataKey="plan"
                  stroke={PLAN_STROKE}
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
                strokeLinejoin="round"
                fill="url(#trendArea)"
                dot={false}
                activeDot={false}
                connectNulls
                isAnimationActive={!reducedMotion}
                animationDuration={700}
                animationEasing="ease-out"
              />
              <Line
                dataKey="weight"
                stroke="none"
                dot={<RawDot />}
                activeDot={{ r: 4.5, fill: 'var(--color-text-primary)', stroke: 'var(--color-bg-primary)', strokeWidth: 2 }}
                isAnimationActive={false}
              />
              <ReferenceDot x={model.last.ts} y={model.last.trend} shape={<LastPointDot />} ifOverflow="visible" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="mt-3 flex h-52 items-center justify-center text-[14px] text-text-secondary">
          Aucune pesée sur cette période
        </div>
      )}

      {model ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] font-medium text-text-secondary" aria-hidden="true">
          <LegendItem swatch={<span className="h-[3px] w-4 rounded-full bg-accent" />}>Tendance</LegendItem>
          <LegendItem swatch={<span className="h-1.5 w-1.5 rounded-full bg-text-secondary" />}>Pesées</LegendItem>
          {hasPlan ? (
            <LegendItem swatch={<span className="w-4 border-t-2 border-dotted border-plan opacity-70" />}>Plan</LegendItem>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

export default WeightChart
