import { differenceInCalendarDays, format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { formatWeightWithUnit } from './format'

/** Micro-copie de l'accueil (carte principale, progression, 2ᵉ pesée). Fonctions pures. */

const NEUTRAL = 0.05

/** « Aujourd’hui » ou « Dernière pesée · ven. 4 déc. » (« hier », année si différente). */
export function lastWeighInLabel(current, now = new Date()) {
  if (!current) return ''
  if (current.isToday) return 'Aujourd’hui'
  const date = parseISO(current.date)
  if (differenceInCalendarDays(now, date) === 1) return 'Dernière pesée · hier'
  const pattern = date.getFullYear() === now.getFullYear() ? 'EEE d MMM' : 'EEE d MMM yyyy'
  return `Dernière pesée · ${format(date, pattern, { locale: fr })}`
}

/** « −0,3 kg/sem. » / « +0,3 lbs/sem. » ; « stable » sous 0,05. */
export function signedPerWeek(perWeek, unit = 'kg') {
  if (perWeek == null || !Number.isFinite(perWeek)) return ''
  if (Math.abs(perWeek) < NEUTRAL) return 'stable'
  const sign = perWeek < 0 ? '−' : '+'
  return `${sign}${Math.abs(perWeek).toFixed(1).replace('.', ',')}\u00A0${unit}/sem.`
}

/** « Tendance 79,4 kg · −0,3 kg/sem. » (rythme omis s'il est inconnu). */
export function trendLabel(trendValue, pace, unit = 'kg') {
  const base = `Tendance ${formatWeightWithUnit(trendValue, unit)}`
  return pace ? `${base} · ${signedPerWeek(pace.perWeek, unit)}` : base
}

/** Ligne sous la barre de progression, selon stats.eta. */
export function etaLabel(eta, now = new Date()) {
  if (eta?.date) {
    const date = parseISO(eta.date)
    const pattern = date.getFullYear() === now.getFullYear() ? 'd MMMM' : 'd MMMM yyyy'
    return `Objectif estimé le ${format(date, pattern, { locale: fr })}`
  }
  switch (eta?.reason) {
    case 'reached':
      return 'Objectif atteint, bravo !'
    case 'wrong-direction':
      return 'Date estimée dès que la tendance repart dans le bon sens'
    case 'too-far':
      return 'À ce rythme, objectif dans plus de 3 ans'
    case 'maintain':
      return 'Objectif : rester dans la zone'
    default:
      return 'Encore quelques pesées pour estimer'
  }
}

/** « 2ᵉ pesée mercredi 9 déc. pour voir ta tendance » (aujourd’hui, demain, dès aujourd’hui si en retard). */
export function secondWeighInLabel(next, now = new Date()) {
  let when = 'bientôt'
  if (next?.isOverdue) when = 'dès aujourd’hui'
  else if (next?.isToday) when = 'aujourd’hui'
  else if (next?.date) {
    const date = parseISO(next.date)
    when = differenceInCalendarDays(date, now) === 1 ? 'demain' : format(date, 'EEEE d MMM', { locale: fr })
  }
  return `2ᵉ pesée ${when} pour voir ta tendance`
}
