/**
 * Collection de cartes de héros : deux lignes de 6 cartes qui évoluent en parallèle avec la
 * progression vers l'objectif du défi en cours. Aucune image fournie par l'app : l'illustration
 * d'une carte vient uniquement d'une image choisie par l'utilisateur (sinon un visuel générique).
 */

/** Seuils de progression (%) des stades 1 à 6 ; stade 1 = première pesée du défi, stade 6 = objectif atteint. */
export const CARD_THRESHOLDS = [0, 20, 40, 60, 80, 100]
export const CARD_NAME_MAX = 32
const SHINY_STAGE = 6

export const HERO_LINES = [
  {
    id: 'bat',
    label: 'Batman',
    names: [
      'Bruce Wayne',
      'Le Justicier',
      'Le Chevalier noir',
      'Le Protecteur de Gotham',
      'Le Dark Knight',
      'Dark Knight Shiny',
    ],
  },
  {
    id: 'spider',
    label: 'Spider-Man',
    names: [
      'Peter Parker',
      'L’Apprenti tisseur',
      'Spider-Man',
      'L’Araignée de New York',
      'Spider-Man Ultime',
      'Spider-Man Shiny',
    ],
  },
]

const cardId = (line, stage) => `${line}-${stage}`

/** Carte BONUS (7ᵉ de la ligne Batman) : « Un mois sans reprise ». */
export const BONUS_CARD_ID = 'bat-bonus'
export const BONUS_LINE = 'bat'
export const BONUS_NAME = 'Le Survivant'
export const BONUS_STAGE = 7
export const BONUS_WINDOW_DAYS = 30
export const BONUS_MIN_ENTRIES = 8
export const BONUS_TOLERANCE = 0.5

/** Ids stables des 13 cartes, dans l'ordre d'affichage (le bonus clôt la ligne Batman). */
export function heroCardIds() {
  return HERO_LINES.flatMap((line) => [
    ...CARD_THRESHOLDS.map((_, index) => cardId(line.id, index + 1)),
    ...(line.id === BONUS_LINE ? [BONUS_CARD_ID] : []),
  ])
}

const CARD_ID_SET = new Set(heroCardIds())
export const isHeroCardId = (id) => CARD_ID_SET.has(id)

/** Chemin Storage de l'image d'une carte (même bucket que les photos, dossier de l'utilisateur). */
export function cardImagePath(userId, id) {
  return `${userId}/cards/${id}.webp`
}

/** « #03 » */
export function formatCardNumber(stage) {
  return `#${String(stage).padStart(2, '0')}`
}

/** Nom saisi : espaces réduits, borné ; '' = nom par défaut. */
export function normalizeHeroCardName(value) {
  if (typeof value !== 'string') return ''
  return value.replace(/\s+/g, ' ').trim().slice(0, CARD_NAME_MAX).trim()
}

const pctOf = (value, start, target) => Math.round(Math.max(0, Math.min(100, ((value - start) / (target - start)) * 100)))

/**
 * Première date où chaque seuil est atteint, en parcourant la tendance (même mesure que progressPct) ;
 * 100 % compte aussi une pesée brute qui atteint l'objectif (comme goal.reached).
 */
function thresholdDates(stats) {
  const dates = {}
  const first = stats?.entriesInChallenge?.[0]?.date ?? stats?.trend?.series?.[0]?.date ?? null
  if (first) dates[0] = first
  const goal = stats?.goal
  const start = stats?.start?.weight
  if (!goal || (goal.direction !== 'loss' && goal.direction !== 'gain') || !Number.isFinite(start)) return dates
  if (goal.target === start) return dates
  const reachedRaw = (weight) => (goal.direction === 'loss' ? weight <= goal.target : weight >= goal.target)
  for (const point of stats.trend?.series ?? []) {
    const pct = reachedRaw(point.weight) ? 100 : pctOf(point.trend, start, goal.target)
    for (const threshold of CARD_THRESHOLDS) {
      if (threshold > 0 && dates[threshold] == null && pct >= threshold) dates[threshold] = point.date
    }
  }
  return dates
}

const dayNumber = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86400000
}

/**
 * Carte BONUS « Un mois sans reprise » : fenêtre de ≥ 30 jours (d'une pesée D0 à une pesée D1) avec
 * ≥ 8 pesées, pendant laquelle la tendance ne va jamais à l'encontre de l'objectif de plus de 0,5 kg
 * par rapport à sa valeur en D0 (perte : ≤ +0,5 ; prise : ≥ −0,5 ; maintien : ±0,5 ; sans objectif : perte).
 * Renvoie { unlocked, unlockedAt (D1 de la première fenêtre), days (fenêtre en cours, 0–30), remainingDays }.
 */
export function computeBonusProgress(stats) {
  const series = stats?.trend?.series ?? []
  const direction = stats?.goal?.direction === 'gain' || stats?.goal?.direction === 'maintain' ? stats.goal.direction : 'loss'
  const broken = (delta) =>
    direction === 'loss' ? delta > BONUS_TOLERANCE : direction === 'gain' ? delta < -BONUS_TOLERANCE : Math.abs(delta) > BONUS_TOLERANCE
  const eps = 1e-9
  let unlockedAt = null
  let runningStart = series.length - 1
  for (let i = 0; i < series.length; i++) {
    const day0 = dayNumber(series[i].date)
    let valid = true
    let reached = null
    for (let j = i + 1; j < series.length; j++) {
      if (broken(series[j].trend - series[i].trend - Math.sign(series[j].trend - series[i].trend) * eps)) {
        valid = false
        break
      }
      if (reached == null && dayNumber(series[j].date) - day0 >= BONUS_WINDOW_DAYS && j - i + 1 >= BONUS_MIN_ENTRIES) {
        reached = series[j].date
      }
    }
    if (reached && (unlockedAt == null || reached < unlockedAt)) unlockedAt = reached
    if (valid && i < runningStart) runningStart = i
  }
  const days = series.length
    ? Math.min(BONUS_WINDOW_DAYS, dayNumber(series.at(-1).date) - dayNumber(series[runningStart].date))
    : 0
  return { unlocked: unlockedAt != null, unlockedAt, days, remainingDays: BONUS_WINDOW_DAYS - days }
}

