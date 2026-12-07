export const PHOTO_LIBRARY_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif'

export const PHOTO_ASPECT = 9 / 16
/** Cartes de la collection : portrait 3:4. */
export const CARD_ASPECT = 3 / 4
const TARGET_RATIO = PHOTO_ASPECT
const MAX_WIDTH = 720
const WEBP_QUALITY = 0.75
const SIGNED_URL_TTL = 60 * 60 * 24 * 7

export { SIGNED_URL_TTL }

export function photoStoragePath(userId, date) {
  return `${userId}/${date}.webp`
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.addEventListener('load', () => resolve(image))
    image.addEventListener('error', () => reject(new Error('Impossible de lire la photo.')))
    image.src = url
  })
}

function canvasToWebpBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Impossible de compresser la photo.'))
          return
        }
        resolve(blob)
      },
      'image/webp',
      WEBP_QUALITY,
    )
  })
}

/** Taille de sortie d'un recadrage : largeur fixe, hauteur selon le ratio (largeur / hauteur). */
export function cropOutputSize(aspect = PHOTO_ASPECT, maxWidth = MAX_WIDTH) {
  return { width: maxWidth, height: Math.round(maxWidth / aspect) }
}

/** Recadre en WebP ; `aspect` (défaut 9:16 des photos) fixe les proportions de sortie. */
export async function cropImageToBlob(imageSrc, pixelCrop, { aspect = PHOTO_ASPECT, maxWidth = MAX_WIDTH } = {}) {
  const image = await loadImage(imageSrc)
  const { width: outputWidth, height: outputHeight } = cropOutputSize(aspect, maxWidth)
  const canvas = document.createElement('canvas')
  canvas.width = outputWidth
  canvas.height = outputHeight

  const context = canvas.getContext('2d')
  context.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    outputWidth,
    outputHeight,
  )

  return canvasToWebpBlob(canvas)
}

export function processPhotoFile(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const image = new Image()

    image.onload = () => {
      URL.revokeObjectURL(objectUrl)

      const sourceRatio = image.width / image.height
      let sourceX
      let sourceY
      let sourceWidth
      let sourceHeight

      if (sourceRatio > TARGET_RATIO) {
        sourceHeight = image.height
        sourceWidth = image.height * TARGET_RATIO
        sourceX = (image.width - sourceWidth) / 2
        sourceY = 0
      } else {
        sourceWidth = image.width
        sourceHeight = image.width / TARGET_RATIO
        sourceX = 0
        sourceY = (image.height - sourceHeight) / 2
      }

      const outputWidth = MAX_WIDTH
      const outputHeight = Math.round(MAX_WIDTH / TARGET_RATIO)
      const canvas = document.createElement('canvas')
      canvas.width = outputWidth
      canvas.height = outputHeight

      const context = canvas.getContext('2d')
      context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, outputWidth, outputHeight)

      canvasToWebpBlob(canvas).then(resolve).catch(reject)
    }

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('Impossible de lire la photo.'))
    }

    image.src = objectUrl
  })
}

export async function createSignedPhotoUrl(supabaseClient, storagePath) {
  const { data, error } = await supabaseClient.storage
    .from('progress-photos')
    .createSignedUrl(storagePath, SIGNED_URL_TTL)

  if (error) throw error
  return data.signedUrl
}
