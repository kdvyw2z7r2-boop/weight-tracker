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
import { AreaGradient, LastPointDot, TooltipPill } from './charts/ChartKit'
import { AXIS_TICK, CURSOR } from '../utils/chartColors'
import { formatTimeTick, isoToTs, niceTicks, timeTicks } from '../utils/chartScale'
import usePrefersReducedMotion from '../hooks/usePrefersReducedMotion'

const formatBmi = (value) => Number(value).toFixed(1).replace('.', ',')

function EdgeTick({ x, y, payload, index, visibleTicksCount, span }) {
  const anchor = index === 0 ? 'start' : index === visibleTicksCount - 1 ? 'end' : 'middle'
  return (
    <text x={x} y={y + 12} textAnchor={anchor} {...AXIS_TICK}>
      {formatTimeTick(payload.value, span)}
    </text>
  )
}

/** IMC dans le temps : même grammaire épurée que la courbe de poids, seuil « surpoids » (25) en filet discret. */
function BmiChart({ data, movingAverage = [] }) {
  const reducedMotion = usePrefersReducedMotion()
  const model = useMemo(() => {
    if (!data.length) return null
    const avgByDate = new Map(movingAverage.map((item) => [item.date, item.avg]))
    const points = data.map((entry) => ({ ...entry, ts: isoToTs(entry.date), avg: avgByDate.get(entry.date) ?? null }))
    const values = points.map((p) => p.bmi).filter(Number.isFinite)
    const lo = Math.min(...values)
    const hi = Math.max(...values)
    const showThreshold = 25 >= lo - 1.5 && 25 <= hi + 1.5
    const y = niceTicks(showThreshold ? Math.min(lo, 25) : lo, showThreshold ? Math.max(hi, 25) : hi, 3)
    const firstTs = points[0].ts
    const lastTs = points.at(-1).ts
    return {
      points,
      y,
      showThreshold,
      span: lastTs - firstTs,
      x: { domain: [firstTs, Math.max(lastTs, firstTs + 86400000)], ticks: timeTicks(firstTs, lastTs, 3) },
      last: points.at(-1),
    }
  }, [data, movingAverage])

  if (!model) {
    return (
      <div className="flex h-48 items-center justify-center text-[14px] text-text-secondary">
        Pas encore de données pour cette période
      </div>
    )
  }

  return (
    <div className="h-48 w-full select-none" role="img" aria-label={`Courbe de l'IMC, dernière valeur ${formatBmi(model.last.bmi)}`}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={model.points} margin={{ top: 12, right: 2, left: 2, bottom: 2 }}>
          <defs>
            <AreaGradient id="bmiArea" />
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
            width={30}
            tickFormatter={formatBmi}
          />
          <Tooltip
            content={<TooltipPill valueKey="bmi" format={(value) => `IMC ${formatBmi(value)}`} />}
            cursor={CURSOR}
            position={{ y: -6 }}
            allowEscapeViewBox={{ x: false, y: true }}
            isAnimationActive={false}
          />
          {model.showThreshold ? (
            <ReferenceLine
              y={25}
              stroke="rgba(255, 214, 10, 0.4)"
              label={{ value: 'Surpoids', position: 'insideBottomLeft', fill: 'var(--color-goal)', fontSize: 10, fontWeight: 600 }}
            />
          ) : null}
          <Line
            type="monotone"
            dataKey="avg"
            stroke="rgba(235, 235, 245, 0.32)"
            strokeWidth={1.5}
            dot={false}
            activeDot={false}
            connectNulls
            isAnimationActive={!reducedMotion}
            animationDuration={700}
          />
          <Area
            type="monotone"
            dataKey="bmi"
            stroke="var(--color-accent)"
            strokeWidth={2.5}
            fill="url(#bmiArea)"
            dot={false}
            activeDot={{ r: 5, fill: 'var(--color-accent)', stroke: '#000', strokeWidth: 2 }}
            connectNulls
            isAnimationActive={!reducedMotion}
            animationDuration={700}
            animationEasing="ease-out"
          />
          <ReferenceDot x={model.last.ts} y={model.last.bmi} shape={<LastPointDot />} ifOverflow="visible" />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

export default BmiChart
