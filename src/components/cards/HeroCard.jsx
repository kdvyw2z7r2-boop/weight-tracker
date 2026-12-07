import CardEmblem from './CardEmblem'
import { formatCardNumber } from '../../utils/heroCards'
import { formatDateCompact } from '../../utils/locale'

const STAGES = 6

/** Silhouette générique (buste et cape), dessinée pour l'app. */
function Figure({ line, tone, rim }) {
  const cape =
    line === 'bat'
      ? 'M60 50C47 50 40 60 37 74L22 160H98L83 74C80 60 73 50 60 50Z'
      : 'M60 52C49 52 42 60 40 72L33 160H87L80 72C78 60 71 52 60 52Z'
  const head =
    line === 'bat'
      ? 'M49 48C49 38 53 31 54 24L57 33H63L66 24C67 31 71 38 71 48C71 56 66 61 60 61C54 61 49 56 49 48Z'
      : 'M48.5 45C48.5 35 53.5 29 60 29C66.5 29 71.5 35 71.5 45C71.5 54 66 60.5 60 60.5C54 60.5 48.5 54 48.5 45Z'
  return (
    <g>
      <path d={cape} fill={tone} stroke={rim} strokeWidth="0.8" strokeOpacity="0.5" />
      <path d={head} fill={tone} stroke={rim} strokeWidth="0.8" strokeOpacity="0.6" />
    </g>
  )
}

/** Illustration générique tant que l'utilisateur n'a pas choisi d'image : fond, décor et silhouette. */
function PlaceholderArt({ line, stage, locked }) {
  const glow = locked ? 0 : 0.25 + stage * 0.09
  const figure = locked ? 'var(--color-hero-locked)' : 'var(--deep)'
  const rim = locked ? 'var(--color-bg-raised)' : 'var(--tone)'
  return (
    <svg viewBox="0 0 120 160" preserveAspectRatio="xMidYMid slice" className="hero-card__art" aria-hidden="true">
      {line === 'bat' ? (
        <g opacity={locked ? 0.25 : 1}>
          <circle cx="86" cy="34" r="17" fill="var(--tone)" opacity={glow * 0.8} />
          <circle cx="79" cy="30" r="15" fill="var(--mid)" opacity={glow * 0.9} />
          <path
            d="M0 160V118H8V104H16V122H22V96H30V112H36V124H84V108H90V92H98V114H104V100H112V120H120V160Z"
            fill="var(--deep)"
            opacity="0.9"
          />
        </g>
      ) : (
        <g opacity={locked ? 0.25 : 1} stroke="var(--tone)" strokeWidth="0.6" fill="none">
          <g opacity={glow * 0.7}>
            {[0, 18, 36, 54, 72, 90].map((deg) => (
              <path key={deg} d={`M0 0L${(Math.cos((deg * Math.PI) / 180) * 170).toFixed(1)} ${(Math.sin((deg * Math.PI) / 180) * 170).toFixed(1)}`} />
            ))}
            {[24, 46, 70, 96].map((r) => (
              <path key={r} d={`M${r} 0Q${r * 0.62} ${r * 0.62} 0 ${r}`} />
            ))}
          </g>
          <path
            d="M0 160V112H10V98H20V120H28V90H40V126H80V100H90V84H102V118H110V104H120V160Z"
            fill="var(--deep)"
            stroke="none"
            opacity="0.9"
          />
        </g>
      )}
      <g transform="translate(60 92) scale(1.9) translate(-12 -12)" opacity={locked ? 0.05 : glow * 0.28} color="var(--tone)">
        <CardEmblem line={line} />
      </g>
      <Figure line={line} tone={figure} rim={rim} />
    </svg>
  )
}

/**
 * Carte à collectionner 3:4 : cadre teinté, filet intérieur, numéro, emblème, nom, stade, date.
 * Verrouillée : silhouette noire, « ? » et le palier de déblocage. `width` fixe l'échelle (em).
 */
function HeroCard({ card, imageUrl = null, width = 132, onImageError, className = '', style, holoStrong = false }) {
  const locked = !card.unlocked
  const classes = [
    'hero-card',
    `hero-card--${card.line}`,
    card.shiny && !locked ? 'hero-card--shiny' : '',
    locked ? 'hero-card--locked' : '',
    className,
  ].join(' ')
  const showImage = !locked && imageUrl

  return (
    <div className={classes} style={{ width, fontSize: width / 13.5, ...style }}>
      <div className="hero-card__inner">
        {showImage ? (
          <img src={imageUrl} alt="" className="hero-card__art" draggable={false} onError={onImageError} />
        ) : (
          <PlaceholderArt line={card.line} stage={card.stage} locked={locked} />
        )}
        <div className="hero-card__scrim" />

        <div className="absolute inset-x-[0.7em] top-[0.7em] flex items-center justify-between">
          <span className="hero-card__chip px-[0.55em] py-[0.18em] text-[0.95em] font-bold tabular-nums leading-tight">
            {card.bonus ? 'BONUS' : formatCardNumber(card.stage)}
          </span>
          <span className="hero-card__chip flex h-[1.9em] w-[1.9em] items-center justify-center">
            <CardEmblem line={card.line} className="h-[1.3em] w-[1.3em]" />
          </span>
        </div>

        {locked ? (
          <div className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
            <span className="text-[4.2em] font-black leading-none text-text-secondary">?</span>
          </div>
        ) : null}

        <div className="absolute inset-x-[0.8em] bottom-[0.75em] z-[1] text-left">
          {locked ? (
            <p className="text-center text-[1em] font-semibold leading-tight text-text-secondary">
              {card.bonus
                ? 'Bonus · 1 mois sans reprise'
                : card.threshold === 0
                  ? 'Débloquée à la 1ʳᵉ pesée'
                  : `Débloquée à ${card.threshold} %`}
            </p>
          ) : (
            <>
              <p className="line-clamp-2 text-[1.22em] font-extrabold leading-[1.1] tracking-[-0.01em] text-text-primary">
                {card.name}
              </p>
              <div className="mt-[0.35em] flex items-baseline justify-between gap-[0.4em]">
                <span className="hero-card__tone text-[0.95em] font-bold tabular-nums">
                  {card.bonus ? 'Bonus' : `${card.stage}/${STAGES}`}
                </span>
                {card.unlockedAt ? (
                  <span className="truncate text-[0.9em] font-medium tabular-nums text-text-secondary">
                    {formatDateCompact(card.unlockedAt)}
                  </span>
                ) : null}
              </div>
            </>
          )}
        </div>
      </div>
      {card.shiny && !locked ? (
        <div className={`hero-card__holo ${holoStrong ? 'hero-card__holo--strong' : ''}`} aria-hidden="true" />
      ) : null}
    </div>
  )
}

/** Dos de carte (révélation) : motif et emblème de la ligne. */
export function HeroCardBack({ line, width = 132 }) {
  return (
    <div className="hero-card-back" style={{ width, fontSize: width / 13.5 }}>
      <div className="hero-card-back__inner flex flex-col items-center justify-center gap-[0.6em] text-accent">
        <CardEmblem line={line} className="h-[4.5em] w-[4.5em]" />
        <span className="text-[0.95em] font-bold uppercase tracking-[0.3em] text-text-secondary">Collection</span>
      </div>
    </div>
  )
}

export default HeroCard
