import { resolveChallengeStart } from './challenge'
import { computeTrend, dedupeAsc, isProfileSet, resolveGoalDirection, scheduledDays } from './challengeStats'
import { localIsoDate } from './dates'
import { listMeasurements, measurementProgress, normalizeMeasurement } from './measurements'
import { KG_TO_LBS } from './units'
import { computeWeightPlan, expectedWeightAt } from './weightPlan'
import { describeSchedule } from './weighInSchedule'

/**
 * Badges relatifs à l'objectif de l'utilisateur (16, ids stables du catalogue v2).
 * Chemin / Plan : seulement avec un objectif de perte ou de prise (Plan : avec un rythme) ;
 * Régularité, Constance, Photos & mensurations : toujours.
 */
export const BADGE_SECTIONS = [
  { key: 'path', label: 'Chemin' },
  { key: 'plan', label: 'Plan' },
  { key: 'regularity', label: 'Régularité' },
  { key: 'constancy', label: 'Constance' },
  { key: 'media', label: 'Photos & mensurations' },
]

const PATH_FRACTIONS = { 'path-25': 0.25, 'path-50': 0.5, 'path-75': 0.75, 'path-100': 1 }

export const BADGES = [
  { id: 'path-first', category: 'path', icon: 'scale' },
  { id: 'path-25', category: 'path', icon: 'target' },
  { id: 'path-50', category: 'path', icon: 'target' },
  { id: 'path-75', category: 'path', icon: 'target' },
  { id: 'path-100', category: 'path', icon: 'flag' },
  { id: 'path-hold', category: 'path', icon: 'shield' },
  { id: 'plan-ontrack', category: 'plan', icon: 'clock' },
  { id: 'plan-ahead', category: 'plan', icon: 'bolt' },
  { id: 'reg-week', category: 'regularity', icon: 'flame' },
  { id: 'reg-4weeks', category: 'regularity', icon: 'flame' },
  { id: 'reg-month', category: 'regularity', icon: 'calendar' },
  { id: 'low-new', category: 'constancy', icon: 'trend' },
  { id: 'rebound', category: 'constancy', icon: 'rebound' },
  { id: 'photo-first', category: 'media', icon: 'camera' },
  { id: 'photo-weekly', category: 'media', icon: 'camera' },
  { id: 'cm-waist', category: 'media', icon: 'ruler' },
]

/** Liste « vus » de la célébration : clé versionnée avec le catalogue (v2 : ids path-*, reg-*…). */
export const BADGES_SEEN_PREFIX = 'wt_badges_seen_v2:'

const HOLD_DAYS = 14
const ONTRACK_DAYS = 14
const AHEAD_DAYS = 7
const WEEKS_TARGET = 4
const LOW_MIN_ENTRIES = 5
const CM_TARGET = 3
const EPSILON = 1e-9
const DAY_MS = 86400000
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

const round1 = (value) => Math.round(value * 10) / 10
const fmt1 = (value) => Number(value).toFixed(1).replace('.', ',')
const fmtAmount = (value) => (Number.isInteger(round1(value)) ? String(round1(value)) : fmt1(value))
/** Seuil exprimé en kg, converti dans l'unité de l'utilisateur (arrondi au dixième). */
const inUnit = (kg, unit) => (unit === 'lbs' ? round1(kg * KG_TO_LBS) : kg)

const dayNumber = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / DAY_MS
}
const isoFromDay = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10)
const addDaysIso = (iso, n) => isoFromDay(dayNumber(iso) + n)
/** Lundi de la semaine (lun.–dim.) d'une date ISO. */
const mondayOf = (iso) => {
  const n = dayNumber(iso)
  const weekday = new Date(n * DAY_MS).getUTCDay()
  return isoFromDay(n - ((weekday + 6) % 7))
}

function toMeasurementList(measurements) {
  if (Array.isArray(measurements)) {
    return measurements
      .map(normalizeMeasurement)
      .filter(Boolean)
      .sort((a, b) => (a.date === b.date ? a.updatedAt - b.updatedAt : a.date < b.date ? -1 : 1))
  }
  return listMeasurements(measurements)
}

function photoDates(photos) {
  if (!photos) return []
  const dates = Array.isArray(photos) ? photos.map((photo) => photo?.date) : Object.keys(photos)
  return [...new Set(dates.filter(Boolean))].sort()
}

