import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import HeroCard, { HeroCardBack } from './HeroCard'
import GlassButton from '../ui/GlassButton'
import { useDialogLayer } from '../../hooks/dialogStack'
import usePrefersReducedMotion from '../../hooks/usePrefersReducedMotion'
import { HERO_LINES } from '../../utils/heroCards'

/** La carte la plus haute de chaque ligne parmi les nouvelles (deux lignes au plus, côte à côte). */
function highlights(cards) {
  return HERO_LINES.map((line) =>
    cards.filter((card) => card.line === line.id).sort((a, b) => b.stage - a.stage)[0],
  ).filter(Boolean)
}

/**
 * Révélation plein écran d'une ou plusieurs nouvelles cartes : la carte se retourne (dos → face),
 * reflet renforcé pour une carte shiny ; fondu simple si mouvement réduit. « Continuer » les marque vues.
 */
function CardRevealOverlay({ cards, imageUrls = {}, onDismiss }) {
  const open = cards.length > 0
  // Garde la dernière révélation affichée pendant la fermeture.
  const [shown, setShown] = useState(cards)
  if (open && cards !== shown) setShown(cards)
  if (!open) return null
  return createPortal(<Reveal cards={shown} imageUrls={imageUrls} onDismiss={onDismiss} />, document.body)
}

function Reveal({ cards, imageUrls, onDismiss }) {
  const reducedMotion = usePrefersReducedMotion()
  const continueRef = useRef(null)
  useDialogLayer(true, { onEscape: onDismiss, kind: 'celebration' })

  useEffect(() => {
    const returnTo = document.activeElement
    const timer = setTimeout(() => continueRef.current?.focus(), reducedMotion ? 0 : 900)
    return () => {
      clearTimeout(timer)
      if (returnTo instanceof HTMLElement && returnTo.isConnected) returnTo.focus()
    }
  }, [reducedMotion])

  const featured = highlights(cards)
  const extra = cards.length - featured.length
  const shiny = featured.some((card) => card.shiny)
  const pair = featured.length > 1
  const width = pair ? 152 : 236
  const title = cards.length > 1 ? `${cards.length} nouvelles cartes !` : 'Nouvelle carte !'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="card-reveal-title"
      aria-describedby="card-reveal-names"
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center overflow-y-auto bg-black/95 px-5 py-[calc(1.5rem+env(safe-area-inset-top))] text-text-primary animate-modal-overlay"
    >
      <div className="relative flex w-full max-w-md flex-col items-center">
        <p className="text-[13px] font-bold uppercase tracking-[0.22em] text-accent-text">Collection</p>
        <h2 id="card-reveal-title" className="mt-1 text-[30px] font-extrabold tracking-[-0.025em]">
          {title}
        </h2>

        <div className="relative mt-7 flex items-start justify-center gap-4">
          <div
            className={`reveal-glow pointer-events-none absolute -inset-16 -z-10 rounded-full ${shiny ? 'opacity-100' : 'opacity-70'}`}
            aria-hidden="true"
          />
          {featured.map((card, index) => (
            <div
              key={card.id}
              className={reducedMotion ? 'animate-modal-overlay' : 'card-flip'}
              style={reducedMotion ? undefined : { animationDelay: `${index * 160}ms` }}
            >
              <div
                className={reducedMotion ? '' : 'card-flip__inner'}
                style={reducedMotion ? undefined : { animationDelay: `${250 + index * 180}ms` }}
              >
                <div className={reducedMotion ? 'relative' : 'card-flip__face relative'}>
                  <HeroCard card={card} width={width} imageUrl={imageUrls[card.id] ?? null} holoStrong />
                </div>
                {reducedMotion ? null : (
                  <div className="card-flip__face card-flip__back">
                    <HeroCardBack line={card.line} width={width} />
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        <div id="card-reveal-names" className="mt-7 text-center">
          {featured.map((card) => (
            <p key={card.id} className="mt-2 first:mt-0">
              <span className="block text-[19px] font-bold leading-snug">{card.name}</span>
              <span className="block text-[14px] font-semibold text-text-secondary">
                {card.lineLabel} · {card.bonus ? 'carte Bonus' : `carte ${card.stage}/6`}{card.shiny ? ' · Shiny' : ''}
              </span>
            </p>
          ))}
          {extra > 0 ? (
            <p className="mt-1 text-[14px] text-text-secondary">
              + {extra} autre{extra > 1 ? 's' : ''} carte{extra > 1 ? 's' : ''} dans ta collection
            </p>
          ) : null}
        </div>

        <GlassButton ref={continueRef} size="lg" className="mt-8 w-full max-w-xs" onClick={onDismiss}>
          Continuer
        </GlassButton>
      </div>
    </div>
  )
}

export default CardRevealOverlay
