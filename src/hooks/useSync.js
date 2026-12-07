import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { format } from 'date-fns'
import { createSupabaseClient, isSupabaseConfigured, PHOTO_BUCKET } from '../lib/supabase'
import { createSignedPhotoUrl, photoStoragePath } from '../utils/photo'
import { listMeasurements, normalizeMeasurement } from '../utils/measurements'
import { cardImagePath, normalizeHeroCardName } from '../utils/heroCards'
import { convertSettingsUnit, convertWeightValue } from '../utils/units'
import {
  defaultSettings,
  mergeEntries,
  mergeForLoad,
  mergeForSave,
  mergeSettings,
  normalizeSettings,
  pruneMarkers,
  sameTombstones,
  settingsForImport,
  editEntryById,
  sortByDateDesc,
  updateSyncMarkers,
  upsertEntryByDate,
} from '../utils/syncMerge'
import { createSaveQueue } from '../utils/saveQueue'
import { createSingleFlight } from '../utils/singleFlight'
import { createLoadGate } from '../utils/loadGate'

const API_ENDPOINT = '/api/sync'
const LEGACY_ENTRIES_KEY = 'wt_entries'
const LEGACY_SETTINGS_KEY = 'wt_settings'
const USER_ENTRIES_PREFIX = 'wt_entries:'
const USER_SETTINGS_PREFIX = 'wt_settings:'
const USER_PHOTOS_PREFIX = 'wt_photos:'
const USER_UNSYNCED_PREFIX = 'wt_unsynced:'
const BACKGROUND_REFRESH_MIN_MS = 30 * 1000
// Sans données locales : écran de chargement au plus ce délai, puis l'app (le cloud complète ensuite).
const EMPTY_LOCAL_MAX_WAIT_MS = 1500

export { defaultSettings }

const photoUnavailableMessage = 'Photos indisponibles hors connexion au cloud.'
export const cardImageUnavailableMessage = 'Les images des cartes nécessitent la connexion au cloud.'
// Même chemin à chaque remplacement : cache court pour qu'une nouvelle image ne soit pas masquée.
const CARD_IMAGE_CACHE_SECONDS = '60'

function formatStorageError(error) {
  const message = error?.message ?? ''
  if (/bucket not found/i.test(message)) {
    return 'Bucket Storage « progress-photos » introuvable. Créez-le dans Supabase (Storage) ou exécutez supabase/storage.sql.'
  }
  return message || 'Impossible d’enregistrer la photo.'
}

function normalizeEntries(items) {
  if (!Array.isArray(items)) return []

  return sortByDateDesc(
    items
      .filter((entry) => entry && entry.id && entry.date && Number.isFinite(Number(entry.weight)))
      .map((entry) => ({
        ...entry,
        weight: Number(entry.weight),
        note: entry.note ?? '',
        createdAt: entry.createdAt ?? Date.now(),
      })),
  )
}

function normalizePhotosMap(raw) {
  if (!raw || typeof raw !== 'object') return {}
  return Object.fromEntries(
    Object.entries(raw).filter(([date, photo]) => date && photo?.storagePath),
  )
}

function sameEntryIds(a, b) {
  if (a.length !== b.length) return false
  const ids = new Set(a.map((entry) => entry.id))
  return b.every((entry) => ids.has(entry.id))
}

/** Faut-il renvoyer le résultat fusionné au cloud ? (ids, réglages ou marqueurs différents) */
function needsCloudResave(mergedEntries, mergedSettings, cloud) {
  const { deletedEntries: mergedDeleted, restoredEntries: mergedRestored, ...mergedRest } = mergedSettings
  const {
    deletedEntries: cloudDeleted,
    restoredEntries: cloudRestored,
    ...cloudRest
  } = normalizeSettings(cloud.settings ?? defaultSettings)
  return (
    !sameEntryIds(mergedEntries, cloud.entries) ||
    JSON.stringify(mergedRest) !== JSON.stringify(cloudRest) ||
    !sameTombstones(mergedDeleted, cloudDeleted) ||
    !sameTombstones(mergedRestored, cloudRestored)
  )
}

function readFromStorage(key) {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function writeToStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Best-effort local cache.
  }
}

function removeFromStorage(key) {
  try {
    window.localStorage.removeItem(key)
  } catch {
    // Best-effort.
  }
}

function getLocalEntriesKey(userId) {
  return `${USER_ENTRIES_PREFIX}${userId}`
}

function getLocalSettingsKey(userId) {
  return `${USER_SETTINGS_PREFIX}${userId}`
}

function getLocalPhotosKey(userId) {
  return `${USER_PHOTOS_PREFIX}${userId}`
}

// Drapeau « changements locaux non synchronisés » : posé quand une sauvegarde cloud échoue.
function getUnsyncedKey(userId) {
  return `${USER_UNSYNCED_PREFIX}${userId}`
}

