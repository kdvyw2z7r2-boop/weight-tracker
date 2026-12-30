import { useEffect, useMemo, useRef, useState } from 'react'
import AddWeightModal from '../components/AddWeightModal'
import EntryCard from '../components/EntryCard'
import RegularityCalendar from '../components/journal/RegularityCalendar'
import GlassButton from '../components/ui/GlassButton'
import GlassCard from '../components/ui/GlassCard'
import usePendingDelete from '../hooks/usePendingDelete'
import usePrefersReducedMotion from '../hooks/usePrefersReducedMotion'
import { useToast } from '../hooks/useToast'
import { formatDateCompact } from '../utils/locale'
import { formatWeightWithUnit } from '../utils/format'
import { dedupeAsc } from '../utils/challengeStats'
import { groupEntriesByWeek, hideByPending, stillPendingIds } from '../utils/journal'

const UNDO_DELAY_MS = 5000
const HIGHLIGHT_MS = 1600

function EmptyIllustration() {
  return (
    <svg viewBox="0 0 64 64" className="h-14 w-14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="10" y="12" width="44" height="42" rx="10" />
      <path d="M10 24h44M22 7v9M42 7v9" />
      <circle cx="24" cy="37" r="3" fill="currentColor" stroke="none" />
      <circle cx="32" cy="37" r="3" />
      <circle cx="40" cy="37" r="3" />
    </svg>
  )
}

function FlagIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 21V4M5 4h11l-2 4 2 4H5" />
    </svg>
  )
}

/**
 * Journal : calendrier de régularité en tête, puis pesées groupées par semaine (moyenne), écart vs pesée
 * précédente, marqueur « Début du défi ». Toucher = modifier ; glisser / appui long = supprimer (annulable).
 */
