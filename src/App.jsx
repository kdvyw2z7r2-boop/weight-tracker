import { useCallback, useMemo, useRef, useState } from 'react'
import BottomNav from './BottomNav'
import Sidebar from './Sidebar'
import { tabs } from './navTabs'
import AddWeightModal from './components/AddWeightModal'
import InstallAppTutorial from './components/InstallAppTutorial'
import PageTransition from './components/PageTransition'
import PhotoViewerModal from './components/PhotoViewerModal'
import AddPhotoFlow from './components/photos/AddPhotoFlow'
import PhotoTimelapse from './components/photos/PhotoTimelapse'
import WeightPlanModal from './components/WeightPlanModal'
import CelebrationSheet from './components/badges/CelebrationSheet'
import CardRevealOverlay from './components/cards/CardRevealOverlay'
import GlassButton from './components/ui/GlassButton'
import useDailyReminder from './hooks/useDailyReminder'
import usePushReminders from './hooks/usePushReminders'
import useShortcuts from './hooks/useShortcuts'
import useScrollDirection from './hooks/useScrollDirection'
import useBadgeCelebration from './hooks/useBadgeCelebration'
import useCardImages from './hooks/useCardImages'
import useCardReveal from './hooks/useCardReveal'
import { useBlockingDialogOpen } from './hooks/dialogStack'
import useSync from './hooks/useSync'
import useChallengeStats from './hooks/useChallengeStats'
import { useToast } from './hooks/useToast'
import useUserId from './hooks/useUserId'
import { fetchPhotoBlob, PhotoUnavailableError } from './utils/fetchImage'
import { canInitSeenBadges, computeBadges } from './utils/badges'
import { computeHeroCards, heroCollectionHint } from './utils/heroCards'
import { formatDateCompact } from './utils/locale'
import { ghostFor, listPhotos } from './utils/progressPhotos'
import { buildShareCaption, composeShareImage, makeShareFile, shareOrDownload } from './utils/shareImage'
import DashboardScreen from './screens/DashboardScreen'
import LogScreen from './screens/LogScreen'
import PhotosScreen from './screens/PhotosScreen'
import ProgressScreen from './screens/ProgressScreen'
import SettingsScreen from './screens/SettingsScreen'

const SYNC_PILL_TITLES = {
  'local-offline': 'Mode hors ligne : impossible de joindre le cloud pour le moment. Vos données restent sur cet appareil.',
  'local-unconfigured': 'Supabase non configuré : vos données restent sur cet appareil.',
}

function SyncStatusPill({ status }) {
  const title = SYNC_PILL_TITLES[status]
  if (!title) return null
  return (
    <span
      role="status"
      title={title}
      aria-label={`Hors ligne · données locales. ${title}`}
      className="glass-pill flex h-7 min-w-0 items-center gap-1.5 px-2.5 text-[11px] font-medium text-text-secondary"
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
      <span className="truncate">Hors ligne · données locales</span>
    </span>
  )
}

function LoadingScreen({ error, onRetry }) {
  return (
    <div className="relative min-h-screen text-text-primary">
      <main className="relative z-10 mx-auto flex min-h-screen w-full max-w-md items-center px-4">
        <div className="glass w-full p-6 text-center">
          <div className="glass-pill mx-auto flex h-12 w-12 items-center justify-center">
            <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/20 border-t-white" aria-hidden="true" />
          </div>
          <h1 className="mt-5 text-lg font-semibold">Chargement…</h1>
          {error ? (
            <>
              <p className="mt-4 rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger-text">{error}</p>
              <GlassButton onClick={onRetry} className="mt-5 px-6">
                Réessayer
              </GlassButton>
            </>
          ) : null}
        </div>
      </main>
    </div>
  )
}