function hasUnsyncedChanges(userId) {
  return readFromStorage(getUnsyncedKey(userId)) === true
}

function setUnsyncedChanges(userId, value) {
  if (value) writeToStorage(getUnsyncedKey(userId), true)
  else removeFromStorage(getUnsyncedKey(userId))
}

function readLocalEntries(userId) {
  const userEntries = readFromStorage(getLocalEntriesKey(userId))
  if (Array.isArray(userEntries) && userEntries.length > 0) {
    return normalizeEntries(userEntries)
  }
  const legacy = readFromStorage(LEGACY_ENTRIES_KEY)
  return Array.isArray(legacy) ? normalizeEntries(legacy) : []
}

function readLocalSettings(userId) {
  const userSettings = readFromStorage(getLocalSettingsKey(userId))
  if (userSettings) return normalizeSettings(userSettings)
  return normalizeSettings(readFromStorage(LEGACY_SETTINGS_KEY))
}

function readLocalPhotos(userId) {
  return normalizePhotosMap(readFromStorage(getLocalPhotosKey(userId)))
}

function storeLocalEntries(userId, entries) {
  writeToStorage(getLocalEntriesKey(userId), normalizeEntries(entries))
}

function storeLocalSettings(userId, settings) {
  writeToStorage(getLocalSettingsKey(userId), normalizeSettings(settings))
}

function storeLocalPhotos(userId, photosByDate) {
  writeToStorage(getLocalPhotosKey(userId), normalizePhotosMap(photosByDate))
}

function clearLegacyStorage() {
  removeFromStorage(LEGACY_ENTRIES_KEY)
  removeFromStorage(LEGACY_SETTINGS_KEY)
}

async function fetchCloudData(userId) {
  const response = await fetch(`${API_ENDPOINT}?userId=${encodeURIComponent(userId)}`, {
    headers: { Accept: 'application/json' },
  })

  if (!response.ok) {
    throw new Error('Unable to load cloud data')
  }

  const data = await response.json()
  return {
    entries: normalizeEntries(data.entries),
    settings: data.settings ? normalizeSettings(data.settings) : null,
  }
}

async function saveCloudData(userId, entries, settings) {
  const response = await fetch(API_ENDPOINT, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ userId, entries: normalizeEntries(entries), settings: normalizeSettings(settings) }),
  })

  if (!response.ok) {
    throw new Error('Unable to save cloud data')
  }
}

function rowToEntry(row) {
  return {
    id: row.id,
    date: row.date,
    weight: Number(row.weight),
    note: row.note ?? '',
    createdAt: Number(row.created_at),
  }
}

/** Entrées + réglages seulement (lecture avant écriture d'une sauvegarde). */
async function fetchSupabaseCore(db, userId) {
  const [entriesResult, settingsResult] = await Promise.all([
    db.from('entries').select('*').eq('user_id', userId).order('date', { ascending: false }),
    db.from('user_settings').select('settings').eq('user_id', userId).maybeSingle(),
  ])

  if (entriesResult.error) throw entriesResult.error
  if (settingsResult.error) throw settingsResult.error

  return {
    entries: normalizeEntries((entriesResult.data ?? []).map(rowToEntry)),
    settings: settingsResult.data?.settings ? normalizeSettings(settingsResult.data.settings) : null,
  }
}

async function fetchSupabaseData(db, userId) {
  const [{ entries, settings }, photosResult] = await Promise.all([
    fetchSupabaseCore(db, userId),
    db.from('daily_photos').select('date, storage_path').eq('user_id', userId),
  ])

  if (photosResult.error) throw photosResult.error

  const photosByDate = {}

  for (const row of photosResult.data ?? []) {
    photosByDate[row.date] = { storagePath: row.storage_path, url: null }
  }

  await hydratePhotoUrls(db, photosByDate)

  return { entries, settings, photosByDate }
}

async function hydratePhotoUrls(db, photosByDate) {
  if (!db) return

  await Promise.all(
    Object.values(photosByDate).map(async (photo) => {
      if (!photo.storagePath) return
      try {
        photo.url = await createSignedPhotoUrl(db, photo.storagePath)
      } catch {
        photo.url = null
      }
    }),
  )
}

async function saveSupabaseData(db, userId, entries, settings) {
  const normalizedEntries = normalizeEntries(entries)
  const normalizedSettings = normalizeSettings(settings)

  const { data: existingRows, error: existingError } = await db
    .from('entries')
    .select('id')
    .eq('user_id', userId)

  if (existingError) throw existingError

  const existingIds = new Set((existingRows ?? []).map((row) => row.id))
  const nextIds = new Set(normalizedEntries.map((entry) => entry.id))
  const idsToDelete = [...existingIds].filter((id) => !nextIds.has(id))

  if (idsToDelete.length) {
    const { error } = await db.from('entries').delete().in('id', idsToDelete)
    if (error) throw error
  }

  if (normalizedEntries.length) {
    const rows = normalizedEntries.map((entry) => ({
      id: entry.id,
      user_id: userId,
      date: entry.date,
      weight: entry.weight,
      note: entry.note ?? '',
      created_at: entry.createdAt ?? Date.now(),
      updated_at: new Date().toISOString(),
    }))

    const { error } = await db.from('entries').upsert(rows)
    if (error) throw error
  } else {
    const { error } = await db.from('entries').delete().eq('user_id', userId)
    if (error) throw error
  }

  const { error: settingsError } = await db.from('user_settings').upsert({
    user_id: userId,
    settings: normalizedSettings,
    updated_at: new Date().toISOString(),
  })

  if (settingsError) throw settingsError
}

