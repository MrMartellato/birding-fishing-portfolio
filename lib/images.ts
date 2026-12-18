import sharp from 'sharp'
import { putPublicObject } from './storage'

/** Widths (px) of the responsive derivatives generated for every photo. */
export const DERIVATIVE_WIDTHS = [400, 800, 1600, 2400] as const

/** Content types the admin upload accepts, mapped to a file extension. */
export const ALLOWED_UPLOAD_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
}

/** Formats sharp can decode from an uploaded original. */
export const ALLOWED_SHARP_FORMATS = new Set(['jpeg', 'png', 'webp', 'avif', 'tiff', 'gif'])

export const MAX_UPLOAD_MB = 60
export const MAX_ORIGINAL_BYTES = MAX_UPLOAD_MB * 1024 * 1024
export const MAX_INPUT_PIXELS = 100_000_000

const IMAGE_OPTIONS = { failOn: 'error' as const, limitInputPixels: MAX_INPUT_PIXELS }

export type ImageDimensions = { format: string; width: number; height: number }

/** Effective dimensions after EXIF auto-orientation. */
export async function readImageDimensions(buffer: Buffer): Promise<ImageDimensions> {
  const meta = await sharp(buffer, IMAGE_OPTIONS).metadata()
  if (!meta.format || !meta.width || !meta.height) {
    throw new Error('Unsupported image file')
  }
  const swap = (meta.orientation ?? 1) >= 5
  return {
    format: meta.format,
    width: swap ? meta.height : meta.width,
    height: swap ? meta.width : meta.height,
  }
}

export type ProcessedImage = {
  width: number
  height: number
  sizes: number[]
  imageKey: string
}

/** Private-bucket key for the sanitized full-resolution download variant. */
export function fullVariantKey(photoId: string): string {
  return `full/${photoId}.jpg`
}

/**
 * Sanitized full-resolution JPEG for family downloads: auto-oriented, EXIF/GPS
 * and other metadata stripped, original pixel dimensions preserved.
 */
export async function renderFullSizeJpeg(buffer: Buffer): Promise<Buffer> {
  return sharp(buffer, IMAGE_OPTIONS)
    .rotate()
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 90 })
    .toBuffer()
}

/** Public-bucket keys for every derivative of a photo. */
export function derivativeKeys(imageKey: string, sizes: number[]): string[] {
  const keys: string[] = []
  for (const size of sizes) {
    keys.push(`${imageKey}/${size}.avif`, `${imageKey}/${size}.webp`)
  }
  return keys
}

/**
 * Generate responsive AVIF + WebP derivatives (EXIF/GPS stripped, auto-oriented)
 * and upload them to the public R2 bucket under `photos/<photoId>/<width>.<ext>`.
 */
export async function processAndUploadDerivatives(
  buffer: Buffer,
  photoId: string
): Promise<ProcessedImage> {
  const { width, height } = await readImageDimensions(buffer)
  const maxWidth = Math.min(width, Math.max(...DERIVATIVE_WIDTHS))
  const sizes = Array.from(
    new Set([...DERIVATIVE_WIDTHS.filter((w) => w < maxWidth), maxWidth])
  ).sort((a, b) => a - b)

  const imageKey = `photos/${photoId}`
  for (const size of sizes) {
    const resized = sharp(buffer, IMAGE_OPTIONS).rotate().resize({
      width: size,
      withoutEnlargement: true,
    })
    const avif = await resized.clone().avif({ quality: 52, effort: 4 }).toBuffer()
    await putPublicObject(`${imageKey}/${size}.avif`, avif, 'image/avif')

    const webp = await resized.clone().webp({ quality: 82, effort: 4 }).toBuffer()
    await putPublicObject(`${imageKey}/${size}.webp`, webp, 'image/webp')
  }

  return { width, height, sizes, imageKey }
}