/** « perdu(s) / perdue(s) » (livres au féminin) ; « pris » invariable. */
function participle(amount, unit, gain) {
  if (gain) return 'pris'
  return `perdu${unit === 'lbs' ? 'e' : ''}${amount >= 2 ? 's' : ''}`
}

/**
 * Semaines lun.–dim. du défi : { monday, perfect, closed, lastDate }. Parfaite = au moins une pesée
 * prévue, toutes faites (y compris celles de la semaine d'avant le départ : semaine entière exigée).
 * Close = dimanche passé, ou aujourd'hui sans pesée prévue en attente.
 */
function scheduleWeeks(days, todayIso) {
  const weeks = new Map()
  for (const day of days) {
    const monday = mondayOf(day.date)
    const week = weeks.get(monday) ?? { monday, count: 0, done: 0, pending: false, lastDate: null }
    week.count += 1
    if (day.done) week.done += 1
    if (day.pending) week.pending = true
    week.lastDate = day.date
    weeks.set(monday, week)
  }
  return [...weeks.values()].map((week) => {
    const sunday = addDaysIso(week.monday, 6)
    const closed = sunday < todayIso || (sunday === todayIso && !week.pending)
    return { ...week, closed, perfect: closed && week.count > 0 && week.done === week.count }
  })
}

/** Plan pour les badges : départ mémorisé du plan, sinon départ du défi. */
function resolveBadgePlan(settings, start) {
  if (!settings.weeklyPace || !start) return null
  const hasAnchor = settings.planStartDate && settings.planStartWeight != null
  return computeWeightPlan({
    startWeight: Number(hasAnchor ? settings.planStartWeight : start.startWeight),
    targetWeight: Number(settings.targetWeight),
    weeklyPace: Number(settings.weeklyPace),
    startDate: hasAnchor ? settings.planStartDate : start.startDate,
  })
}

/**
 * Badges calculés : { id, category, icon, title, description, earned, earnedAt,
 * progress: { current, target, unit }, relevant, hiddenReason? }.
 * Seuils de poids sur la TENDANCE du défi (pas sur une pesée isolée) ; earnedAt = 1re date où la
 * condition devient vraie. hiddenReason : 'no-goal' | 'maintain' | 'no-plan' (badge non pertinent).
 */
