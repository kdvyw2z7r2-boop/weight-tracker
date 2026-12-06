import { format } from 'date-fns'
import { fr } from 'date-fns/locale'

const DAY_MS = 86400000

/** 'yyyy-MM-dd' → horodatage à minuit local (axe temporel des graphiques). */
export function isoToTs(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).getTime()
}

/**
 * Graduations « rondes » (pas de 1, 2, 2,5 ou 5 × 10^n) couvrant [min, max] en ~`count` repères :
 * peu de lignes de grille, valeurs lisibles. Plage minimale de 1 pour une série plate.
 */
export function niceTicks(min, max, count = 3) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { domain: [0, 1], ticks: [] }
  let lo = Math.min(min, max)
  let hi = Math.max(min, max)
  if (hi - lo < 1) {
    const mid = (hi + lo) / 2
    lo = mid - 0.5
    hi = mid + 0.5
  }
  const rawStep = (hi - lo) / Math.max(1, count - 1)
  const magnitude = 10 ** Math.floor(Math.log10(rawStep))
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * magnitude).find((s) => s >= rawStep - 1e-9)
  const start = Math.floor(lo / step + 1e-9) * step
  const end = Math.ceil(hi / step - 1e-9) * step
  const ticks = []
  for (let value = start; value <= end + step / 2; value += step) ticks.push(Math.round(value * 100) / 100)
  return { domain: [ticks[0], ticks[ticks.length - 1]], ticks }
}

/** `count` repères temporels régulièrement espacés entre deux horodatages (bornes incluses), arrondis au jour. */
export function timeTicks(startTs, endTs, count = 4) {
  if (!Number.isFinite(startTs) || !Number.isFinite(endTs)) return []
  if (endTs <= startTs || count < 2) return [startTs]
  const step = (endTs - startTs) / (count - 1)
  return Array.from({ length: count }, (_, index) => {
    const raw = new Date(startTs + step * index)
    return new Date(raw.getFullYear(), raw.getMonth(), raw.getDate() + (raw.getHours() >= 12 ? 1 : 0)).getTime()
  })
}

/** Libellé d'axe : « 6 déc. » sur une courte période, « déc. 26 » au-delà de ~4 mois. */
export function formatTimeTick(ts, spanMs) {
  return format(new Date(ts), spanMs > 120 * DAY_MS ? 'MMM yy' : 'd MMM', { locale: fr })
}

/** Date d'infobulle : « sam. 6 déc. ». */
export function formatTooltipDate(iso) {
  return format(new Date(isoToTs(iso)), 'EEE d MMM', { locale: fr })
}

export { DAY_MS }