function LogScreen({
  entries,
  settings,
  stats,
  photosByDate,
  deleteEntries,
  editEntry,
  uploadDailyPhoto,
  getPhotoForDate,
  isSaving,
  isSupabaseConfigured,
  onAdd,
  onPhotoPress,
  hasPhotoForDate,
  unit,
}) {
  const { show, dismiss } = useToast()
  const entriesRef = useRef(entries)
  useEffect(() => {
    entriesRef.current = entries
  }, [entries])
  // Une pesée ré-enregistrée le même jour pendant le délai d'annulation (même id, createdAt neuf)
  // n'est pas supprimée à l'échéance : la nouvelle valeur l'emporte.
  const commitDeletes = (ids, versions) => {
    const toDelete = stillPendingIds(ids, versions, entriesRef.current)
    if (toDelete.length) deleteEntries(toDelete)
  }
  const { pendingIds, schedule, undo } = usePendingDelete(commitDeletes, UNDO_DELAY_MS, dismiss)
  const reducedMotion = usePrefersReducedMotion()
  const [editing, setEditing] = useState(null)
  const [highlighted, setHighlighted] = useState(null)
  const highlightTimer = useRef(null)

  useEffect(() => () => clearTimeout(highlightTimer.current), [])

  const handleDelete = (id) => {
    schedule(id, entries.find((entry) => entry.id === id)?.createdAt ?? null)
    show('Pesée supprimée', {
      duration: UNDO_DELAY_MS,
      action: { label: 'Annuler', onClick: () => undo(id) },
    })
  }

  // Une ligne par jour (doublons : la plus récente, comme les stats), ordre décroissant.
  const visibleEntries = useMemo(
    () => dedupeAsc(hideByPending(entries, pendingIds)).reverse(),
    [entries, pendingIds],
  )

  const challengeStart = stats?.start?.date ?? settings?.challengeStartDate ?? null
  const weeks = useMemo(
    () => groupEntriesByWeek(visibleEntries, { challengeStart }),
    [visibleEntries, challengeStart],
  )
  const photoDates = useMemo(() => Object.keys(photosByDate ?? {}), [photosByDate])

  const scrollToEntry = (date) => {
    const node = document.getElementById(`entry-${date}`)
    if (!node) return
    node.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' })
    setHighlighted(date)
    clearTimeout(highlightTimer.current)
    highlightTimer.current = setTimeout(() => setHighlighted(null), HIGHLIGHT_MS)
  }

  const saveEdit = async ({ weight, date, note }, photoBlob) => {
    if (photoBlob) await uploadDailyPhoto(date, photoBlob)
    await editEntry(editing.id, { weight, date, note })
  }

  const count = visibleEntries.length

  return (
    <section className="space-y-4">
      <div className="animate-fade-up flex items-center justify-between">
        <div>
          <h1 className="screen-title">Journal</h1>
          <p className="screen-subtitle">
            {count} pesée{count !== 1 ? 's' : ''}
          </p>
        </div>
        <GlassButton onClick={() => onAdd()}>+ Ajouter</GlassButton>
      </div>

      {!count ? (
        <GlassCard className="animate-fade-up animate-stagger-1 flex flex-col items-center px-5 py-12 text-center">
          <div className="mb-4 text-accent-text">
            <EmptyIllustration />
          </div>
          <p className="text-[17px] font-semibold text-text-primary">Aucune pesée</p>
          <p className="mt-2 max-w-[260px] text-[14px] text-text-secondary">
            Tes pesées et ton calendrier de régularité apparaîtront ici.
          </p>
        </GlassCard>
      ) : (
        <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0">
          <div className="lg:sticky lg:top-8">
            <RegularityCalendar
              className="animate-fade-up animate-stagger-1"
              entries={visibleEntries}
              schedule={settings?.weighInSchedule}
              photoDates={photoDates}
              challengeStart={challengeStart}
              onSelectEntry={scrollToEntry}
              onAddForDate={(date) => onAdd(date)}
            />
          </div>

          <div className="space-y-4">
            {weeks.map((week) => (
              <section key={week.weekStart} aria-label={week.label} className="animate-fade-up space-y-1.5">
                <h2 className="section-label flex items-baseline justify-between px-2 tabular-nums">
                  <span>{week.label}</span>
                  {week.count > 1 ? <span>moy. {formatWeightWithUnit(week.avg, unit)}</span> : null}
                </h2>
                <GlassCard className="divide-y divide-white/8 overflow-hidden">
                  {week.items.map((item) =>
                    item.type === 'challenge-start' ? (
                      <div
                        key={`start-${item.date}`}
                        className="flex min-h-11 items-center gap-2 bg-accent/10 px-4 py-2 text-[13px] font-semibold text-accent-text"
                      >
                        <FlagIcon />
                        Début du défi · {formatDateCompact(item.date)}
                      </div>
                    ) : (
                      <EntryCard
                        key={item.entry.id}
                        entry={item.entry}
                        delta={item.delta}
                        isGood={stats?.isGood}
                        unit={unit}
                        hasPhoto={hasPhotoForDate?.(item.entry.date)}
                        beforeChallenge={item.beforeChallenge}
                        highlighted={highlighted === item.entry.date}
                        onEdit={setEditing}
                        onDelete={handleDelete}
                        onPhotoPress={onPhotoPress}
                      />
                    ),
                  )}
                </GlassCard>
              </section>
            ))}
          </div>
        </div>
      )}

      <AddWeightModal
        key={editing ? `edit-${editing.id}` : 'edit-closed'}
        isOpen={Boolean(editing)}
        mode="edit"
        initial={editing}
        unit={unit}
        onClose={() => setEditing(null)}
        onSave={saveEdit}
        onDelete={() => {
          const id = editing.id
          setEditing(null)
          handleDelete(id)
        }}
        getPhotoForDate={getPhotoForDate}
        isSaving={isSaving}
        isSupabaseConfigured={isSupabaseConfigured}
        entries={visibleEntries}
      />
    </section>
  )
}

export default LogScreen
