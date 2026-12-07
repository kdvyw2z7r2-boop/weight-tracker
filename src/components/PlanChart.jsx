import { useMemo } from 'react'
import { Area, CartesianGrid, ComposedChart, ReferenceDot, ResponsiveContainer, XAxis, YAxis } from 'recharts'
import { AreaGradient, LastPointDot } from './charts/ChartKit'
import { formatWeight } from '../utils/weightPlan'
import { AXIS_TICK } from '../utils/chartColors'
import { formatTimeTick, isoToTs, niceTicks, timeTicks } from '../utils/chartScale'
import usePrefersReducedMotion from '../hooks/usePrefersReducedMotion'

function EdgeTick({ x, y, payload, index, visibleTicksCount, span }) {
  const anchor = index === 0 ? 'start' : index === visibleTicksCount - 1 ? 'end' : 'middle'
  return (
    <text x={x} y={y + 12} textAnchor={anchor} {...AXIS_TICK}>
      {formatTimeTick(payload.value, span)}
    </text>
  )
}

/** Palier : petit anneau discret posé sur la trajectoire. */
function CheckpointRing({ cx, cy }) {
  if (cx == null || cy == null) return null
  return <circle cx={cx} cy={cy} r={3.5} fill="var(--color-bg-elevated)" stroke="var(--color-chart-dot-stroke)" strokeWidth={1.5} />
}

/** Trajectoire du plan : courbe accent + dégradé, paliers en anneaux discrets, arrivée mise en valeur. */
function PlanChart({ plan, unit = 'kg', compact = false }) {
  const reducedMotion = usePrefersReducedMotion()
  const model = useMemo(() => {
    if (!plan?.trajectory?.length) return null
    const points = plan.trajectory.map((point) => ({ ...point, ts: isoToTs(point.date) }))
    const firstTs = points[0].ts
    const lastTs = points.at(-1).ts
    return {
      points,
      y: niceTicks(Math.min(plan.targetWeight, plan.startWeight), Math.max(plan.targetWeight, plan.startWeight), 3),
      span: lastTs - firstTs,
      x: { domain: [firstTs, Math.max(lastTs, firstTs + 86400000)], ticks: timeTicks(firstTs, lastTs, 3) },
      last: points.at(-1),
      checkpoints: plan.checkpoints.map((cp) => ({ ...cp, ts: isoToTs(cp.date) })),
    }
  }, [plan])

  if (!model) {
    return (
      <div className="flex h-52 items-center justify-center text-[14px] text-text-secondary">
        Configurez votre rythme pour voir le plan
      </div>
    )
  }

  return (
    <div className={`${compact ? 'h-48' : 'h-60'} w-full select-none`}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={model.points} margin={{ top: 12, right: 2, left: 2, bottom: 2 }}>
          <defs>
            <AreaGradient id="planArea" />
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
            tickFormatter={(value) => formatWeight(value, unit)}
          />
          <Area
            type="monotone"
            dataKey="weight"
            stroke="var(--color-accent)"
            strokeWidth={2.5}
            fill="url(#planArea)"
            dot={false}
            activeDot={false}
            isAnimationActive={!reducedMotion}
            animationDuration={700}
          />
          {model.checkpoints.map((cp) => (
            <ReferenceDot key={cp.id} x={cp.ts} y={cp.weight} shape={<CheckpointRing />} ifOverflow="visible" />
          ))}
          <ReferenceDot x={model.last.ts} y={model.last.weight} shape={<LastPointDot color="var(--color-goal)" />} ifOverflow="visible" />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

export default PlanChart