function App() {
  const userId = useUserId()
  const isScrollingDown = useScrollDirection()
  const sync = useSync(userId)
  const [tab, setTab] = useState('dashboard')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isPlanModalOpen, setIsPlanModalOpen] = useState(false)
  const [photoViewerItem, setPhotoViewerItem] = useState(null)
  const [timelapseOpen, setTimelapseOpen] = useState(false)
  const [photoFlow, setPhotoFlow] = useState(null)
  const [photoFocusDate, setPhotoFocusDate] = useState(null)
  const [addModalDate, setAddModalDate] = useState(null)
  const [isSharing, setIsSharing] = useState(false)
  const [pendingShare, setPendingShare] = useState(null)
  const { show: showToast } = useToast()

  const { settings, updateSettings } = sync
  const latest = sync.entries[0]
  // Stats du défi (source unique), transmises aux écrans.
  const stats = useChallengeStats(sync)

  // Plan : un seul lieu d'édition, la carte Plan de Progrès (qui ouvre le planificateur).
  // Accueil et Réglages y renvoient (changement d'onglet + défilement jusqu'à la carte).
  const openPlanModal = useCallback(() => setIsPlanModalOpen(true), [])
  const [focusPlan, setFocusPlan] = useState(false)
  const clearPlanFocus = useCallback(() => setFocusPlan(false), [])
  const closePlanModal = () => {
    setIsPlanModalOpen(false)
    if (!settings.planSetupComplete && settings.weeklyPace == null) {
      updateSettings({ planSetupComplete: true })
    }
  }

  const openAddModal = useCallback((date = null) => {
    setAddModalDate(date)
    setIsModalOpen(true)
  }, [])

  const push = usePushReminders({
    userId,
    settings,
    db: sync.db,
    ready: sync.hasLoaded && !sync.isLoading,
  })

  useDailyReminder({
    userId,
    settings,
    entries: sync.entries,
    onAdd: openAddModal,
    ready: sync.hasLoaded && !sync.isLoading,
    // Push actif sur cet appareil : le serveur envoie la notification, l'app se contente d'un toast.
    pushActive: push.status === 'subscribed',
  })

  // Badges (calculés) + célébration des nouveaux, une seule fois par appareil.
  const badges = useMemo(
    () =>
      computeBadges({
        entries: sync.entries,
        settings,
        photos: sync.photosByDate,
        measurements: sync.measurements,
      }),
    [sync.entries, settings, sync.photosByDate, sync.measurements],
  )
  const blockingDialogOpen = useBlockingDialogOpen()
  const { toCelebrate, dismiss: dismissCelebration } = useBadgeCelebration({
    badges,
    userId,
    ready: sync.hasLoaded && !sync.isLoading,
    canInitSeen: canInitSeenBadges(sync.syncStatus),
  })

  // Collection de cartes : déblocage selon l'objectif, révélation des nouvelles (une fois par appareil).
  const heroCards = useMemo(() => computeHeroCards(stats, settings), [stats, settings])
  const { toCelebrate: cardsToReveal, dismiss: dismissCardReveal } = useCardReveal({
    cards: heroCards,
    userId,
    ready: sync.hasLoaded && !sync.isLoading,
    canInitSeen: canInitSeenBadges(sync.syncStatus),
  })
  const cardImages = useCardImages(sync.cardImageUrls, sync.refreshCardImageUrls)
  const { renameHeroCard, uploadCardImage, removeCardImage } = sync
  const collection = useMemo(
    () => ({
      cards: heroCards,
      hint: heroCollectionHint(stats),
      imageUrls: cardImages.urls,
      onImageError: cardImages.onError,
      actions: {
        rename: renameHeroCard,
        upload: uploadCardImage,
        remove: removeCardImage,
        cloudAvailable: Boolean(sync.db),
      },
    }),
    [heroCards, stats, cardImages, renameHeroCard, uploadCardImage, removeCardImage, sync.db],
  )

  const closeAddModal = useCallback(() => {
    setIsModalOpen(false)
    setAddModalDate(null)
  }, [])

  const changeTab = useCallback((nextTab) => {
    setTab(nextTab)
    setPhotoFocusDate(null)
  }, [])

  useShortcuts({
    enabled: sync.hasLoaded,
    onAdd: () => openAddModal(),
    onTab: (index) => {
      changeTab(tabs[index].id)
      window.scrollTo(0, 0)
    },
  })

  const goToPlan = useCallback(() => {
    changeTab('progress')
    setFocusPlan(true)
  }, [changeTab])

  const { hasPhotoForDate, deleteDailyPhoto, isSupabaseConfigured } = sync

  const photos = useMemo(() => listPhotos(sync.photosByDate, sync.entries), [sync.photosByDate, sync.entries])
  const { refreshPhotoUrls: refreshUrls } = sync
  const [isRefreshingUrls, setIsRefreshingUrls] = useState(false)
  // Photo sans URL signée : un seul rafraîchissement (appels concurrents mutualisés dans useSync).
  const refreshPhotoUrls = useCallback(async () => {
    setIsRefreshingUrls(true)
    try {
      await refreshUrls()
    } catch {
      showToast('Impossible de recharger les photos.', { tone: 'error' })
    } finally {
      setIsRefreshingUrls(false)
    }
  }, [refreshUrls, showToast])

  const finishShare = useCallback(
    (result) => {
      if (result === 'needs-gesture') return false
      if (result === 'downloaded') showToast('Image téléchargée')
      return true
    },
    [showToast],
  )

  // Verrou synchrone : deux touchers dans la même frame ne composent qu'une image.
  const sharingRef = useRef(false)
  const sharePair = useCallback(
    async (pair, stats) => {
      if (!pair?.after || sharingRef.current) return
      sharingRef.current = true
      const key = `${pair.before.date}|${pair.after.date}`
      try {
        // iOS : le partage a été refusé faute de geste frais ; ce toucher partage le fichier déjà composé.
        if (pendingShare?.key === key) {
          const result = await shareOrDownload(pendingShare.file)
          if (finishShare(result)) setPendingShare(null)
          return
        }

        setIsSharing(true)
        // Une seule re-signature, partagée par les deux photos (URL absente ou expirée).
        let refreshed = null
        const refresh = () => (refreshed ??= refreshUrls())
        const [beforeBlob, afterBlob] = await Promise.all([
          fetchPhotoBlob(pair.before, { refresh }),
          fetchPhotoBlob(pair.after, { refresh }),
        ])
        const blob = await composeShareImage({
          beforeBlob,
          afterBlob,
          beforeLabel: `Avant · ${formatDateCompact(pair.before.date)}`,
          afterLabel: `Après · ${formatDateCompact(pair.after.date)}`,
          caption: buildShareCaption(stats, settings.unit),
        })
        const file = makeShareFile(blob, pair.after.date)
        const result = await shareOrDownload(file)
        if (!finishShare(result)) setPendingShare({ key, file })
      } catch (shareError) {
        showToast(
          shareError instanceof PhotoUnavailableError ? shareError.message : 'Impossible de créer l’image à partager.',
          { tone: 'error' },
        )
      } finally {
        setIsSharing(false)
        sharingRef.current = false
      }
    },
    [pendingShare, finishShare, refreshUrls, settings.unit, showToast],
  )

  const ghostUrlForDate = useCallback((date) => ghostFor(photos, date)?.url ?? null, [photos])

  // Ajout / remplacement / recadrage : un seul flux guidé (source -> cadrage avec fantôme -> envoi).
  const addPhoto = useCallback((date) => {
    setPhotoFocusDate(date)
    setPhotoFlow({ date, recropUrl: null })
  }, [])
  const replacePhoto = useCallback((date) => setPhotoFlow({ date, recropUrl: null }), [])
  const recropPhoto = useCallback((item) => {
    if (item?.url) setPhotoFlow({ date: item.date, recropUrl: item.url })
  }, [])
  const closePhotoFlow = useCallback(() => setPhotoFlow(null), [])

  const deletePhoto = useCallback(
    async (date) => {
      try {
        await deleteDailyPhoto(date)
        showToast('Photo supprimée')
      } catch (deleteError) {
        showToast(deleteError.message || 'Impossible de supprimer la photo.', { tone: 'error' })
      }
    },
    [deleteDailyPhoto, showToast],
  )

  // Journal : ouvre l'onglet Photos sur ce jour ; sans photo, lance l'ajout pour cette date.
  const handlePhotoPress = useCallback(
    (entry) => {
      setTab('photos')
      setPhotoFocusDate(entry.date)
      // Sans Supabase, l'onglet affiche l'état explicatif : pas de sélecteur de fichier.
      if (isSupabaseConfigured && !hasPhotoForDate(entry.date)) setPhotoFlow({ date: entry.date, recropUrl: null })
    },
    [hasPhotoForDate, isSupabaseConfigured],
  )

  // Photos : pas de FAB (il masquerait les vignettes récentes ; l'écran a son propre bouton principal).
  const showFab = tab !== 'settings' && tab !== 'photos'

  const openTimelapse = useCallback(() => setTimelapseOpen(true), [])
  const closeTimelapse = useCallback(() => setTimelapseOpen(false), [])

  const activeScreen = useMemo(() => {
    switch (tab) {
      case 'log':
        return (
          <LogScreen
            {...sync}
            stats={stats}
            unit={settings.unit}
            onAdd={openAddModal}
            onPhotoPress={handlePhotoPress}
            hasPhotoForDate={sync.hasPhotoForDate}
          />
        )
      case 'photos':
        return (
          <PhotosScreen
            entries={sync.entries}
            settings={settings}
            stats={stats}
            photosByDate={sync.photosByDate}
            isSupabaseConfigured={sync.isSupabaseConfigured}
            focusDate={photoFocusDate}
            onAddPhoto={addPhoto}
            onReplacePhoto={replacePhoto}
            onDeletePhoto={deletePhoto}
            onViewPhoto={setPhotoViewerItem}
            onRecropPhoto={recropPhoto}
            onShare={sharePair}
            onPlay={openTimelapse}
            sharing={isSharing}
            sharePendingKey={pendingShare?.key ?? null}
            refreshing={isRefreshingUrls}
            onRefreshUrls={refreshPhotoUrls}
          />
        )
      case 'progress':
        return (
          <ProgressScreen
            entries={sync.entries}
            settings={settings}
            stats={stats}
            onAdd={openAddModal}
            onEditPlan={openPlanModal}
            focusPlan={focusPlan}
            onPlanFocused={clearPlanFocus}
            onOpenSettings={() => changeTab('settings')}
            measurements={sync.measurements}
            onSaveMeasurement={sync.saveMeasurement}
            onDeleteMeasurements={sync.deleteMeasurements}
            badges={badges}
            photos={photos}
            refreshPhotoUrls={refreshUrls}
            collection={collection}
          />
        )
      case 'settings':
        return (
          <SettingsScreen
            entriesApi={sync}
            settings={settings}
            stats={stats}
            updateSettings={updateSettings}
            onGoToPlan={goToPlan}
            push={push}
          />
        )
      default:
        return (
          <DashboardScreen
            entries={sync.entries}
            settings={settings}
            stats={stats}
            onAdd={() => openAddModal()}
            onGoToPlan={goToPlan}
            reviewData={{ photosByDate: sync.photosByDate, measurements: sync.measurements, badges, userId }}
            onSaveMeasurement={sync.saveMeasurement}
          />
        )
    }
  }, [
    tab,
    sync,
    push,
    settings,
    updateSettings,
    openPlanModal,
    goToPlan,
    focusPlan,
    clearPlanFocus,
    openAddModal,
    handlePhotoPress,
    photoFocusDate,
    addPhoto,
    replacePhoto,
    deletePhoto,
    recropPhoto,
    sharePair,
    openTimelapse,
    isSharing,
    pendingShare,
    isRefreshingUrls,
    refreshPhotoUrls,
    badges,
    userId,
    stats,
    changeTab,
    photos,
    refreshUrls,
    collection,
  ])

  // Données locales affichées tout de suite ; écran de chargement seulement sans données locales (≤ 1,5 s).
  if (!sync.hasLoaded) {
    return <LoadingScreen error={sync.error} onRetry={sync.reload} />
  }

  // Célébrations (cartes puis badges) différées tant qu'un autre dialogue est ouvert.
  const celebrationsHeld = blockingDialogOpen || isModalOpen || Boolean(photoFlow) || isPlanModalOpen
  const photoViewerPhoto = photoViewerItem ? sync.getPhotoForDate(photoViewerItem.date) : null

  return (
    <div className="relative min-h-screen text-text-primary lg:pl-60">
      <Sidebar
        current={tab}
        onChange={changeTab}
        footer={
          <>
            <SyncStatusPill status={sync.syncStatus} />
            <InstallAppTutorial variant="sidebar" />
          </>
        }
      />
      <main className="relative z-10 mx-auto w-full max-w-md px-4 pb-[calc(var(--nav-h)+56px+16px)] pt-4 lg:max-w-[1080px] lg:px-8 lg:pb-12 lg:pt-8">
        <InstallAppTutorial leading={tab === 'dashboard' ? <SyncStatusPill status={sync.syncStatus} /> : null} />
        {sync.error ? (
          <div className="mb-3 rounded-2xl border border-danger/20 bg-danger/10 px-4 py-3 text-[13px] leading-relaxed text-danger-text">
            {sync.error}
          </div>
        ) : null}
        <PageTransition tabKey={tab}>{activeScreen}</PageTransition>
      </main>

      {showFab ? (
        <button
          type="button"
          onClick={() => openAddModal()}
          className="fab lg:!hidden"
          data-hidden={isScrollingDown}
          aria-label="Ajouter une pesée"
        >
          +
        </button>
      ) : null}

      <BottomNav current={tab} onChange={changeTab} />

      <AddWeightModal
        key={isModalOpen ? `add-${addModalDate ?? 'today'}` : 'add-closed'}
        isOpen={isModalOpen}
        unit={settings.unit}
        onClose={closeAddModal}
        onSave={sync.addEntry}
        initial={addModalDate ? { date: addModalDate } : null}
        lastWeight={latest?.weight ?? null}
        getPhotoForDate={sync.getPhotoForDate}
        getGhostUrl={ghostUrlForDate}
        isSaving={sync.isSaving}
        isSupabaseConfigured={sync.isSupabaseConfigured}
        entries={sync.entries}
      />
      <AddPhotoFlow
        key={photoFlow ? `flow-${photoFlow.date}-${photoFlow.recropUrl ? 'recrop' : 'pick'}` : 'flow-closed'}
        open={Boolean(photoFlow)}
        date={photoFlow?.date}
        recropUrl={photoFlow?.recropUrl}
        photos={photos}
        onUpload={sync.uploadDailyPhoto}
        onRefreshUrls={refreshUrls}
        onClose={closePhotoFlow}
      />
      {timelapseOpen ? (
        <PhotoTimelapse photos={photos} unit={settings.unit} onClose={closeTimelapse} />
      ) : null}
      <PhotoViewerModal
        key={photoViewerItem ? `photo-${photoViewerItem.date}` : 'photo-closed'}
        isOpen={Boolean(photoViewerItem && photoViewerPhoto)}
        onClose={() => setPhotoViewerItem(null)}
        date={photoViewerItem?.date}
        photoUrl={photoViewerPhoto?.url}
        weight={photoViewerItem?.weight}
        unit={settings.unit}
      />
      <CardRevealOverlay cards={celebrationsHeld ? [] : cardsToReveal} imageUrls={cardImages.urls} onDismiss={dismissCardReveal} />
      <CelebrationSheet
        badges={celebrationsHeld || cardsToReveal.length ? [] : toCelebrate}
        onDismiss={dismissCelebration}
      />
      <WeightPlanModal
        key={`plan-${settings.weeklyPace ?? 'new'}-${isPlanModalOpen}`}
        isOpen={isPlanModalOpen}
        onClose={closePlanModal}
        onSave={updateSettings}
        onRemove={() =>
          updateSettings({
            weeklyPace: null,
            planSetupComplete: true,
            planStartDate: null,
            planStartWeight: null,
          })
        }
        startWeight={settings.planStartWeight ?? latest?.weight}
        targetWeight={settings.targetWeight}
        startDate={settings.planStartDate ?? latest?.date}
        weeklyPace={settings.weeklyPace}
        unit={settings.unit}
      />
    </div>
  )
}

export default App