async function uploadPhotoToSupabase(db, userId, date, blob) {
  const storagePath = photoStoragePath(userId, date)

  const { error: uploadError } = await db.storage.from(PHOTO_BUCKET).upload(storagePath, blob, {
    upsert: true,
    contentType: 'image/webp',
    cacheControl: '3600',
  })

  if (uploadError) {
    throw new Error(formatStorageError(uploadError))
  }

  const { error: metaError } = await db.from('daily_photos').upsert({
    user_id: userId,
    date,
    storage_path: storagePath,
    updated_at: new Date().toISOString(),
  })

  if (metaError) throw metaError

  const url = await createSignedPhotoUrl(db, storagePath)
  return { storagePath, url }
}

async function deletePhotoFromSupabase(db, userId, date, storagePath) {
  if (storagePath) {
    const { error: storageError } = await db.storage.from(PHOTO_BUCKET).remove([storagePath])
    if (storageError) throw storageError
  }

  const { error } = await db.from('daily_photos').delete().eq('user_id', userId).eq('date', date)
  if (error) throw error
}

async function deleteAllPhotosFromSupabase(db, userId, photosByDate) {
  const paths = Object.values(photosByDate)
    .map((photo) => photo.storagePath)
    .filter(Boolean)

  if (paths.length) {
    const { error: storageError } = await db.storage.from(PHOTO_BUCKET).remove(paths)
    if (storageError) throw storageError
  }

  const { error } = await db.from('daily_photos').delete().eq('user_id', userId)
  if (error) throw error
}

function createEntry(entry) {
  return {
    id: crypto.randomUUID(),
    date: entry.date ?? format(new Date(), 'yyyy-MM-dd'),
    weight: Number(entry.weight),
    note: entry.note?.trim() ?? '',
    createdAt: Date.now(),
  }
}

