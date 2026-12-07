import { formatDays, formatDelta, formatWeight, formatWeightWithUnit } from './format'
import { formatSignedPace } from './weightPlan'
import { PHOTO_ASPECT } from './photo'

export const SHARE_WIDTH = 1080
export const SHARE_HEIGHT = 960

const PAD = 32
const GAP = 24
const CAPTION_HEIGHT = 150
const RADIUS = 28

// Repli si les variables CSS sont illisibles (hors navigateur) ; valeurs alignées sur src/index.css.
const FALLBACK_COLORS = {
  bg: '#080808',
  text: '#ffffff',
  textSecondary: '#a0a0a0',
  textTertiary: '#858585',
  tile: '#1a1a1a',
}

/** Deux cadres 9:16 côte à côte, centrés ; légende en bas. Fonction pure. */
export function shareLayout({ width = SHARE_WIDTH, height = SHARE_HEIGHT } = {}) {
  const imageHeight = height - PAD * 2 - CAPTION_HEIGHT
  const imageWidth = Math.round(imageHeight * PHOTO_ASPECT)
  const left = Math.round((width - (imageWidth * 2 + GAP)) / 2)
  const top = PAD
  return {
    before: { x: left, y: top, width: imageWidth, height: imageHeight },
    after: { x: left + imageWidth + GAP, y: top, width: imageWidth, height: imageHeight },
    caption: { x: PAD, y: top + imageHeight, width: width - PAD * 2, height: height - PAD - (top + imageHeight) },
  }
}

/** « −5,2 kg en 46 jours », ou « 46 jours » sans écart de poids. */
export function buildShareCaption({ delta, days }, unit = 'kg') {
  if (delta == null) return formatDays(days)
  return `${formatDelta(delta, unit)} en ${formatDays(days)}`
}

function readColors() {
  const style = getComputedStyle(document.documentElement)
  const read = (name, fallback) => style.getPropertyValue(name).trim() || fallback
  return {
    bg: read('--color-bg-primary', FALLBACK_COLORS.bg),
    text: read('--color-text-primary', FALLBACK_COLORS.text),
    textSecondary: read('--color-text-secondary', FALLBACK_COLORS.textSecondary),
    textTertiary: read('--color-text-tertiary', FALLBACK_COLORS.textTertiary),
    tile: read('--color-bg-elevated', FALLBACK_COLORS.tile),
    font: getComputedStyle(document.body).fontFamily || 'sans-serif',
  }
}

function drawCover(ctx, bitmap, rect, tileColor) {
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(rect.x, rect.y, rect.width, rect.height, RADIUS)
  ctx.clip()
  ctx.fillStyle = tileColor
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height)
  const scale = Math.max(rect.width / bitmap.width, rect.height / bitmap.height)
  const sw = rect.width / scale
  const sh = rect.height / scale
  ctx.drawImage(bitmap, (bitmap.width - sw) / 2, (bitmap.height - sh) / 2, sw, sh, rect.x, rect.y, rect.width, rect.height)
  ctx.restore()
}

function drawLabel(ctx, text, rect, colors) {
  ctx.font = `600 26px ${colors.font}`
  const padX = 18
  const w = ctx.measureText(text).width + padX * 2
  const h = 44
  const x = rect.x + (rect.width - w) / 2
  const y = rect.y + rect.height - h - 18
  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)'
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, h / 2)
  ctx.fill()
  ctx.fillStyle = colors.text
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x + w / 2, y + h / 2 + 1)
}

/** Compose l'image avant | après (PNG 1080×960). Nécessite un canvas (navigateur). */
export async function composeShareImage({ beforeBlob, afterBlob, beforeLabel, afterLabel, caption }) {
  const colors = readColors()
  const layout = shareLayout({ width: SHARE_WIDTH, height: SHARE_HEIGHT })
  const [beforeBitmap, afterBitmap] = await Promise.all([createImageBitmap(beforeBlob), createImageBitmap(afterBlob)])

  try {
    const canvas = document.createElement('canvas')
    canvas.width = SHARE_WIDTH
    canvas.height = SHARE_HEIGHT
    const ctx = canvas.getContext('2d')

    ctx.fillStyle = colors.bg
    ctx.fillRect(0, 0, SHARE_WIDTH, SHARE_HEIGHT)

    drawCover(ctx, beforeBitmap, layout.before, colors.tile)
    drawCover(ctx, afterBitmap, layout.after, colors.tile)
    drawLabel(ctx, beforeLabel, layout.before, colors)
    drawLabel(ctx, afterLabel, layout.after, colors)

    const { caption: box } = layout
    const centerX = box.x + box.width / 2
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = colors.text
    ctx.font = `800 52px ${colors.font}`
    ctx.fillText(caption, centerX, box.y + box.height * 0.42)
    ctx.fillStyle = colors.textTertiary
    ctx.font = `500 26px ${colors.font}`
    ctx.fillText('Suivi de poids', centerX, box.y + box.height * 0.78)

    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Image non générée'))), 'image/png')
    })
  } finally {
    beforeBitmap.close?.()
    afterBitmap.close?.()
  }
}

