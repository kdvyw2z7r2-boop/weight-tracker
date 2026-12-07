import GlassCard from '../ui/GlassCard'
import { bmiCategory, bmiPercent, bmiThresholds, bmiZoneLayout, formatBmi } from '../../utils/bmiGauge'

const ZONES = bmiZoneLayout()
const THRESHOLDS = bmiThresholds()

/**
 * IMC en une ligne : valeur + catégorie, jauge 15–40 aux zones exactes, seuils 18,5 · 25 · 30 sous
 * leurs frontières. Sans taille renseignée : invitation à la saisir.
 */
function BmiRow({ bmi, profileComplete, onOpenSettings }) {
  if (!profileComplete) {
    return (
      <GlassCard as="section" aria-label="IMC" className="flex items-center justify-between gap-3 px-5 py-3">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-text-primary">IMC</p>
          <p className="text-[13px] text-text-secondary">Renseigne ta taille pour le calculer.</p>
        </div>
        {onOpenSettings ? (
          <button
            type="button"
            onClick={onOpenSettings}
            className="press-button -mr-2 min-h-11 shrink-0 px-2 text-[15px] font-semibold text-accent-text"
          >
            Renseigner
          </button>
        ) : null}
      </GlassCard>
    )
  }
  if (bmi == null) return null

  const category = bmiCategory(bmi)
  const marker = bmiPercent(bmi)
  return (
    <GlassCard as="section" aria-label={`IMC ${formatBmi(bmi)}, ${category.label}`} className="px-5 py-4">
      <div className="flex items-center gap-4">
        <div className="w-[88px] shrink-0">
          <p className="text-[13px] font-semibold text-text-secondary">IMC</p>
          <p className="text-[22px] font-bold leading-tight tabular-nums text-text-primary">{formatBmi(bmi)}</p>
          <p className={`text-[13px] font-semibold ${category.textClass}`}>{category.label}</p>
        </div>
        <div className="relative min-w-0 flex-1 pt-3" aria-hidden="true">
          <span
            className="absolute top-0 h-0 w-0 -translate-x-1/2 border-x-[6px] border-t-[8px] border-x-transparent border-t-text-primary"
            style={{ left: `${marker}%` }}
          />
          <div className="relative h-2 overflow-hidden rounded-full">
            {ZONES.map((zone) => (
              <span
                key={zone.key}
                className="absolute inset-y-0 opacity-80"
                style={{ left: `${zone.leftPercent}%`, width: `${zone.widthPercent}%`, backgroundColor: zone.color }}
              />
            ))}
            {THRESHOLDS.map((threshold) => (
              <span
                key={threshold.value}
                className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-bg-card"
                style={{ left: `${threshold.percent}%` }}
              />
            ))}
          </div>
          <div className="relative mt-1.5 h-4 text-[11px] tabular-nums text-text-secondary">
            {THRESHOLDS.map((threshold) => (
              <span key={threshold.value} className="absolute -translate-x-1/2" style={{ left: `${threshold.percent}%` }}>
                {threshold.label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </GlassCard>
  )
}

export default BmiRow
