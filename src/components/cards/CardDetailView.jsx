import { useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import HeroCard from './HeroCard'
import PhotoCropModal from '../PhotoCropModal'
import GlassButton from '../ui/GlassButton'
import useDialogBasics from '../../hooks/useDialogBasics'
import usePhotoCrop from '../../hooks/usePhotoCrop'
import { useToast } from '../../hooks/useToast'
import { CARD_NAME_MAX, formatCardNumber } from '../../utils/heroCards'
import { formatDateEntry } from '../../utils/locale'
import { CARD_ASPECT, PHOTO_LIBRARY_ACCEPT } from '../../utils/photo'

const CLOUD_REQUIRED = 'Les images des cartes nécessitent la connexion au cloud.'

/** Vue plein écran d'une carte (pile des dialogues) : grande carte, nom modifiable, image, progression. */
function CardDetailView({ card, ...props }) {
  if (!card) return null
  return createPortal(<CardDetail key={card.id} card={card} {...props} />, document.body)
}

function NameEditor({ card, onRename }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(card.name)
  const inputId = useId()

  const commit = async () => {
    setEditing(false)
    const next = draft.trim()
    if (next === card.name) return
    await onRename?.(card.id, next === card.defaultName ? '' : next)
  }

  if (!card.unlocked) {
    return (
      <h2 id="card-detail-title" className="text-[26px] font-extrabold tracking-[-0.02em] text-text-primary">
        Carte mystère
      </h2>
    )
  }

  if (editing) {
    return (
      <form
        className="flex w-full items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          commit()
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          Nom de la carte
        </label>
        <input
          id={inputId}
          autoFocus
          value={draft}
          maxLength={CARD_NAME_MAX}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return
            // Échap annule la saisie sans fermer la carte.
            event.stopPropagation()
            setDraft(card.name)
            setEditing(false)
          }}
          placeholder={card.defaultName}
          className="glass-field h-12 min-w-0 flex-1 px-4 text-[17px] font-semibold"
        />
        <GlassButton type="submit" className="shrink-0" onMouseDown={(event) => event.preventDefault()}>
          OK
        </GlassButton>
      </form>
    )
  }

  return (
    <div className="flex items-center justify-center gap-1">
      <h2 id="card-detail-title" className="min-w-0 text-[26px] font-extrabold leading-tight tracking-[-0.02em] text-text-primary">
        {card.name}
      </h2>
      {onRename ? (
        <button
          type="button"
          onClick={() => {
            setDraft(card.name)
            setEditing(true)
          }}
          aria-label={`Renommer la carte ${card.name}`}
          className="press-button flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-accent-text"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z" />
            <path d="M13.5 6.5l4 4" />
          </svg>
        </button>
      ) : null}
    </div>
  )
}