function useSync(userId) {
  const [entries, setEntriesState] = useState([])
  const [settings, setSettingsState] = useState(defaultSettings)
  // Source de vérité synchrone (entrées / réglages) : une sauvegarde mise en attente repart de l'état
  // le plus récent, même avant le rendu (ex. juste après la fusion du premier chargement cloud).
  const entriesRef = useRef(entries)
  const settingsRef = useRef(settings)
  const setEntries = useCallback((next) => {
    entriesRef.current = next
    setEntriesState(next)
  }, [])
  const setSettings = useCallback((next) => {
    settingsRef.current = next
    setSettingsState(next)
  }, [])
  // Premier chargement cloud en cours : les sauvegardes attendent sa fin (puis s'appliquent sur l'état
  // fusionné). Sinon un local périmé, ou les réglages par défaut d'un appareil neuf affichés après le
  // délai de 1,5 s, écraseraient des réglages cloud plus récents. Cloud en échec : la porte s'ouvre (hors ligne).
  const [loadGate] = useState(() => {
    const gate = createLoadGate()
    if (userId) gate.close()
    return gate
  })
  const [photosByDate, setPhotosByDate] = useState({})
  // Source de vérité synchrone des photos : mise à jour en même temps que l'état (pas d'effet),
  // pour que deux opérations enchaînées (envoi puis persist) ne repartent pas d'une table périmée.
  const photosRef = useRef(photosByDate)
  const [isLoading, setIsLoading] = useState(Boolean(userId))
  const [hasLoaded, setHasLoaded] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [storageMode, setStorageMode] = useState(isSupabaseConfigured ? 'supabase' : 'cloud')
  const [error, setError] = useState('')
  const [syncStatus, setSyncStatus] = useState(isSupabaseConfigured ? 'cloud' : 'local-unconfigured')

  const db = useMemo(() => createSupabaseClient(userId), [userId])
  // Une sauvegarde cloud à la fois ; les demandes rapprochées sont fusionnées (la plus récente gagne).
  const [saveQueue] = useState(createSaveQueue)
  const persistSeqRef = useRef(0)
  const savingCountRef = useRef(0)
  const lastLoadRef = useRef(0)
  const loadingRef = useRef(false)

  const beginSave = useCallback(() => {
    savingCountRef.current += 1
    setIsSaving(true)
  }, [])

  const endSave = useCallback(() => {
    savingCountRef.current = Math.max(0, savingCountRef.current - 1)
    if (savingCountRef.current === 0) setIsSaving(false)
  }, [])

  /** Sauvegarde lecture-fusion-écriture, sérialisée : renvoie le résultat effectivement écrit. */
  const saveMerged = useCallback(
    (local) =>
      saveQueue.enqueue(async () => {
        const cloud = db ? await fetchSupabaseCore(db, userId) : await fetchCloudData(userId)
        const merged = mergeForSave(local, cloud)
        if (db) {
          await saveSupabaseData(db, userId, merged.entries, merged.settings)
        } else {
          await saveCloudData(userId, merged.entries, merged.settings)
        }
        return merged
      }),
    [saveQueue, db, userId],
  )

  const applyMerged = useCallback(
    (merged, current) => {
      const nextEntries = normalizeEntries(merged.entries)
      const nextSettings = normalizeSettings(merged.settings)
      if (JSON.stringify(nextEntries) !== JSON.stringify(current.entries)) {
        setEntries(nextEntries)
        storeLocalEntries(userId, nextEntries)
      }
      if (JSON.stringify(nextSettings) !== JSON.stringify(current.settings)) {
        setSettings(nextSettings)
        storeLocalSettings(userId, nextSettings)
      }
    },
    [userId, setEntries, setSettings],
  )

  const loadData = useCallback(
    async (options) => {
      if (!userId) return
      const background = Boolean(options?.background)
      // Pas de rafraîchissement discret pendant un chargement ou une sauvegarde en cours.
      if (background && (loadingRef.current || savingCountRef.current > 0)) return

      loadingRef.current = true
      lastLoadRef.current = Date.now()
      const seqAtStart = persistSeqRef.current
      const isStale = () => persistSeqRef.current !== seqAtStart

      const now = Date.now()
      const localEntries = readLocalEntries(userId)
      const localSettings = mergeSettings(readLocalSettings(userId), null, now)
      const localPhotos = readLocalPhotos(userId)
      // Données à afficher si le cloud échoue : le local, ou la fusion si elle a déjà eu lieu.
      let fallback = { entries: localEntries, settings: localSettings, photos: localPhotos }
      const showLocal = () => {
        setEntries(localEntries)
        setSettings(localSettings)
        photosRef.current = localPhotos
        setPhotosByDate(localPhotos)
        setHasLoaded(true)
      }
      let emptyLocalTimer = null

      if (!background) {
        loadGate.close()
        // isLoading reste vrai jusqu'au cloud (rappels / badges attendent des données fiables),
        // mais l'app affiche tout de suite les données locales : jamais bloquée hors ligne.
        setIsLoading(true)
        setError('')
        const hasLocal =
          localEntries.length > 0 ||
          JSON.stringify(localSettings) !== JSON.stringify(defaultSettings) ||
          Object.keys(localPhotos).length > 0
        if (hasLocal) {
          showLocal()
        } else {
          setHasLoaded(false)
          // Affiche l'app (valeurs par défaut) sans attendre ; les sauvegardes, elles, attendent le cloud.
          emptyLocalTimer = window.setTimeout(() => {
            if (!isStale()) showLocal()
          }, EMPTY_LOCAL_MAX_WAIT_MS)
        }
      }

      try {
        const cloud = db ? await fetchSupabaseData(db, userId) : await fetchCloudData(userId)
        // Un persist a eu lieu pendant le chargement : il fait sa propre fusion avec le cloud.
        if (isStale()) return

        // Changements locaux pas encore synchronisés : le local l'emporte (sinon le cloud écrase les réglages).
        const hasUnsynced = hasUnsyncedChanges(userId)
        const merged = mergeForLoad(
          { entries: localEntries, settings: localSettings },
          cloud,
          { hasUnsynced, now },
        )
        const mergedSettings = normalizeSettings(merged.settings)
        let mergedEntries = merged.entries
        let finalSettings = mergedSettings
        const cloudPhotos = cloud.photosByDate ?? {}
        const mergedPhotos = db && Object.keys(cloudPhotos).length > 0 ? cloudPhotos : localPhotos

        storeLocalEntries(userId, mergedEntries)
        storeLocalSettings(userId, mergedSettings)
        storeLocalPhotos(userId, mergedPhotos)
        clearLegacyStorage()
        fallback = { entries: mergedEntries, settings: mergedSettings, photos: mergedPhotos }

        const cloudWasEmpty =
          cloud.entries.length === 0 && !cloud.settings && Object.keys(cloudPhotos).length === 0
        const hasLocalData =
          localEntries.length > 0 ||
          JSON.stringify(localSettings) !== JSON.stringify(defaultSettings) ||
          (db && Object.keys(localPhotos).length > 0)

        if (
          hasUnsynced ||
          (cloudWasEmpty && hasLocalData) ||
          needsCloudResave(mergedEntries, mergedSettings, cloud)
        ) {
          beginSave()
          try {
            const saved = await saveMerged({ entries: mergedEntries, settings: mergedSettings })
            setUnsyncedChanges(userId, false)
            mergedEntries = normalizeEntries(saved.entries)
            finalSettings = normalizeSettings(saved.settings)
          } finally {
            endSave()
          }
          if (isStale()) return
          storeLocalEntries(userId, mergedEntries)
          storeLocalSettings(userId, finalSettings)
        }

        setEntries(mergedEntries)
        setSettings(finalSettings)
        photosRef.current = mergedPhotos
        setPhotosByDate(mergedPhotos)
        setStorageMode(db ? 'supabase' : 'cloud')
        setSyncStatus('cloud')
        setHasLoaded(true)
      } catch (loadError) {
        if (isStale()) return
        storeLocalEntries(userId, fallback.entries)
        storeLocalSettings(userId, fallback.settings)
        storeLocalPhotos(userId, fallback.photos)
        setEntries(fallback.entries)
        setSettings(fallback.settings)
        photosRef.current = fallback.photos
        setPhotosByDate(fallback.photos)
        setStorageMode('local')
        setSyncStatus(db ? 'local-offline' : 'local-unconfigured')
        setHasLoaded(true)
        console.error('Cloud sync failed:', loadError)
      } finally {
        loadingRef.current = false
        if (emptyLocalTimer) window.clearTimeout(emptyLocalTimer)
        if (!background) {
          setIsLoading(false)
          setHasLoaded(true)
          loadGate.open()
        }
      }
    },
    [userId, db, saveMerged, beginSave, endSave, loadGate, setEntries, setSettings],
  )

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      loadData()
    }, 0)

    return () => window.clearTimeout(timeoutId)
  }, [loadData])

  // Retour au premier plan : rafraîchissement discret (sans écran de chargement), au plus toutes les 30 s.
  useEffect(() => {
    if (!userId) return undefined
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastLoadRef.current < BACKGROUND_REFRESH_MIN_MS) return
      if (savingCountRef.current > 0) return
      loadData({ background: true })
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [userId, loadData])

  /** Applique une table de photos : ref (synchrone) + état + cache local. */
  const commitPhotos = useCallback(
    (next) => {
      const normalized = normalizePhotosMap(next)
      photosRef.current = normalized
      setPhotosByDate(normalized)
      if (userId) storeLocalPhotos(userId, normalized)
      return normalized
    },
    [userId],
  )

  const persist = useCallback(
    async (nextEntries, nextSettings, nextPhotos, { restoreAdded = false } = {}) => {
      if (!userId) {
        setStorageMode('local')
        setSyncStatus(db ? 'local-offline' : 'local-unconfigured')
        return
      }

      const now = Date.now()
      const sortedEntries = normalizeEntries(nextEntries)
      const baseSettings = normalizeSettings(nextSettings)
      const entryMarkers = updateSyncMarkers(baseSettings, entriesRef.current, sortedEntries, now, { restoreAdded })
      // Mensurations : mêmes marqueurs (ids UUID uniques), diff des relevés retirés / ré-ajoutés.
      const markers = updateSyncMarkers(
        entryMarkers,
        Object.values(normalizeSettings(settingsRef.current).measurements),
        Object.values(baseSettings.measurements),
        now,
        { restoreAdded },
      )
      const normalizedSettings = pruneMarkers({ ...baseSettings, ...markers }, now)
      const seq = ++persistSeqRef.current

      setEntries(sortedEntries)
      setSettings(normalizedSettings)
      // Sans table explicite : la table courante (ref), jamais celle capturée par la closure.
      commitPhotos(nextPhotos ?? photosRef.current)
      storeLocalEntries(userId, sortedEntries)
      storeLocalSettings(userId, normalizedSettings)
      beginSave()
      setError('')

      try {
        const merged = await saveMerged({ entries: sortedEntries, settings: normalizedSettings })
        setUnsyncedChanges(userId, false)
        clearLegacyStorage()
        setStorageMode(db ? 'supabase' : 'cloud')
        setSyncStatus('cloud')
        // N'applique le résultat fusionné que si aucun changement local plus récent n'a eu lieu.
        if (seq === persistSeqRef.current) {
          applyMerged(merged, { entries: sortedEntries, settings: normalizedSettings })
        }
      } catch {
        setUnsyncedChanges(userId, true)
        setStorageMode('local')
        setSyncStatus(db ? 'local-offline' : 'local-unconfigured')
      } finally {
        endSave()
      }
    },
    [userId, db, saveMerged, applyMerged, beginSave, endSave, commitPhotos, setEntries, setSettings],
  )

  const uploadDailyPhoto = useCallback(
    async (date, blob) => {
      if (!userId || !date || !blob) return null

      if (!db) {
        throw new Error(photoUnavailableMessage)
      }

      setIsSaving(true)
      setError('')

      try {
        const uploaded = await uploadPhotoToSupabase(db, userId, date, blob)
        commitPhotos({ ...photosRef.current, [date]: uploaded })
        setStorageMode('supabase')
        return uploaded
      } catch (uploadError) {
        setStorageMode('local')
        const message = uploadError.message || 'Impossible d\'envoyer la photo.'
        setError(message)
        throw new Error(message, { cause: uploadError })
      } finally {
        setIsSaving(false)
      }
    },
    [userId, db, commitPhotos],
  )

  const deleteDailyPhoto = useCallback(
    async (date) => {
      if (!userId || !date) return

      const existing = photosRef.current[date]
      if (!existing) return

      if (!db) {
        throw new Error(photoUnavailableMessage)
      }

      setIsSaving(true)
      setError('')

      try {
        await deletePhotoFromSupabase(db, userId, date, existing.storagePath)
        const nextPhotos = { ...photosRef.current }
        delete nextPhotos[date]
        commitPhotos(nextPhotos)
        setStorageMode('supabase')
      } catch (deleteError) {
        setStorageMode('local')
        setError(deleteError.message || 'Impossible de supprimer la photo.')
        throw deleteError
      } finally {
        setIsSaving(false)
      }
    },
    [userId, db, commitPhotos],
  )

  const addEntry = useCallback(
    async (entry, photoBlobArg = null) => {
      const photoBlob = photoBlobArg ?? entry.photoBlob ?? null
      await loadGate.wait()

      let nextPhotos
      if (photoBlob) {
        const uploaded = await uploadDailyPhoto(entry.date, photoBlob)
        // Table incluant la photo envoyée, passée explicitement (pas de table périmée).
        nextPhotos = uploaded ? { ...photosRef.current, [entry.date]: uploaded } : undefined
      }

      // Une pesée par jour : une nouvelle pesée à une date déjà pesée remplace l'existante.
      await persist(upsertEntryByDate(entriesRef.current, createEntry(entry)), settingsRef.current, nextPhotos)
    },
    [persist, uploadDailyPhoto, loadGate],
  )

  /** Modifie une pesée ({ weight, note, date }) ; une autre pesée à la date cible est remplacée. */
  const editEntry = useCallback(
    async (id, data) => {
      await loadGate.wait()
      await persist(editEntryById(entriesRef.current, id, data ?? {}), settingsRef.current)
    },
    [persist, loadGate],
  )

  const deleteEntries = useCallback(
    async (ids) => {
      await loadGate.wait()
      const toRemove = new Set(ids)
      const next = entriesRef.current.filter((entry) => !toRemove.has(entry.id))
      await persist(next, settingsRef.current)
    },
    [persist, loadGate],
  )

  const deleteEntry = useCallback((id) => deleteEntries([id]), [deleteEntries])

  const updateSettings = useCallback(
    async (patch) => {
      await loadGate.wait()
      await persist(entriesRef.current, { ...settingsRef.current, ...patch })
    },
    [persist, loadGate],
  )

  // --- Mensurations (settings.measurements) ---
  const measurements = useMemo(() => listMeasurements(settings.measurements), [settings.measurements])

  /** Crée (sans id) ou modifie un relevé ; renvoie le relevé enregistré. */
  const saveMeasurement = useCallback(
    async (data) => {
      const record = normalizeMeasurement({
        ...data,
        id: data.id ?? crypto.randomUUID(),
        date: data.date ?? format(new Date(), 'yyyy-MM-dd'),
        updatedAt: Date.now(),
      })
      if (!record) throw new Error('Relevé invalide')
      await loadGate.wait()
      const current = settingsRef.current
      await persist(entriesRef.current, { ...current, measurements: { ...current.measurements, [record.id]: record } })
      return record
    },
    [persist, loadGate],
  )

  const deleteMeasurements = useCallback(
    async (ids) => {
      await loadGate.wait()
      const toRemove = new Set(ids)
      const current = settingsRef.current
      const next = Object.fromEntries(
        Object.entries(current.measurements ?? {}).filter(([id]) => !toRemove.has(id)),
      )
      await persist(entriesRef.current, { ...current, measurements: next })
    },
    [persist, loadGate],
  )

  const deleteMeasurement = useCallback((id) => deleteMeasurements([id]), [deleteMeasurements])

  const clearAllData = useCallback(async () => {
    await loadGate.wait()
    const currentPhotos = photosRef.current
    if (db && Object.keys(currentPhotos).length) {
      await deleteAllPhotosFromSupabase(db, userId, currentPhotos)
    }

    const cardPaths = Object.values(settingsRef.current.heroCards ?? {})
      .map((card) => card.imagePath)
      .filter(Boolean)
    if (db && cardPaths.length) {
      await db.storage.from(PHOTO_BUCKET).remove(cardPaths)
    }

    commitPhotos({})
    // Cartes : remises à zéro avec un horodatage récent (sinon la fusion ramènerait celles du cloud).
    const now = Date.now()
    const resetCards = Object.fromEntries(Object.keys(settingsRef.current.heroCards ?? {}).map((id) => [id, { updatedAt: now }]))
    // Réglages par défaut, mais on garde les marqueurs de synchro (sinon les suppressions seraient perdues).
    await persist(
      [],
      {
        ...defaultSettings,
        deletedEntries: settingsRef.current.deletedEntries,
        restoredEntries: settingsRef.current.restoredEntries,
        heroCards: resetCards,
      },
      {},
    )
    clearLegacyStorage()
    // La clé des réglages est conservée : elle porte les tombstones jusqu'à leur synchro.
    removeFromStorage(getLocalEntriesKey(userId))
    removeFromStorage(getLocalPhotosKey(userId))
  }, [persist, userId, db, commitPhotos, loadGate])

  const clearEntries = useCallback(async () => {
    await clearAllData()
  }, [clearAllData])

  const hasPhotoForDate = useCallback(
    (date) => Boolean(photosByDate[date]?.storagePath),
    [photosByDate],
  )

  // Re-signe les URLs des photos (sans écran de chargement). Appels concurrents mutualisés ;
  // résout avec la table à jour, utilisable immédiatement (sans attendre le rendu).
  const refreshFlightRef = useRef(null)
  useEffect(() => {
    refreshFlightRef.current = createSingleFlight(async () => {
      const current = photosRef.current
      if (!db) return current
      const fresh = Object.fromEntries(Object.entries(current).map(([date, photo]) => [date, { ...photo }]))
      await hydratePhotoUrls(db, fresh)
      const merged = Object.fromEntries(
        Object.entries(photosRef.current).map(([date, photo]) => [
          date,
          fresh[date]?.storagePath === photo.storagePath && fresh[date].url ? { ...photo, url: fresh[date].url } : photo,
        ]),
      )
      return commitPhotos(merged)
    })
  }, [db, commitPhotos])
  const refreshPhotoUrls = useCallback(() => refreshFlightRef.current(), [])

  const getPhotoForDate = useCallback((date) => photosByDate[date] ?? null, [photosByDate])

  // --- Cartes de la collection (settings.heroCards + images dans le bucket des photos) ---
  // URLs signées { [cardId]: { key, url } } ; key = chemin + updatedAt (nouvelle image = nouvelle URL).
  const [cardImageUrls, setCardImageUrls] = useState({})
  const cardUrlsRef = useRef(cardImageUrls)
  const cardSignSeqRef = useRef(0)
  const signCardUrls = useCallback(
    async ({ force = false } = {}) => {
      const cards = settingsRef.current.heroCards ?? {}
      if (!db) return cardUrlsRef.current
      const seq = ++cardSignSeqRef.current
      const next = {}
      await Promise.all(
        Object.entries(cards).map(async ([id, card]) => {
          if (!card.imagePath) return
          const key = `${card.imagePath}|${card.updatedAt}`
          const known = cardUrlsRef.current[id]
          if (!force && known?.key === key && known.url) {
            next[id] = known
            return
          }
          try {
            next[id] = { key, url: await createSignedPhotoUrl(db, card.imagePath) }
          } catch {
            next[id] = { key, url: null }
          }
        }),
      )
      // Une signature plus récente a été lancée entre-temps : elle fait foi.
      if (seq !== cardSignSeqRef.current) return cardUrlsRef.current
      cardUrlsRef.current = next
      setCardImageUrls(next)
      return next
    },
    [db],
  )
  useEffect(() => {
    if (!db) return
    signCardUrls()
  }, [db, settings.heroCards, signCardUrls])

  // Re-signature (URL expirée) : appels concurrents mutualisés, comme pour les photos.
  const cardRefreshFlightRef = useRef(null)
  useEffect(() => {
    cardRefreshFlightRef.current = createSingleFlight(() => signCardUrls({ force: true }))
  }, [signCardUrls])
  const refreshCardImageUrls = useCallback(() => cardRefreshFlightRef.current?.() ?? Promise.resolve({}), [])

  const patchHeroCard = useCallback(
    (cardId, patch) => {
      const current = settingsRef.current
      const existing = current.heroCards?.[cardId] ?? {}
      const record = { ...existing, ...patch, updatedAt: Math.max(Date.now(), (existing.updatedAt ?? 0) + 1) }
      for (const [field, value] of Object.entries(record)) if (value == null || value === '') delete record[field]
      // Appliqué localement tout de suite (persist est synchrone jusqu'à l'envoi) ; la synchro cloud
      // suit en arrière-plan sans bloquer l'interface (ses échecs sont gérés par persist).
      persist(entriesRef.current, { ...current, heroCards: { ...current.heroCards, [cardId]: record } })
    },
    [persist],
  )

  /** Nom personnalisé d'une carte ('' = nom par défaut). */
  const renameHeroCard = useCallback(
    async (cardId, name) => {
      await loadGate.wait()
      patchHeroCard(cardId, { name: normalizeHeroCardName(name) || null })
    },
    [patchHeroCard, loadGate],
  )

  /** Envoie l'image (WebP 3:4) d'une carte dans `${userId}/cards/${cardId}.webp`. */
  const uploadCardImage = useCallback(
    async (cardId, blob) => {
      if (!userId || !cardId || !blob) return
      if (!db) throw new Error(cardImageUnavailableMessage)
      await loadGate.wait()
      const storagePath = cardImagePath(userId, cardId)
      const { error: uploadError } = await db.storage.from(PHOTO_BUCKET).upload(storagePath, blob, {
        upsert: true,
        contentType: 'image/webp',
        cacheControl: CARD_IMAGE_CACHE_SECONDS,
      })
      if (uploadError) throw new Error(formatStorageError(uploadError))
      patchHeroCard(cardId, { imagePath: storagePath })
    },
    [userId, db, patchHeroCard, loadGate],
  )

  const removeCardImage = useCallback(
    async (cardId) => {
      if (!db) throw new Error(cardImageUnavailableMessage)
      await loadGate.wait()
      const path = settingsRef.current.heroCards?.[cardId]?.imagePath
      if (path) {
        const { error: storageError } = await db.storage.from(PHOTO_BUCKET).remove([path])
        if (storageError) throw new Error(storageError.message || 'Impossible de retirer l’image.')
      }
      patchHeroCard(cardId, { imagePath: null })
    },
    [db, patchHeroCard, loadGate],
  )

  const exportCSV = useCallback(() => {
    const lines = ['date,weight,note,createdAt']
    entries.forEach((entry) => {
      lines.push(`${entry.date},${entry.weight},"${entry.note ?? ''}",${entry.createdAt}`)
    })
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `weight-tracker-${Date.now()}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }, [entries])

  const exportJSON = useCallback(() => {
    const payload = { entries, settings, photosByDate, exportedAt: new Date().toISOString() }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `weight-tracker-backup-${Date.now()}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }, [entries, settings, photosByDate])

  const importJSON = useCallback(
    async (file) => {
      const text = await file.text()
      const parsed = JSON.parse(text)
      if (!Array.isArray(parsed.entries)) {
        throw new Error('Invalid backup format')
      }
      await loadGate.wait()
      const current = settingsRef.current
      const nextSettings = parsed.settings ? settingsForImport(current, parsed.settings) : current
      const nextPhotos = parsed.photosByDate ? normalizePhotosMap(parsed.photosByDate) : undefined
      // restoreAdded : les ids importés (pesées et mensurations) absents d'ici sont restaurés, même si leur tombstone n'est que dans le cloud.
      await persist(mergeEntries([], normalizeEntries(parsed.entries)), nextSettings, nextPhotos, { restoreAdded: true })
      return parsed
    },
    [persist, loadGate],
  )

  const convertAllUnits = useCallback(
    async (nextUnit) => {
      await loadGate.wait()
      const current = settingsRef.current
      if (nextUnit === current.unit) return
      const next = entriesRef.current.map((entry) => ({ ...entry, weight: convertWeightValue(entry.weight, nextUnit) }))
      await persist(next, convertSettingsUnit(current, nextUnit))
    },
    [persist, loadGate],
  )

  return useMemo(
    () => ({
      entries,
      settings,
      photosByDate,
      userId,
      db,
      isLoading,
      hasLoaded,
      isSaving,
      storageMode,
      syncStatus,
      error,
      isSupabaseConfigured,
      reload: loadData,
      refreshPhotoUrls,
      addEntry,
      editEntry,
      updateEntry: editEntry,
      deleteEntry,
      deleteEntries,
      updateSettings,
      clearAllData,
      clearEntries,
      uploadDailyPhoto,
      deleteDailyPhoto,
      hasPhotoForDate,
      getPhotoForDate,
      exportCSV,
      exportJSON,
      importJSON,
      convertAllUnits,
      measurements,
      saveMeasurement,
      deleteMeasurement,
      deleteMeasurements,
      cardImageUrls,
      refreshCardImageUrls,
      renameHeroCard,
      uploadCardImage,
      removeCardImage,
    }),
    [
      entries,
      settings,
      photosByDate,
      userId,
      db,
      isLoading,
      hasLoaded,
      isSaving,
      storageMode,
      syncStatus,
      error,
      loadData,
      refreshPhotoUrls,
      addEntry,
      editEntry,
      deleteEntry,
      deleteEntries,
      updateSettings,
      clearAllData,
      clearEntries,
      uploadDailyPhoto,
      deleteDailyPhoto,
      hasPhotoForDate,
      getPhotoForDate,
      exportCSV,
      exportJSON,
      importJSON,
      convertAllUnits,
      measurements,
      saveMeasurement,
      deleteMeasurement,
      deleteMeasurements,
      cardImageUrls,
      refreshCardImageUrls,
      renameHeroCard,
      uploadCardImage,
      removeCardImage,
    ],
  )
}

export default useSync
