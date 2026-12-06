import { formatTooltipDate } from '../../utils/chartScale'

/** Infobulle des graphiques : petite pilule sombre « date · valeur ». */
export function TooltipPill({ active, payload, valueKey, format, extra }) {
  if (!active || !payload?.length) return null
  const point = payload[0]?.payload
  const value = point?.[valueKey]
  if (!point || value == null) return null
  return (
    <div className="pointer-events-none flex items-baseline gap-2 whitespace-nowrap rounded-full bg-bg-elevated px-3 py-1.5 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.9)]">
      <span className="text-[12px] font-medium text-text-secondary first-letter:uppercase">{formatTooltipDate(point.date)}</span>
      <span className="text-[14px] font-bold tabular-nums text-text-primary">{format(value)}</span>
      {extra ? extra(point) : null}
    </div>
  )
}

/** Dernier point mis en valeur : halo doux + pastille accent cerclée de noir. */
export function LastPointDot({ cx, cy, color = 'var(--color-accent)' }) {
  if (cx == null || cy == null) return null
  return (
    <g>
      <circle cx={cx} cy={cy} r={9} fill={color} fillOpacity={0.22} />
      <circle cx={cx} cy={cy} r={4.5} fill={color} stroke="#000" strokeWidth={2} />
    </g>
  )
}

/** Dégradé vertical sous la courbe : accent → transparent. */
export function AreaGradient({ id, color = 'var(--color-accent)', opacity = 0.42 }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor={color} stopOpacity={opacity} />
      <stop offset="70%" stopColor={color} stopOpacity={opacity * 0.18} />
      <stop offset="100%" stopColor={color} stopOpacity={0} />
    </linearGradient>
  )
}
