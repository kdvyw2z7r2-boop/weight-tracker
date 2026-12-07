import { useState } from 'react'
import GlassCard from '../ui/GlassCard'
import CardEmblem from './CardEmblem'
import HeroCard from './HeroCard'
import CardDetailView from './CardDetailView'
import { HERO_LINES } from '../../utils/heroCards'
import { formatDateCompact } from '../../utils/locale'

const RAIL_CARD_WIDTH = 128

function cardLabel(card) {
  if (card.bonus) {
    return card.unlocked
      ? `${card.name}, carte bonus, ${card.lineLabel}${card.unlockedAt ? `, débloquée le ${formatDateCompact(card.unlockedAt)}` : ''}`
      : `Carte bonus, ${card.lineLabel}, verrouillée — un mois sans reprise`
  }
  if (!card.unlocked) {
    return `Carte ${card.stage} sur 6, ${card.lineLabel}, verrouillée — ${
      card.threshold === 0 ? 'débloquée à la première pesée' : `débloquée à ${card.threshold} %`
    }`
  }
  return `${card.name}, carte ${card.stage} sur 6, ${card.lineLabel}${
    card.unlockedAt ? `, débloquée le ${formatDateCompact(card.unlockedAt)}` : ''
  }`
}

function LineRail({ line, cards, imageUrls, onImageError, onOpen }) {
  const unlocked = cards.filter((card) => card.unlocked).length
  const total = cards.length
  return (
    <section aria-label={`Ligne ${line.label}`} className="mt-4">
      <div className="flex items-center gap-2 px-5">
        <span className={`hero-tone-${line.id} hero-card__tone flex h-6 w-6 items-center justify-center`}>
          <CardEmblem line={line.id} className="h-5 w-5" />
        </span>
        <h4 className="text-[15px] font-bold text-text-primary">{line.label}</h4>
        <span className="ml-auto text-[13px] font-semibold tabular-nums text-text-secondary">{unlocked}/{total}</span>
      </div>
      <ul className="rail-scroll mt-2.5 flex gap-3 overflow-x-auto px-5 pb-3 pt-1">
        {cards.map((card) => (
          <li key={card.id} className="shrink-0 snap-start">
            <button
              type="button"
              onClick={() => onOpen(card.id)}
              aria-haspopup="dialog"
              aria-label={cardLabel(card)}
              className="press-card block rounded-[16px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <HeroCard
                card={card}
                width={RAIL_CARD_WIDTH}
                imageUrl={imageUrls[card.id] ?? null}
                onImageError={() => onImageError?.(card.id)}
              />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Collection (Progrès) : deux rails horizontaux de cartes (Batman / Spider-Man) qui évoluent avec
 * l'objectif ; toucher une carte ouvre sa vue plein écran (nom, image, progression).
 */
function HeroCollection({ cards, hint, imageUrls = {}, onImageError, progressPct, cardActions }) {
  const [openId, setOpenId] = useState(null)
  const total = cards.length
  const unlocked = cards.filter((card) => card.unlocked).length
  const openCard = cards.find((card) => card.id === openId) ?? null

  return (
    <GlassCard as="section" aria-labelledby="collection-title" className="overflow-hidden pb-2 pt-5">
      <div className="flex items-start justify-between gap-3 px-5">
        <div className="min-w-0">
          <h3 id="collection-title" className="text-[20px] font-bold tracking-[-0.02em] text-text-primary">
            Collection
          </h3>
          <p className="mt-0.5 text-[13px] leading-snug text-text-secondary">
            {hint ?? 'Tes cartes évoluent avec ton objectif'}
          </p>
        </div>
        <p className="glass-pill shrink-0 px-3 py-1.5 text-[13px] font-semibold tabular-nums text-text-primary">
          {unlocked}/{total} cartes
        </p>
      </div>

      {HERO_LINES.map((line) => (
        <LineRail
          key={line.id}
          line={line}
          cards={cards.filter((card) => card.line === line.id)}
          imageUrls={imageUrls}
          onImageError={onImageError}
          onOpen={setOpenId}
        />
      ))}

      <CardDetailView
        card={openCard}
        cards={cards}
        imageUrl={openCard ? (imageUrls[openCard.id] ?? null) : null}
        onImageError={onImageError}
        progressPct={progressPct}
        actions={cardActions}
        onClose={() => setOpenId(null)}
      />
    </GlassCard>
  )
}

export default HeroCollection