export function computeBadges({ entries = [], settings = {}, photos = null, measurements = null, today = null } = {}) {
  settings = settings ?? {}
  const unit = settings.unit === 'lbs' ? 'lbs' : 'kg'
  const todayIso = today ?? localIsoDate(new Date())
  const now = new Date(`${todayIso}T12:00:00`)
  const all = dedupeAsc(entries)
  const start = resolveChallengeStart(settings, all)
  const series = start ? computeTrend(all.filter((entry) => entry.date >= start.startDate)) : []
  const latest = series.at(-1) ?? null

  const direction = resolveGoalDirection(settings, all)
  const goalActive = direction === 'loss' || direction === 'gain'
  const gain = direction === 'gain'
  const sign = gain ? 1 : -1
  /** Écart signé dans le sens de l'objectif (> 0 = progrès). */
  const towardGoal = (from, to) => sign * (to - from)
  const past = gain ? 'au-dessus de' : 'sous'
  const startWeight = start ? Number(start.startWeight) : null
  const target = Number(settings.targetWeight)
  const span = goalActive ? Math.abs(target - startWeight) : 0
  const plan = goalActive ? resolveBadgePlan(settings, start) : null
  const goalHidden = !isProfileSet(settings) || direction == null ? 'no-goal' : direction === 'maintain' ? 'maintain' : null

  const results = {}
  const set = (id, data) => {
    results[id] = data
  }
  const progressNow = latest ? Math.max(0, round1(towardGoal(startWeight, latest.trend))) : 0
  /** 1re date où la tendance a progressé d'au moins `amount` (arrondi au dixième, comme affiché). */
  const firstReach = (amount) =>
    series.find((point) => round1(towardGoal(startWeight, point.trend)) >= amount - EPSILON)?.date ?? null

  // ── Chemin ──
  {
    const small = goalActive && span < inUnit(1.5, unit) - EPSILON
    const firstAmount = small ? Math.max(0.1, round1(span * 0.15)) : unit === 'lbs' ? 2 : 1
    const firstWeight = startWeight != null ? startWeight + sign * firstAmount : null
    const amountLabel = `${fmtAmount(firstAmount)} ${unit}`
    set('path-first', {
      title: small ? 'Premier pas' : unit === 'lbs' ? 'Premières 2 lbs' : 'Premier kilo',
      description: goalActive
        ? `Ta tendance passe ${past} ${fmt1(firstWeight)} ${unit}, soit ${amountLabel} ${participle(firstAmount, unit, gain)} depuis le départ (${fmt1(startWeight)} ${unit})`
        : `Ta tendance progresse de ${amountLabel} vers ton objectif`,
      earnedAt: goalActive ? firstReach(firstAmount) : null,
      progress: { current: progressNow, target: firstAmount, unit },
    })
    for (const [id, fraction] of Object.entries(PATH_FRACTIONS)) {
      const amount = fraction === 1 ? round1(span) : round1(span * fraction)
      const weight = fraction === 1 ? target : startWeight + sign * amount
      const titles = { 0.25: '¼ du chemin', 0.5: 'Mi-parcours', 0.75: '¾ du chemin', 1: 'Objectif atteint' }
      let description = 'Avance vers ton objectif, mesuré sur ta tendance'
      if (goalActive) {
        description =
          fraction === 1
            ? `Ta tendance atteint ton objectif de ${fmt1(target)} ${unit} (${fmtAmount(amount)} ${unit} ${participle(amount, unit, gain)} depuis le départ)`
            : `Ta tendance passe ${past} ${fmt1(weight)} ${unit} : ${fmtAmount(amount)} ${unit} ${participle(amount, unit, gain)} sur les ${fmtAmount(span)} ${unit} qui te séparent de ton objectif (${fmt1(target)} ${unit})`
      }
      set(id, {
        title: titles[fraction],
        description,
        earnedAt: goalActive ? firstReach(amount) : null,
        progress: { current: Math.min(progressNow, amount), target: amount, unit },
      })
    }
    // Objectif tenu : tendance du bon côté de l'objectif ≥ 14 jours d'affilée après l'avoir atteint.
    let holdFrom = null
    let holdAt = null
    let holdDays = 0
    if (goalActive) {
      for (const point of series) {
        const atGoal = round1(towardGoal(target, point.trend)) >= -EPSILON
        if (!atGoal) {
          holdFrom = null
          holdDays = 0
          continue
        }
        holdFrom = holdFrom ?? point.date
        holdDays = dayNumber(point.date) - dayNumber(holdFrom)
        if (!holdAt && holdDays >= HOLD_DAYS) holdAt = point.date
      }
    }
    set('path-hold', {
      title: 'Objectif tenu 2 semaines',
      description: goalActive
        ? `Une fois ton objectif atteint, ta tendance reste ${gain ? 'à ou au-dessus de' : 'à ou sous'} ${fmt1(target)} ${unit} pendant 14 jours`
        : 'Une fois ton objectif atteint, ta tendance s’y maintient 14 jours',
      earnedAt: holdAt,
      progress: { current: Math.min(HOLD_DAYS, holdDays), target: HOLD_DAYS, unit: 'jours' },
    })
  }

  // ── Plan ──
  {
    const tolerance = inUnit(0.2, unit)
    const paceLabel = plan ? `${fmt1(plan.weeklyPace).replace(/,0$/, '')} ${unit}/sem.` : ''
    let runFrom = null
    let runDays = 0
    let ontrackAt = null
    let aheadAt = null
    if (plan) {
      for (const point of series) {
        if (point.date < plan.startDate) continue
        const ok = towardGoal(expectedWeightAt(plan, point.date), point.trend) >= -tolerance - EPSILON
        if (ok) {
          runFrom = runFrom ?? point.date
          runDays = dayNumber(point.date) - dayNumber(runFrom)
          if (!ontrackAt && runDays >= ONTRACK_DAYS) ontrackAt = point.date
        } else {
          runFrom = null
          runDays = 0
        }
        if (!aheadAt && towardGoal(expectedWeightAt(plan, addDaysIso(point.date, AHEAD_DAYS)), point.trend) >= -EPSILON) {
          aheadAt = point.date
        }
      }
    }
    // Avance actuelle en jours : jours de plan « couverts » par la tendance − jours écoulés.
    let aheadDays = 0
    if (plan && latest && latest.date >= plan.startDate) {
      const covered = (towardGoal(plan.startWeight, latest.trend) / plan.weeklyPace) * 7
      aheadDays = Math.floor(covered - (dayNumber(latest.date) - dayNumber(plan.startDate)) + EPSILON)
    }
    const ontrackLimit = plan ? expectedWeightAt(plan, todayIso) - sign * tolerance : null
    const aheadLimit = plan ? expectedWeightAt(plan, addDaysIso(todayIso, AHEAD_DAYS)) : null
    set('plan-ontrack', {
      title: 'Dans les temps',
      description: plan
        ? `À chaque pesée pendant 2 semaines, ta tendance reste ${past} le poids prévu par ton plan (${paceLabel}) ${gain ? '−' : '+'} ${fmtAmount(tolerance)} ${unit} — aujourd’hui : ${past} ${fmt1(ontrackLimit)} ${unit}`
        : 'Ta tendance suit ton plan pendant 2 semaines',
      earnedAt: ontrackAt,
      progress: { current: Math.min(ONTRACK_DAYS, runDays), target: ONTRACK_DAYS, unit: 'jours' },
    })
    set('plan-ahead', {
      title: 'En avance',
      description: plan
        ? `Ta tendance a une semaine d’avance sur ton plan (${paceLabel}) — aujourd’hui : ${past} ${fmt1(aheadLimit)} ${unit}`
        : 'Ta tendance a une semaine d’avance sur ton plan',
      earnedAt: aheadAt,
      progress: { current: Math.min(AHEAD_DAYS, Math.max(0, aheadDays)), target: AHEAD_DAYS, unit: 'jours' },
    })
  }

  // ── Régularité ──
  {
    const schedule = settings.weighInSchedule
    const rhythm = describeSchedule(schedule).toLowerCase()
    const days = start ? scheduledDays({ schedule, entries: all, from: mondayOf(start.startDate), now }) : []
    const weeks = scheduleWeeks(days, todayIso)
    let weekAt = null
    let fourAt = null
    let run = 0
    let previousMonday = null
    for (const week of weeks.filter((w) => w.closed)) {
      const consecutive = previousMonday && dayNumber(week.monday) - dayNumber(previousMonday) === 7
      run = week.perfect ? (consecutive ? run + 1 : 1) : 0
      previousMonday = week.monday
      if (week.perfect && !weekAt) weekAt = week.lastDate
      if (run >= WEEKS_TARGET && !fourAt) fourAt = week.lastDate
    }
    // Série courante : rompue si la dernière semaine close n'est pas la semaine précédente.
    const lastClosed = weeks.filter((w) => w.closed).at(-1)
    const currentMonday = mondayOf(todayIso)
    const fresh = lastClosed && dayNumber(currentMonday) - dayNumber(lastClosed.monday) <= 7
    const currentRun = fresh ? run : 0

    set('reg-week', {
      title: 'Semaine parfaite',
      description: `Toutes tes pesées prévues d’une semaine (${rhythm}), du lundi au dimanche`,
      earnedAt: weekAt,
      progress: (() => {
        // Semaine en cours : pesées faites tant qu'aucune n'est manquée, sur le total prévu de la semaine.
        const week = weeks.find((w) => w.monday === currentMonday)
        const sunday = addDaysIso(currentMonday, 6)
        const total = scheduledDays({ schedule, entries: [], from: currentMonday, to: sunday, now: new Date(`${sunday}T12:00:00`) }).length
        const clean = week && week.done === week.count - (week.pending ? 1 : 0)
        return { current: clean ? week.done : 0, target: total || 1, unit: 'pesées' }
      })(),
    })
    set('reg-4weeks', {
      title: '4 semaines parfaites',
      description: `4 semaines parfaites d’affilée selon ton rythme de pesée (${rhythm})`,
      earnedAt: fourAt,
      progress: { current: Math.min(WEEKS_TARGET, currentRun), target: WEEKS_TARGET, unit: 'semaines' },
    })

    // Mois sans oubli : mois civil entier dans le défi (le 1er au plus tôt au départ).
    let monthAt = null
    const doneByMonth = new Map()
    for (const day of days) {
      if (!start || day.date < start.startDate) continue
      const month = day.date.slice(0, 7)
      const stat = doneByMonth.get(month) ?? { count: 0, done: 0, pending: false, last: null }
      stat.count += 1
      if (day.done) stat.done += 1
      if (day.pending) stat.pending = true
      stat.last = day.date
      doneByMonth.set(month, stat)
    }
    const monthBounds = (month) => {
      const [y, m] = month.split('-').map(Number)
      const first = `${month}-01`
      const last = isoFromDay(Date.UTC(y, m, 0) / DAY_MS)
      return { first, last }
    }
    const monthComplete = (month, stat) => {
      const { first, last } = monthBounds(month)
      const closed = last < todayIso || (last === todayIso && !stat.pending)
      return first >= start.startDate && closed && stat.count > 0 && stat.done === stat.count
    }
    for (const [month, stat] of [...doneByMonth.entries()].sort()) {
      if (!monthAt && monthComplete(month, stat)) monthAt = stat.last
    }
    // Mois visé : le mois en cours s'il est entier dans le défi et sans oubli, sinon le suivant.
    const nextMonth = (month) => {
      const [y, m] = month.split('-').map(Number)
      return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
    }
    const totalScheduled = (month) => {
      const { first, last } = monthBounds(month)
      return scheduledDays({ schedule, entries: [], from: first, to: last, now: new Date(`${last}T12:00:00`) }).length
    }
    const thisMonth = todayIso.slice(0, 7)
    const stat = doneByMonth.get(thisMonth)
    const thisOk =
      start && monthBounds(thisMonth).first >= start.startDate && (!stat || stat.done === stat.count - (stat.pending ? 1 : 0))
    const aimed = thisOk ? thisMonth : nextMonth(thisMonth)
    const aimedTotal = totalScheduled(aimed)
    set('reg-month', {
      title: 'Mois sans oubli',
      description: `Toutes tes pesées prévues d’un mois entier du défi (${MONTHS[Number(aimed.slice(5)) - 1]} : ${aimedTotal} pesées)`,
      earnedAt: monthAt,
      progress: { current: thisOk && stat ? stat.done : 0, target: aimedTotal || 1, unit: 'pesées' },
    })
  }

  // ── Constance (maintien / sans objectif : sens de la perte) ──
  {
    const lowGap = inUnit(0.3, unit)
    const reboundRise = inUnit(0.4, unit)
    const startTrend = series[0]?.trend ?? null
    let best = null
    let lowAt = null
    let armedBest = null
    let peak = null
    let reboundAt = null
    series.forEach((point, index) => {
      if (best == null) {
        best = point.trend
        return
      }
      const better = towardGoal(best, point.trend) > EPSILON
      if (
        !lowAt &&
        better &&
        index >= LOW_MIN_ENTRIES &&
        towardGoal(startTrend, point.trend) >= lowGap - EPSILON
      ) {
        lowAt = point.date
      }
      if (!reboundAt) {
        if (armedBest != null && towardGoal(armedBest, point.trend) > EPSILON) reboundAt = point.date
        else if (armedBest == null && towardGoal(point.trend, best) >= reboundRise - EPSILON) armedBest = best
        if (armedBest != null) peak = peak == null || towardGoal(point.trend, peak) > 0 ? point.trend : peak
      }
      if (better) best = point.trend
    })
    const lowLimit = startTrend != null ? (gain ? Math.max(best, startTrend + lowGap) : Math.min(best, startTrend - lowGap)) : null
    const towardLow = latest && startTrend != null ? Math.max(0, round1(towardGoal(startTrend, latest.trend))) : 0
    set('low-new', {
      title: gain ? 'Nouveau sommet' : 'Nouveau plancher',
      description:
        lowLimit != null
          ? `Après ${LOW_MIN_ENTRIES} pesées, ta tendance atteint un nouveau ${gain ? 'plus haut (au-dessus de' : 'plus bas (sous'} ${fmt1(lowLimit)} ${unit}), au moins ${fmtAmount(lowGap)} ${unit} ${gain ? 'au-dessus' : 'en dessous'} de ton départ`
          : `Après ${LOW_MIN_ENTRIES} pesées, ta tendance atteint un nouveau ${gain ? 'plus haut' : 'plus bas'}, au moins ${fmtAmount(lowGap)} ${unit} ${gain ? 'au-dessus' : 'en dessous'} de ton départ`,
      earnedAt: lowAt,
      progress:
        series.length < LOW_MIN_ENTRIES + 1
          ? { current: series.length, target: LOW_MIN_ENTRIES + 1, unit: 'pesées' }
          : { current: towardLow, target: round1(Math.abs(lowLimit - startTrend)), unit },
    })
    set('rebound', {
      title: 'Rebond maîtrisé',
      description:
        armedBest != null && !reboundAt
          ? `Ta tendance s’est écartée de son ${gain ? 'plus haut' : 'plus bas'} : repasse ${gain ? 'au-dessus de' : 'sous'} ${fmt1(armedBest)} ${unit}`
          : `Après un écart d’au moins ${fmtAmount(reboundRise)} ${unit} par rapport à son ${gain ? 'plus haut' : 'plus bas'}, ta tendance repasse ${gain ? 'au-dessus' : 'en dessous'}`,
      earnedAt: reboundAt,
      progress:
        armedBest != null && !reboundAt && latest
          ? {
              current: Math.max(0, round1(towardGoal(peak, latest.trend))),
              target: round1(Math.abs(peak - armedBest)),
              unit,
            }
          : { current: reboundAt ? 2 : armedBest != null ? 1 : 0, target: 2, unit: 'étapes' },
    })
  }

  // ── Photos & mensurations ──
  {
    const photoList = photoDates(photos).filter((date) => !start || date >= start.startDate)
    set('photo-first', {
      title: 'Première photo du défi',
      description: 'Ajoute une première photo de progression depuis le départ du défi',
      earnedAt: photoList[0] ?? null,
      progress: { current: Math.min(1, photoList.length), target: 1, unit: 'photos' },
    })
    let weeklyAt = null
    let run = 0
    let previous = null
    for (const date of photoList) {
      const monday = mondayOf(date)
      if (monday === previous) continue
      run = previous && dayNumber(monday) - dayNumber(previous) === 7 ? run + 1 : 1
      previous = monday
      if (run >= WEEKS_TARGET && !weeklyAt) weeklyAt = date
    }
    const freshRun = previous && dayNumber(mondayOf(todayIso)) - dayNumber(previous) <= 7 ? run : 0
    set('photo-weekly', {
      title: '4 semaines en photos',
      description: 'Au moins une photo par semaine (du lundi au dimanche), 4 semaines d’affilée',
      earnedAt: weeklyAt,
      progress: { current: Math.min(WEEKS_TARGET, freshRun), target: WEEKS_TARGET, unit: 'semaines' },
    })

    const cmList = toMeasurementList(measurements)
    const since = (list) => {
      const inChallenge = start ? list.filter((record) => record.date >= start.startDate) : list
      return inChallenge.length ? inChallenge : list
    }
    if (gain) {
      // Prise de poids : centimètres pris au total (toutes zones, depuis leur 1er relevé du défi).
      const totals = cmList.map((record, index) => ({
        date: record.date,
        total: measurementProgress(cmList.slice(0, index + 1), start?.startDate ?? null).totalDelta,
      }))
      const cmAt = totals.find((point) => point.total != null && point.total >= CM_TARGET - EPSILON)?.date ?? null
      set('cm-waist', {
        title: '+3 cm de mensurations',
        description: '+3 cm au total sur tes mensurations depuis ton premier relevé du défi',
        earnedAt: cmAt,
        progress: { current: Math.max(0, round1(totals.at(-1)?.total ?? 0)), target: CM_TARGET, unit: 'cm' },
      })
    } else {
      const waist = since(cmList.filter((record) => typeof record.waist === 'number'))
      const first = waist[0]?.waist ?? null
      const goalWaist = first != null ? first - CM_TARGET : null
      const cmAt = first != null ? waist.find((record) => round1(first - record.waist) >= CM_TARGET - EPSILON)?.date ?? null : null
      set('cm-waist', {
        title: '−3 cm de tour de taille',
        description:
          first != null
            ? `Ton tour de taille descend à ${fmt1(goalWaist)} cm ou moins (−3 cm depuis ton premier relevé du défi, ${fmt1(first)} cm)`
            : 'Ton tour de taille perd 3 cm depuis ton premier relevé du défi',
        earnedAt: cmAt,
        progress: { current: first != null ? Math.max(0, round1(first - waist.at(-1).waist)) : 0, target: CM_TARGET, unit: 'cm' },
      })
    }
  }

  return BADGES.map((badge) => {
    const data = results[badge.id]
    const earned = data.earnedAt != null
    let hiddenReason = null
    if (badge.category === 'path' || badge.category === 'plan') hiddenReason = goalHidden
    if (!hiddenReason && badge.category === 'plan' && !plan) hiddenReason = 'no-plan'
    const relevant = earned || !hiddenReason
    return {
      id: badge.id,
      category: badge.category,
      icon: badge.icon,
      title: data.title,
      description: data.description,
      earned,
      earnedAt: data.earnedAt,
      progress: data.progress,
      relevant,
      ...(relevant ? {} : { hiddenReason }),
    }
  })
}