// --- Rapport du mois (1080×1350) ---

export const REPORT_WIDTH = 1080
export const REPORT_HEIGHT = 1350
const REPORT_PAD = 72
const REPORT_HEADER = 330
const REPORT_FOOTER = 90
const REPORT_PHOTOS_HEIGHT = 400
const REPORT_TILE_GAP = 24

/**
 * Mise en page du rapport : en-tête (titre, chiffre clé), photos optionnelles (deux cadres 9:16),
 * grille de tuiles 2 colonnes, pied de page. Fonction pure.
 */
export function reportLayout({ withPhotos = false, tileCount = 6, width = REPORT_WIDTH, height = REPORT_HEIGHT } = {}) {
  const inner = width - REPORT_PAD * 2
  const header = { x: REPORT_PAD, y: REPORT_PAD, width: inner, height: REPORT_HEADER }
  let y = header.y + header.height
  let photos = null
  if (withPhotos) {
    const h = REPORT_PHOTOS_HEIGHT
    const w = Math.round(h * PHOTO_ASPECT)
    const left = Math.round((width - (w * 2 + REPORT_TILE_GAP)) / 2)
    photos = {
      before: { x: left, y, width: w, height: h },
      after: { x: left + w + REPORT_TILE_GAP, y, width: w, height: h },
    }
    y += h + REPORT_TILE_GAP
  }
  const footer = { x: REPORT_PAD, y: height - REPORT_PAD - REPORT_FOOTER + 40, width: inner, height: REPORT_FOOTER - 40 }
  const rows = Math.max(1, Math.ceil(tileCount / 2))
  const available = footer.y - REPORT_TILE_GAP - y
  const tileHeight = Math.min(180, Math.floor((available - REPORT_TILE_GAP * (rows - 1)) / rows))
  const tileWidth = Math.floor((inner - REPORT_TILE_GAP) / 2)
  // Bloc de tuiles centré verticalement dans l'espace restant (pas de grand vide en bas).
  const blockHeight = rows * tileHeight + (rows - 1) * REPORT_TILE_GAP
  y += Math.max(0, Math.floor((available - blockHeight) / 2))
  const tiles = Array.from({ length: tileCount }, (_, index) => ({
    x: REPORT_PAD + (index % 2) * (tileWidth + REPORT_TILE_GAP),
    y: y + Math.floor(index / 2) * (tileHeight + REPORT_TILE_GAP),
    width: tileWidth,
    height: tileHeight,
  }))
  return { header, photos, tiles, footer }
}

/**
 * Contenu texte du rapport partagé : { title, subtitle, hero, heroCaption, tone, tiles[{ label, value }] }.
 * `isGood(delta)` (useChallengeStats) donne la couleur du chiffre clé.
 */
export function buildReportContent(report, { unit = 'kg', title, rangeLabel, isGood = () => null, formatCmDelta }) {
  const trend = report.trend
  const tiles = []
  if (report.min != null) {
    tiles.push({
      label: 'Min – max',
      value: `${formatWeight(report.min)} – ${formatWeightWithUnit(report.max, unit)}`,
    })
  }
  tiles.push({ label: 'Rythme moyen', value: report.pacePerWeek != null ? formatSignedPace(report.pacePerWeek, unit) : '—' })
  tiles.push({
    label: 'Régularité',
    value: report.adherence.expected ? `${report.adherence.done}/${report.adherence.expected} pesées` : `${report.entriesCount} pesée${report.entriesCount > 1 ? 's' : ''}`,
  })
  tiles.push({ label: 'Meilleure série', value: `${report.bestStreak} pesée${report.bestStreak > 1 ? 's' : ''}` })
  if (report.measurements.total != null && formatCmDelta) {
    tiles.push({ label: 'Mensurations', value: formatCmDelta(report.measurements.total) })
  }
  if (report.badges.length) {
    tiles.push({ label: 'Badges', value: `${report.badges.length} obtenu${report.badges.length > 1 ? 's' : ''}` })
  }
  const good = trend ? isGood(trend.delta) : null
  return {
    title,
    subtitle: rangeLabel,
    hero: trend ? formatDelta(trend.delta, unit) : '—',
    heroCaption: trend
      ? `Tendance ${formatWeight(trend.start)} → ${formatWeightWithUnit(trend.end, unit)}`
      : 'Pas de pesée ce mois-ci',
    tone: good === true ? 'good' : good === false ? 'bad' : 'neutral',
    tiles,
  }
}

function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text
  let value = text
  while (value.length > 1 && ctx.measureText(`${value}…`).width > maxWidth) value = value.slice(0, -1)
  return `${value}…`
}

