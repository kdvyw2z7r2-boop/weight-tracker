import { useState } from 'react'

const USER_ID_STORAGE_KEY = 'wt_user_id'
const USER_ID_PATTERN = /^[a-zA-Z0-9_-]{3,128}$/

const COOKIE_MAX_AGE_S = 400 * 24 * 3600

export function isValidUserId(userId) {
  return USER_ID_PATTERN.test(userId)
}

function createUserId() {
  const random = crypto.randomUUID?.() ?? `${Date.now()}_${Math.random().toString(36).slice(2)}`
  return `user_${random.replace(/[^a-zA-Z0-9]/g, '').slice(0, 32)}`
}

function readStoredUserId() {
  try {
    const storedUserId = window.localStorage.getItem(USER_ID_STORAGE_KEY)
    return storedUserId && isValidUserId(storedUserId) ? storedUserId : null
  } catch {
    return null
  }
}

export function parseUserIdCookie(cookies) {
  const value = String(cookies ?? '').match(/(?:^|;\s*)wt_user_id=([^;]*)/)?.[1]
  return value && isValidUserId(value) ? value : null
}

/** Priorité : lien ?id=, puis stockage local, puis cookie. */
export function pickUserId({ url, stored, cookie }) {
  return [url, stored, cookie].find((candidate) => candidate && isValidUserId(candidate)) ?? null
}

// Safari copie les cookies, mais pas le localStorage, dans une app ajoutée au Dock : sans ce cookie,
// elle s'ouvrirait sur un compte vide.
function storeUserIdCookie(userId) {
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${USER_ID_STORAGE_KEY}=${userId}; Path=/; Max-Age=${COOKIE_MAX_AGE_S}; SameSite=Strict${secure}`
}

function storeUserId(userId) {
  storeUserIdCookie(userId)
  try {
    window.localStorage.setItem(USER_ID_STORAGE_KEY, userId)
  } catch {
    // The URL remains the source of truth if local storage is unavailable.
  }
}

function replaceUrlUserId(userId) {
  const url = new URL(window.location.href)
  url.searchParams.set('id', userId)
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
}

function resolveUserId() {
  if (typeof window === 'undefined') return createUserId()

  const url = new URL(window.location.href)
  const urlUserId = url.searchParams.get('id')?.trim()
  const userId =
    pickUserId({ url: urlUserId, stored: readStoredUserId(), cookie: parseUserIdCookie(document.cookie) }) ??
    createUserId()
  storeUserId(userId)
  if (userId !== urlUserId) replaceUrlUserId(userId)
  return userId
}

/** Extrait un code de compte valide d'un texte collé (code seul ou lien contenant ?id=). */
export function normalizeUserId(raw) {
  const text = String(raw ?? '').trim()
  if (!text) return null
  const match = text.match(/[?&]id=([^&#\s]+)/)
  const candidate = match ? decodeURIComponent(match[1]) : text
  return isValidUserId(candidate) ? candidate : null
}

/** Bascule l'app sur un autre compte (code) puis recharge. Retourne false si le code est invalide. */
export function switchToUserId(raw) {
  const userId = normalizeUserId(raw)
  if (!userId) return false
  storeUserId(userId)
  replaceUrlUserId(userId)
  window.location.reload()
  return true
}

function useUserId() {
  const [userId] = useState(resolveUserId)
  return userId
}

export default useUserId