/** Sections du « Voir tout » : [{ key, label, badges }] (pertinents seulement, sections vides omises). */
export function groupBadges(badges) {
  return BADGE_SECTIONS.map((section) => ({
    ...section,
    badges: (badges ?? []).filter((badge) => badge.category === section.key && badge.relevant !== false),
  })).filter((section) => section.badges.length)
}

/** Indication quand des badges sont masqués faute d'objectif ou de plan (null sinon). */
export function badgesHint(badges) {
  const reasons = new Set((badges ?? []).map((badge) => badge.hiddenReason).filter(Boolean))
  if (reasons.has('no-goal')) return 'Renseigne ta taille et ton poids objectif dans les Réglages pour débloquer les badges Chemin et Plan.'
  if (reasons.has('no-plan')) return 'Choisis un rythme dans ton plan pour débloquer les badges Plan.'
  return null
}

/**
 * Les `count` prochains badges à viser : pertinents, non obtenus, les plus avancés d'abord
 * (à égalité : ordre du catalogue).
 */
export function nextBadges(badges, count = 3) {
  return (badges ?? [])
    .map((badge, index) => ({ badge, index, ratio: badgeProgressRatio(badge.progress) }))
    .filter(({ badge }) => !badge.earned && badge.relevant !== false)
    .sort((a, b) => b.ratio - a.ratio || a.index - b.index)
    .slice(0, count)
    .map(({ badge }) => badge)
}