function BonusProgressBlock({ card }) {
  if (card.unlocked) {
    return (
      <div className="glass-sm p-4 text-center">
        <p className="text-[15px] font-semibold text-text-primary">Un mois sans reprise</p>
        <p className="mt-0.5 text-[13px] text-text-secondary">Bonus obtenu : 30 jours sans reprise de plus de 0,5 kg.</p>
      </div>
    )
  }
  const days = card.bonusDays ?? 0
  const left = card.bonusRemainingDays ?? 30
  const ratio = Math.min(1, days / 30)
  return (
    <div className="glass-sm p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[13px] font-semibold text-text-secondary">Pour la débloquer</p>
        <p className="text-[15px] font-bold tabular-nums text-text-primary">Jour {days}/30 sans reprise</p>
      </div>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-track"
        role="progressbar"
        aria-label="Jours sans reprise"
        aria-valuemin={0}
        aria-valuemax={30}
        aria-valuenow={days}
      >
        <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(ratio * 100, ratio > 0 ? 4 : 0)}%` }} />
      </div>
      <p className="mt-2 text-[14px] font-semibold text-accent-text">
        {left > 0
          ? `Reste ${left} jour${left > 1 ? 's' : ''} sans reprendre plus de 0,5 kg`
          : 'Il manque encore des pesées : 8 minimum sur la période'}
      </p>
    </div>
  )
}

function ProgressBlock({ card, cards, progressPct }) {
  if (card.bonus) return <BonusProgressBlock card={card} />
  const target = card.nextThreshold == null ? null : cards.find((c) => c.line === card.line && c.threshold === card.nextThreshold)
  const pct = Number.isFinite(progressPct) ? progressPct : 0
  if (!target) {
    return (
      <div className="glass-sm p-4 text-center">
        <p className="text-[15px] font-semibold text-text-primary">Ligne complète</p>
        <p className="mt-0.5 text-[13px] text-text-secondary">Objectif atteint : toutes les cartes sont à toi.</p>
      </div>
    )
  }
  const ratio = card.progressToNext ?? 0
  const left = Math.max(0, target.threshold - pct)
  const self = target.id === card.id
  return (
    <div className="glass-sm p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[13px] font-semibold text-text-secondary">{self ? 'Pour la débloquer' : 'Prochaine carte'}</p>
        <p className="text-[15px] font-bold tabular-nums text-text-primary">
          {formatCardNumber(target.stage)} · {target.threshold === 0 ? '1ʳᵉ pesée' : `${target.threshold} %`}
        </p>
      </div>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-track"
        role="progressbar"
        aria-label={`Progression vers la carte ${formatCardNumber(target.stage)}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(ratio * 100)}
      >
        <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(ratio * 100, ratio > 0 ? 4 : 0)}%` }} />
      </div>
      <p className="mt-2 text-[14px] font-semibold text-accent-text">
        {target.threshold === 0
          ? 'Ta première pesée du défi la débloque'
          : `Encore ${left} % · tu es à ${pct} % de ton objectif`}
      </p>
    </div>
  )
}

function CardDetail({ card, cards, imageUrl, onImageError, progressPct, actions = {}, onClose }) {
  const dialogRef = useRef(null)
  const closeRef = useRef(null)
  const fileRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const { show } = useToast()
  const crop = usePhotoCrop()
  useDialogBasics({ open: true, onClose, containerRef: dialogRef, initialFocusRef: closeRef })

  const hasImage = Boolean(card.imagePath)
  const width = Math.min(300, Math.round((typeof window !== 'undefined' ? window.innerWidth : 390) * 0.74))

  const handleFile = (event) => {
    if (!event.target.files?.length) return
    crop.handleFileSelect(event)
    crop.openCrop()
  }

  const handleCropped = async (blob) => {
    setBusy(true)
    try {
      await actions.upload(card.id, blob)
      show('Image de la carte enregistrée', { tone: 'success' })
      crop.clearPending()
    } catch (error) {
      show(error.message || 'Impossible d’enregistrer l’image.', { tone: 'error' })
      throw error
    } finally {
      setBusy(false)
    }
  }

  const handleRemove = async () => {
    setBusy(true)
    try {
      await actions.remove(card.id)
      show('Image retirée')
    } catch (error) {
      show(error.message || 'Impossible de retirer l’image.', { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="card-detail-title"
        className="fixed inset-0 z-50 overflow-y-auto bg-bg-primary text-text-primary"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-4 pb-2 pt-[calc(0.75rem+env(safe-area-inset-top))]">
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Fermer la carte" className="glass-icon-btn press-button">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
          <p className="liquid-glass glass-bar px-3.5 py-2 text-[13px] font-semibold tabular-nums text-text-primary">
            {card.lineLabel} · {card.bonus ? 'Bonus' : formatCardNumber(card.stage)}
          </p>
          <span className="w-11" aria-hidden="true" />
        </div>

        <div className="mx-auto flex w-full max-w-md flex-col items-center px-5 pb-[calc(2rem+env(safe-area-inset-bottom))]">
          <div className="relative mt-2 animate-scale-in">
            <div className={`hero-tone-${card.line} absolute -inset-10 -z-10 rounded-full opacity-50 blur-3xl`} style={{ background: 'radial-gradient(closest-side, var(--glow), transparent)' }} aria-hidden="true" />
            <HeroCard card={card} width={width} imageUrl={imageUrl} onImageError={() => onImageError?.(card.id)} />
          </div>

          <div className="mt-6 w-full text-center">
            <NameEditor card={card} onRename={actions.rename} />
            <p
              className={`mx-auto mt-2 inline-block rounded-full px-3 py-1 text-[13px] font-semibold ${
                card.unlocked ? 'bg-good/15 text-good-text' : 'bg-bg-elevated text-text-secondary'
              }`}
            >
              {card.unlocked
                ? card.unlockedAt
                  ? `Débloquée le ${formatDateEntry(card.unlockedAt)}`
                  : 'Débloquée'
                : card.bonus
                  ? 'Bonus · 1 mois sans reprise'
                  : card.threshold === 0
                    ? 'Débloquée à la 1ʳᵉ pesée du défi'
                    : `Débloquée à ${card.threshold} % de ton objectif`}
            </p>
          </div>

          <div className="mt-5 w-full">
            <ProgressBlock card={card} cards={cards} progressPct={progressPct} />
          </div>

          <div className="mt-4 w-full">
            {!card.unlocked ? (
              <p className="text-center text-[13px] leading-relaxed text-text-secondary">
                Débloque cette carte pour lui donner un nom et une image.
              </p>
            ) : !actions.cloudAvailable ? (
              <p className="glass-sm px-4 py-3 text-center text-[14px] leading-relaxed text-text-secondary">{CLOUD_REQUIRED}</p>
            ) : (
              <div className="flex flex-col gap-2">
                <input ref={fileRef} type="file" accept={PHOTO_LIBRARY_ACCEPT} className="hidden" onChange={handleFile} />
                <GlassButton size="lg" className="w-full" disabled={busy} onClick={() => fileRef.current?.click()}>
                  {hasImage ? 'Changer l’image' : 'Choisir l’image'}
                </GlassButton>
                {hasImage ? (
                  <GlassButton variant="secondary" size="lg" className="w-full" disabled={busy} onClick={handleRemove}>
                    Retirer l’image
                  </GlassButton>
                ) : null}
                <p className="mt-1 text-center text-[12px] leading-relaxed text-text-secondary">
                  Ta photo, cadrée en 3:4, reste privée dans ton espace.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
      <PhotoCropModal
        isOpen={crop.isCropOpen}
        imageUrl={crop.pendingImageUrl}
        aspect={CARD_ASPECT}
        outputWidth={600}
        hint="Déplace et zoome pour cadrer ta carte en 3:4"
        onClose={crop.clearPending}
        onConfirm={handleCropped}
      />
    </>
  )
}

export default CardDetailView
