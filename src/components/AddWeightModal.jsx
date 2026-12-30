import { format } from 'date-fns'
import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDialogLayer } from '../hooks/dialogStack'
import GlassButton from './ui/GlassButton'
import PhotoCropModal from './PhotoCropModal'
import usePhotoCrop from '../hooks/usePhotoCrop'
import usePrefersReducedMotion from '../hooks/usePrefersReducedMotion'
import { replaceHint, sameDayEntry } from '../utils/journal'
import { PHOTO_LIBRARY_ACCEPT } from '../utils/photo'
import { parseBoundedNumber } from '../utils/number'
import { stepWeightText, toWeightFieldText, weightBounds } from '../utils/weightField'

function CameraIcon({ className = 'h-6 w-6' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      <path
        d="M4 8h3l1.5-2h7L17 8h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

function StepButton({ label, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="press-button glass-pill flex h-14 w-14 shrink-0 items-center justify-center text-[26px] font-semibold text-text-primary"
    >
      {children}
    </button>
  )
}

function FileInput({ onChange, label }) {
  return (
    <input
      type="file"
      accept={PHOTO_LIBRARY_ACCEPT}
      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      onChange={onChange}
      tabIndex={-1}
      aria-label={label}
    />
  )
}

/**
 * Fenêtre « Nouvelle pesée » / « Modifier la pesée » : poids d'abord (pré-rempli avec la dernière pesée,
 * ±0,1), date, note ; photo facultative repliée. Bouton fermer + Échap (pile de dialogues).
 * Une pesée par jour : si la date choisie a déjà une autre pesée, indication « Remplacera la pesée du… »
 * et bouton « Remplacer » (jamais de remplacement silencieux).
 */
function AddWeightModal({
  isOpen,
  onClose,
  onSave,
  unit = 'kg',
  initial = null,
  mode = 'add',
  lastWeight = null,
  onDelete = null,
  getPhotoForDate = null,
  getGhostUrl = null,
  isSaving = false,
  isSupabaseConfigured = false,
  entries = null,
}) {
  const isEdit = mode === 'edit'
  const titleId = useId()
  const reducedMotion = usePrefersReducedMotion()
  const [weight, setWeight] = useState(() => toWeightFieldText(initial?.weight ?? lastWeight))
  const [date, setDate] = useState(initial?.date ?? format(new Date(), 'yyyy-MM-dd'))
  const [note, setNote] = useState(initial?.note ?? '')
  const [error, setError] = useState('')
  const [render, setRender] = useState(false)
  const [visible, setVisible] = useState(false)
  const [photoOpen, setPhotoOpen] = useState(false)
  const [photoPreview, setPhotoPreview] = useState(null)
  const [photoBlob, setPhotoBlob] = useState(null)
  const previousDateRef = useRef(date)
  const closeButtonRef = useRef(null)
  const {
    pendingImageUrl,
    hasPendingImage,
    isCropOpen,
    handleFileSelect,
    openCrop,
    closeCrop,
    clearPending,
  } = usePhotoCrop()

  const existingPhotoUrl = getPhotoForDate?.(date)?.url ?? null
  const hasExistingPhoto = Boolean(existingPhotoUrl)
  const canSubmit = !hasPendingImage && !isCropOpen && !isSaving
  const replaced = sameDayEntry(entries, date, initial?.id ?? null)

  useEffect(() => {
    if (isOpen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- modal mount animation
      setRender(true)
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setVisible(true))
      })
    } else {
      setVisible(false)
      const timer = setTimeout(() => setRender(false), reducedMotion ? 0 : 380)
      return () => clearTimeout(timer)
    }
    return undefined
  }, [isOpen, reducedMotion])

  // Focus sur le bouton fermer à l'ouverture (pas sur le champ : le clavier masquerait les boutons ±).
  useEffect(() => {
    if (visible) closeButtonRef.current?.focus()
  }, [visible])

  useEffect(() => {
    if (previousDateRef.current === date) return
    previousDateRef.current = date
    setPhotoPreview((current) => {
      if (current?.startsWith('blob:')) {
        URL.revokeObjectURL(current)
      }
      return null
    })
    setPhotoBlob(null)
  }, [date])

  useEffect(() => {
    return () => {
      if (photoPreview?.startsWith('blob:')) {
        URL.revokeObjectURL(photoPreview)
      }
    }
  }, [photoPreview])

  const handleClose = () => {
    clearPending()
    if (photoPreview?.startsWith('blob:')) {
      URL.revokeObjectURL(photoPreview)
    }
    setPhotoPreview(null)
    setPhotoBlob(null)
    setError('')
    onClose()
  }

  useDialogLayer(isOpen, { onEscape: handleClose })

  if (!render) return null

  const applyPhotoBlob = (blob) => {
    if (photoPreview?.startsWith('blob:')) {
      URL.revokeObjectURL(photoPreview)
    }
    setPhotoBlob(blob)
    setPhotoPreview(URL.createObjectURL(blob))
  }

  const handleCropConfirm = async (blob) => {
    closeCrop()
    clearPending()
    applyPhotoBlob(blob)
  }

  const handleRemovePhoto = () => {
    clearPending()
    if (photoPreview?.startsWith('blob:')) {
      URL.revokeObjectURL(photoPreview)
    }
    setPhotoPreview(null)
    setPhotoBlob(null)
  }

  const step = (delta) => {
    setWeight((text) => stepWeightText(text, delta, lastWeight))
    setError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    const bounds = weightBounds(unit)
    const parsedWeight = parseBoundedNumber(weight, bounds)
    if (parsedWeight == null) {
      setError(`Le poids doit être entre ${bounds.min} et ${bounds.max} ${unit}.`)
      return
    }

    try {
      await onSave({ weight: parsedWeight, date, note }, photoBlob)
      setPhotoPreview(null)
      setPhotoBlob(null)
      setError('')
      onClose()
    } catch (saveError) {
      setError(saveError.message || 'Impossible d’enregistrer la pesée.')
    }
  }

  const displayPreview = photoPreview || existingPhotoUrl
  const showPhotoPanel = photoOpen || hasPendingImage
  const transition = reducedMotion ? '' : 'transition-[translate,opacity] duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)]'

  // Portail : la fenêtre passe au-dessus de la barre d'onglets même ouverte depuis un écran (Journal).
  return createPortal(
    <>
      <div className="fixed inset-0 z-50 flex items-end justify-center lg:items-center">
        <button
          type="button"
          aria-label="Fermer"
          tabIndex={-1}
          onClick={handleClose}
          className={`absolute inset-0 bg-black/60 ${reducedMotion ? '' : 'transition-opacity duration-300'} ${
            visible ? 'opacity-100' : 'opacity-0'
          }`}
        />
        <form
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onSubmit={handleSubmit}
          noValidate
          className={`glass-strong relative max-h-[94dvh] w-full max-w-md overflow-y-auto !rounded-b-none px-5 lg:!rounded-b-[30px] pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-3 ${transition} ${
            visible ? 'translate-y-0' : 'translate-y-full lg:translate-y-4 lg:opacity-0'
          }`}
        >
          <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-track lg:hidden" aria-hidden="true" />
          <div className="flex items-center justify-between gap-2">
            <span className="w-11" aria-hidden="true" />
            <h2 id={titleId} className="text-center text-[17px] font-semibold text-text-primary">
              {isEdit ? 'Modifier la pesée' : 'Nouvelle pesée'}
            </h2>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={handleClose}
              aria-label="Fermer"
              className="press-button glass-pill flex h-11 w-11 items-center justify-center text-text-secondary focus-visible:outline-2 focus-visible:outline-accent"
            >
              <CloseIcon />
            </button>
          </div>

          {/* Poids d'abord */}
          <div className="mt-5 flex items-center justify-between gap-2">
            <StepButton label="Retirer 0,1" onClick={() => step(-0.1)}>
              −
            </StepButton>
            <div className="min-w-0 flex-1">
              <label htmlFor={`${titleId}-weight`} className="sr-only">
                Poids en {unit}
              </label>
              <input
                id={`${titleId}-weight`}
                value={weight}
                onChange={(event) => {
                  setWeight(event.target.value.replace(/[^\d.,]/g, '').slice(0, 6))
                  setError('')
                }}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                enterKeyHint="done"
                placeholder="0,0"
                // Style en ligne : la règle globale anti-zoom iOS (input { font-size }) prime sur les utilitaires.
                style={{ fontSize: 56 }}
                className="w-full border-b border-white/20 bg-transparent py-1 text-center font-bold leading-none tracking-[-0.04em] tabular-nums text-text-primary outline-none transition-colors duration-200 placeholder:text-text-secondary focus:border-accent"
                required
              />
              <p className="mt-1.5 text-center text-[15px] font-medium text-text-secondary">{unit}</p>
            </div>
            <StepButton label="Ajouter 0,1" onClick={() => step(0.1)}>
              +
            </StepButton>
          </div>

          <div className="mt-6 space-y-4">
            <div>
              <label htmlFor={`${titleId}-date`} className="section-label mb-2 block">
                Date
              </label>
              <input
                id={`${titleId}-date`}
                value={date}
                max={format(new Date(), 'yyyy-MM-dd')}
                onChange={(event) => setDate(event.target.value)}
                type="date"
                className="glass-field h-12 w-full px-4 text-[15px]"
                aria-describedby={replaced ? `${titleId}-replace` : undefined}
                required
              />
              {replaced ? (
                <p id={`${titleId}-replace`} role="status" className="mt-2 text-[13px] font-medium text-accent-text">
                  {replaceHint(replaced, unit)}
                </p>
              ) : null}
            </div>
            <div>
              <label htmlFor={`${titleId}-note`} className="section-label mb-2 block">
                Note
              </label>
              <textarea
                id={`${titleId}-note`}
                value={note}
                onChange={(event) => setNote(event.target.value.slice(0, 200))}
                placeholder="Ajouter une note (optionnel)"
                rows={2}
                className="glass-field w-full resize-none px-4 py-3 text-[15px] leading-relaxed placeholder:text-text-secondary"
              />
            </div>
          </div>

          {/* Photo facultative, repliée */}
          <div className="mt-4">
            <button
              type="button"
              onClick={() => setPhotoOpen((open) => !open)}
              aria-expanded={showPhotoPanel}
              className="press-button glass-field flex min-h-12 w-full items-center gap-3 px-4 text-left text-[15px]"
            >
              {displayPreview ? (
                <img src={displayPreview} alt="" className="h-9 w-6 shrink-0 rounded-md object-cover" />
              ) : (
                <CameraIcon className="h-5 w-5 shrink-0 text-text-secondary" />
              )}
              <span className="min-w-0 flex-1 font-semibold text-text-primary">
                {displayPreview ? 'Photo du jour' : 'Ajouter une photo'}
              </span>
              <span className="text-[13px] text-text-secondary">{displayPreview ? 'Modifier' : 'Optionnel'}</span>
            </button>

            {showPhotoPanel ? (
              <div className="mt-3">
                {!isSupabaseConfigured ? (
                  <p className="mb-3 text-center text-[12px] leading-relaxed text-text-secondary">
                    Photos indisponibles hors connexion au cloud.
                  </p>
                ) : null}
                {hasPendingImage ? (
                  <div className="mx-auto w-[150px] space-y-3">
                    <div className="relative aspect-[9/16] overflow-hidden glass-sm bg-white/5">
                      <img src={pendingImageUrl} alt="Aperçu photo" className="h-full w-full object-contain" />
                    </div>
                    <p className="text-center text-[12px] text-text-secondary">Ajustez le cadrage avant d&apos;enregistrer</p>
                    <GlassButton onClick={openCrop} className="w-full">
                      Recadrer
                    </GlassButton>
                    <label className="press-button glass-pill relative flex h-11 w-full cursor-pointer items-center justify-center text-[14px] font-semibold text-text-primary">
                      Changer de photo
                      <FileInput onChange={handleFileSelect} label="Changer de photo" />
                    </label>
                    <button
                      type="button"
                      onClick={clearPending}
                      className="press-button h-11 w-full rounded-full text-[14px] font-semibold text-text-secondary"
                    >
                      Annuler
                    </button>
                  </div>
                ) : displayPreview ? (
                  <div className="mx-auto w-[150px]">
                    <div className="relative aspect-[9/16] overflow-hidden glass-sm bg-white/5">
                      <img src={displayPreview} alt="Aperçu photo" className="h-full w-full object-cover" />
                    </div>
                    <div className="mt-3 flex gap-2">
                      <label className="press-button glass-pill relative flex h-11 flex-1 cursor-pointer items-center justify-center text-[14px] font-semibold text-text-primary">
                        Changer
                        <FileInput onChange={handleFileSelect} label="Choisir une photo depuis la bibliothèque" />
                      </label>
                      {photoBlob ? (
                        <button
                          type="button"
                          onClick={handleRemovePhoto}
                          className="press-button btn-glass-danger h-11 px-4 text-[14px]"
                        >
                          Retirer
                        </button>
                      ) : null}
                    </div>
                    {hasExistingPhoto && !photoBlob ? (
                      <p className="mt-2 text-center text-[12px] text-text-secondary">
                        Photo du jour déjà enregistrée — reprenez pour la remplacer.
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <label className="press-button relative mx-auto flex h-32 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-[18px] border border-dashed border-white/25 bg-white/5 text-text-secondary">
                    <CameraIcon className="h-7 w-7" />
                    <span className="text-[13px] font-medium">Choisir une photo</span>
                    <FileInput onChange={handleFileSelect} label="Choisir une photo depuis la bibliothèque" />
                  </label>
                )}
              </div>
            ) : null}
          </div>

          {error ? (
            <p className="mt-3 text-sm text-danger-text" role="alert">
              {error}
            </p>
          ) : null}

          <GlassButton
            type="submit"
            size="lg"
            disabled={!canSubmit}
            className="mt-6 w-full disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isSaving ? 'Enregistrement…' : replaced ? 'Remplacer' : 'Enregistrer'}
          </GlassButton>
          {isEdit && onDelete ? (
            <button
              type="button"
              onClick={onDelete}
              className="press-button mt-2 min-h-11 w-full rounded-full text-[15px] font-semibold text-danger-text"
            >
              Supprimer la pesée
            </button>
          ) : null}
        </form>
      </div>
      <PhotoCropModal
        isOpen={isCropOpen}
        imageUrl={pendingImageUrl}
        ghostUrl={getGhostUrl?.(date) ?? null}
        onClose={closeCrop}
        onConfirm={handleCropConfirm}
      />
    </>,
    document.body,
  )
}

export default AddWeightModal