/** Badges obtenus absents de `seenIds` (null = rien à célébrer). */
export function newlyEarned(badges, seenIds) {
  if (!Array.isArray(seenIds)) return []
  const seen = new Set(seenIds)
  return badges.filter((badge) => badge.earned && !seen.has(badge.id))
}

const SINGULAR = { jours: 'jour', photos: 'photo', pesées: 'pesée', semaines: 'semaine', étapes: 'étape' }
const formatNumber = (value, decimals) => Number(value).toFixed(decimals).replace('.', ',')
const isDecimalUnit = (unit) => unit === 'kg' || unit === 'lbs' || unit === 'cm'
const formatTarget = (target, unit) => (isDecimalUnit(unit) ? fmtAmount(target) : String(target))

/** « 3,2 / 5 kg », « 0,9 / 1,8 kg », « 50 / 75 % », « 4 / 7 jours ». */
export function formatBadgeProgress(progress) {
  if (!progress) return ''
  const { current, target, unit } = progress
  const label = !isDecimalUnit(unit) && target === 1 ? (SINGULAR[unit] ?? unit) : unit
  return `${formatNumber(current, isDecimalUnit(unit) ? 1 : 0)} / ${formatTarget(target, unit)} ${label}`
}

/** Part accomplie (0–1) d'un badge, pour sa barre de progression. */
export function badgeProgressRatio(progress) {
  if (!progress?.target) return 0
  return Math.min(1, Math.max(0, progress.current / progress.target))
}

/** Ce qu'il reste pour un badge à venir : « Encore 1,3 kg », « Encore 1 jour », « Encore 2 semaines ». */
export function formatBadgeRemaining(progress) {
  if (!progress) return ''
  const { current, target, unit } = progress
  const left = Math.max(0, target - current)
  if (left <= 1e-9) return 'Presque !'
  const decimal = isDecimalUnit(unit)
  const amount = formatNumber(decimal ? Math.round(left * 10) / 10 : Math.ceil(left), decimal ? 1 : 0)
  const label = !decimal && Math.ceil(left) === 1 ? (SINGULAR[unit] ?? unit) : unit
  return `Encore ${amount} ${label}`
}

/**
 * La liste « vus » ne s'initialise qu'avec des données fiables : après un chargement cloud réussi,
 * ou sans cloud configuré (les données locales font foi). Hors ligne : on attend le cloud, sinon
 * un nouvel appareil célébrerait d'un coup tous les badges au premier chargement réussi.
 */
export function canInitSeenBadges(syncStatus) {
  return syncStatus !== 'local-offline'
}