function progressBetween(pct, from, to) {
  if (to <= from) return pct >= to ? 1 : 0
  return Math.max(0, Math.min(1, (pct - from) / (to - from)))
}

/**
 * Cartes calculées : [{ line, lineLabel, stage, id, name, defaultName, imagePath, unlocked, unlockedAt,
 * threshold, nextThreshold, progressToNext, shiny }].
 * - Stade 1 : première pesée du défi. Stades 2–6 : seuils de stats.progressPct (perte ou prise de poids).
 * - unlockedAt : première date où le seuil a été atteint (une carte gagnée le reste).
 * - progressToNext (0–1) : vers cette carte si verrouillée, sinon vers la suivante de la ligne.
 */
export function computeHeroCards(stats, settings) {
  const custom = settings?.heroCards ?? {}
  const dates = thresholdDates(stats)
  const goalActive = stats?.goal?.direction === 'loss' || stats?.goal?.direction === 'gain'
  const pct = goalActive && Number.isFinite(stats?.progressPct) ? stats.progressPct : 0
  const hasStart = dates[0] != null

  const isUnlocked = (threshold) => {
    if (!hasStart) return false
    if (threshold === 0) return true
    if (!goalActive) return false
    return dates[threshold] != null || pct >= threshold
  }

  const bonus = computeBonusProgress(stats)

  return HERO_LINES.flatMap((line) => [
    ...CARD_THRESHOLDS.map((threshold, index) => {
      const stage = index + 1
      const id = cardId(line.id, stage)
      const record = custom[id] ?? {}
      const defaultName = line.names[index]
      const unlocked = isUnlocked(threshold)
      const unlockedAt = unlocked ? (dates[threshold] ?? stats?.current?.date ?? dates[0] ?? null) : null

      // Cible : cette carte si verrouillée, sinon la prochaine carte verrouillée de la ligne.
      let targetIndex = index
      if (unlocked) {
        targetIndex = CARD_THRESHOLDS.findIndex((t, i) => i > index && !isUnlocked(t))
      }
      let progressToNext = 1
      let nextThreshold = null
      if (targetIndex !== -1) {
        nextThreshold = CARD_THRESHOLDS[targetIndex]
        const previous = targetIndex > 0 ? CARD_THRESHOLDS[targetIndex - 1] : 0
        progressToNext = !hasStart ? 0 : targetIndex === 0 ? 1 : !goalActive ? 0 : progressBetween(pct, previous, nextThreshold)
      }

      return {
        line: line.id,
        lineLabel: line.label,
        stage,
        id,
        name: normalizeHeroCardName(record.name) || defaultName,
        defaultName,
        imagePath: typeof record.imagePath === 'string' && record.imagePath ? record.imagePath : null,
        unlocked,
        unlockedAt,
        threshold,
        nextThreshold,
        progressToNext,
        shiny: stage === SHINY_STAGE,
        bonus: false,
      }
    }),
    ...(line.id === BONUS_LINE
      ? [
          {
            line: line.id,
            lineLabel: line.label,
            stage: BONUS_STAGE,
            id: BONUS_CARD_ID,
            name: normalizeHeroCardName(custom[BONUS_CARD_ID]?.name) || BONUS_NAME,
            defaultName: BONUS_NAME,
            imagePath:
              typeof custom[BONUS_CARD_ID]?.imagePath === 'string' && custom[BONUS_CARD_ID].imagePath
                ? custom[BONUS_CARD_ID].imagePath
                : null,
            unlocked: bonus.unlocked,
            unlockedAt: bonus.unlockedAt,
            threshold: null,
            nextThreshold: null,
            progressToNext: bonus.unlocked ? 1 : bonus.days / BONUS_WINDOW_DAYS,
            shiny: false,
            bonus: true,
            bonusDays: bonus.days,
            bonusRemainingDays: bonus.remainingDays,
          },
        ]
      : []),
  ])
}

/** Indice sous la collection : objectif manquant, maintien, ou pas encore de pesée. */
export function heroCollectionHint(stats) {
  if (!stats?.goal) return 'Renseigne ton objectif pour faire évoluer tes cartes'
  if (stats.goal.direction === 'maintain') return 'Fixe un objectif de perte ou de prise de poids pour faire évoluer tes cartes'
  if (!stats.entriesInChallenge?.length) return 'Ta première pesée du défi débloque tes premières cartes'
  return null
}

/** Cartes débloquées absentes de `seenIds` (null = liste pas encore initialisée : rien à révéler). */
export function newlyUnlockedCards(cards, seenIds) {
  if (!Array.isArray(seenIds)) return []
  const seen = new Set(seenIds)
  return (cards ?? []).filter((card) => card.unlocked && !seen.has(card.id))
}