/** Compose l'image du rapport (PNG 1080×1350). `photos` : { beforeBlob, afterBlob, beforeLabel, afterLabel } | null. */
export async function composeReportImage({ content, photos = null }) {
  const base = readColors()
  const style = getComputedStyle(document.documentElement)
  const colors = {
    ...base,
    good: style.getPropertyValue('--color-good-text').trim() || '#4ade74',
    bad: style.getPropertyValue('--color-danger-text').trim() || '#ff7a70',
    accent: style.getPropertyValue('--color-accent').trim() || '#f0913a',
    card: style.getPropertyValue('--color-bg-card').trim() || '#1c1c1e',
  }
  const layout = reportLayout({ withPhotos: Boolean(photos), tileCount: content.tiles.length })
  const bitmaps = photos ? await Promise.all([createImageBitmap(photos.beforeBlob), createImageBitmap(photos.afterBlob)]) : []

  try {
    const canvas = document.createElement('canvas')
    canvas.width = REPORT_WIDTH
    canvas.height = REPORT_HEIGHT
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = colors.bg
    ctx.fillRect(0, 0, REPORT_WIDTH, REPORT_HEIGHT)

    const { header } = layout
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = colors.accent
    ctx.font = `700 30px ${colors.font}`
    ctx.fillText(fitText(ctx, content.subtitle, header.width), header.x, header.y + 30)
    ctx.fillStyle = colors.text
    ctx.font = `800 60px ${colors.font}`
    ctx.fillText(fitText(ctx, content.title, header.width), header.x, header.y + 102)
    ctx.fillStyle = content.tone === 'good' ? colors.good : content.tone === 'bad' ? colors.bad : colors.text
    ctx.font = `800 112px ${colors.font}`
    ctx.fillText(content.hero, header.x - 4, header.y + 232)
    ctx.fillStyle = colors.textSecondary
    ctx.font = `500 32px ${colors.font}`
    ctx.fillText(fitText(ctx, content.heroCaption, header.width), header.x, header.y + 292)

    if (photos && layout.photos) {
      drawCover(ctx, bitmaps[0], layout.photos.before, colors.tile)
      drawCover(ctx, bitmaps[1], layout.photos.after, colors.tile)
      drawLabel(ctx, photos.beforeLabel, layout.photos.before, colors)
      drawLabel(ctx, photos.afterLabel, layout.photos.after, colors)
    }

    content.tiles.forEach((tile, index) => {
      const rect = layout.tiles[index]
      ctx.fillStyle = colors.card
      ctx.beginPath()
      ctx.roundRect(rect.x, rect.y, rect.width, rect.height, RADIUS)
      ctx.fill()
      ctx.textAlign = 'left'
      ctx.fillStyle = colors.textSecondary
      ctx.font = `600 26px ${colors.font}`
      ctx.fillText(fitText(ctx, tile.label, rect.width - 56), rect.x + 28, rect.y + rect.height / 2 - 14)
      ctx.fillStyle = colors.text
      ctx.font = `700 40px ${colors.font}`
      ctx.fillText(fitText(ctx, tile.value, rect.width - 56), rect.x + 28, rect.y + rect.height / 2 + 34)
    })

    ctx.textAlign = 'center'
    ctx.fillStyle = colors.textTertiary
    ctx.font = `500 26px ${colors.font}`
    ctx.fillText('Suivi de poids', REPORT_WIDTH / 2, layout.footer.y + layout.footer.height)

    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Image non générée'))), 'image/png')
    })
  } finally {
    bitmaps.forEach((bitmap) => bitmap.close?.())
  }
}

export function makeReportFile(blob, month) {
  return new File([blob], `rapport-${month}.png`, { type: 'image/png' })
}

export const shareFilename = (date) => `avant-apres-${date}.png`

export function makeShareFile(blob, date) {
  return new File([blob], shareFilename(date), { type: 'image/png' })
}

export const canShareFile = (file) => Boolean(navigator.canShare?.({ files: [file] }))

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

/**
 * Partage le fichier (feuille native) ou, sans support, le télécharge.
 * -> 'shared' | 'downloaded' | 'cancelled' | 'needs-gesture'.
 * 'needs-gesture' : le navigateur (iOS) exige un geste utilisateur frais ; l'appelant garde le fichier
 * et rappelle cette fonction au prochain toucher (appel synchrone au geste, sans téléchargement).
 */
export async function shareOrDownload(file, title = 'Avant / après') {
  if (canShareFile(file)) {
    try {
      await navigator.share({ files: [file], title })
      return 'shared'
    } catch (error) {
      if (error?.name === 'AbortError') return 'cancelled'
      if (error?.name === 'NotAllowedError') return 'needs-gesture'
      // autre échec du partage natif : repli sur le téléchargement
    }
  }
  downloadBlob(file, file.name)
  return 'downloaded'
}
