import { getSql, isUuid } from './db'
import { extractCameraMetadata } from './exif'
import {
  ALLOWED_SHARP_FORMATS,
  MAX_ORIGINAL_BYTES,
  MAX_UPLOAD_MB,
  derivativeKeys,
  fullVariantKey,
  processAndUploadDerivatives,
  readImageDimensions,
  renderFullSizeJpeg,
} from './images'
import {
  deleteObjectsBestEffort,
  getOriginalObject,
  privateObjectExists,
  publicUrl,
  putPrivateObject,
} from './storage'
import {
  isCategory,
  type CameraMetadata,
  type Category,
  type Photo,
  type PhotoSource,
  type PhotoUpdate,
  type PhotoUploadInput,
} from './types'

export class PhotoServiceError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'PhotoServiceError'
    this.status = status
  }
}

type PhotoRow = {
  id: string
  category: string
  species: string
  scientific_name: string
  date_captured: string
  location: string | null
  airline: string | null
  camera: unknown
  original_key: string
  image_key: string
  width: number
  height: number
  sizes: unknown
  is_demo: boolean
  uploaded_at: string | Date
}

const SELECT_COLUMNS = `id::text AS id, category, species, scientific_name,
  to_char(date_captured, 'YYYY-MM-DD') AS date_captured, location, airline, camera,
  original_key, image_key, width, height, sizes, is_demo, uploaded_at`

function parseSizes(value: unknown): number[] {
  let parsed: unknown = value
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed)
    } catch {
      return []
    }
  }
  if (!Array.isArray(parsed)) return []
  return parsed
    .map((item) => Number(item))
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b)
}

function parseCamera(value: unknown): CameraMetadata | undefined {
  if (!value) return undefined
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      return parsed && typeof parsed === 'object' ? (parsed as CameraMetadata) : undefined
    } catch {
      return undefined
    }
  }
  return typeof value === 'object' ? (value as CameraMetadata) : undefined
}

function toIsoString(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? new Date(0).toISOString() : date.toISOString()
}

/** Build the per-photo source list from the public R2 base URL and stored key. */
export function buildPhotoSources(imageKey: string, sizes: number[]): PhotoSource[] {
  const base = publicUrl(imageKey)
  return sizes.map((width) => ({
    width,
    avif: `${base}/${width}.avif`,
    webp: `${base}/${width}.webp`,
  }))
}

export function rowToPhoto(row: PhotoRow): Photo {
  const sizes = parseSizes(row.sizes)
  const sources = buildPhotoSources(row.image_key, sizes)
  const largest = sources[sources.length - 1]
  return {
    id: row.id,
    category: row.category as Category,
    species: row.species,
    scientificName: row.scientific_name,
    dateCaptured: String(row.date_captured).slice(0, 10),
    location: row.location ?? undefined,
    airline: row.airline ?? undefined,
    camera: parseCamera(row.camera),
    uploadedAt: toIsoString(row.uploaded_at),
    width: Number(row.width),
    height: Number(row.height),
    sources,
    src: largest ? largest.webp : publicUrl(`${row.image_key}/${Math.max(...sizes, 0)}.webp`),
  }
}

async function queryRows(text: string, params: unknown[] = []): Promise<PhotoRow[]> {
  const sql = getSql()
  return (await sql.query(text, params)) as unknown as PhotoRow[]
}

export function isValidDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

export async function getPhotos(category?: Category): Promise<Photo[]> {
  const rows = category
    ? await queryRows(
        `SELECT ${SELECT_COLUMNS} FROM photos WHERE category = $1 ORDER BY uploaded_at ASC`,
        [category]
      )
    : await queryRows(`SELECT ${SELECT_COLUMNS} FROM photos ORDER BY uploaded_at ASC`)
  return rows.map(rowToPhoto)
}

export async function getPhotoById(id: string): Promise<Photo | null> {
  if (!isUuid(id)) return null
  const rows = await queryRows(`SELECT ${SELECT_COLUMNS} FROM photos WHERE id = $1::uuid`, [id])
  return rows[0] ? rowToPhoto(rows[0]) : null
}

/** Distinct non-empty locations already used, most-used first. */
export async function getDistinctLocations(): Promise<string[]> {
  const sql = getSql()
  const rows = (await sql.query(
    `SELECT location, count(*)::int AS count
       FROM photos
      WHERE location IS NOT NULL AND btrim(location) <> ''
      GROUP BY location
      ORDER BY count DESC, location ASC`
  )) as unknown as { location: string; count: number }[]
  return rows.map((row) => row.location)
}

/**
 * Called after the browser has uploaded an original to the private R2 bucket.
 * Pulls the original, generates web derivatives, reads EXIF and writes the row.
 */
export async function createPhotoFromUpload(input: PhotoUploadInput): Promise<Photo> {
  const { photoId, originalKey, category, dateCaptured } = input
  const species = String(input.species || '').trim()
  const scientificName = String(input.scientificName || '').trim()
  const location = String(input.location || '').trim().slice(0, 160)
  const airline =
    category === 'planespotting' ? String(input.airline || '').trim().slice(0, 100) : ''

  if (!isUuid(photoId)) throw new PhotoServiceError(400, 'Invalid photo id')
  if (!isCategory(category)) throw new PhotoServiceError(400, 'Invalid category')
  if (
    typeof originalKey !== 'string' ||
    !originalKey.startsWith(`originals/${photoId}.`) ||
    !/^originals\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/i.test(originalKey)
  ) {
    throw new PhotoServiceError(400, 'Invalid upload reference')
  }
  if (!species) throw new PhotoServiceError(400, 'Species is required')
  if (species.length > 160) throw new PhotoServiceError(400, 'Species name is too long')
  if (!scientificName) throw new PhotoServiceError(400, 'Scientific name is required')
  if (scientificName.length > 160) throw new PhotoServiceError(400, 'Scientific name is too long')
  if (!isValidDateOnly(dateCaptured)) throw new PhotoServiceError(400, 'Invalid capture date')

  const existing = await queryRows(`SELECT ${SELECT_COLUMNS} FROM photos WHERE id = $1::uuid`, [
    photoId,
  ])
  if (existing[0]) throw new PhotoServiceError(409, 'This photo has already been processed')

  // 1. Fetch the original uploaded to the private bucket
  let original: Buffer
  try {
    const object = await getOriginalObject(originalKey)
    original = object.body
  } catch (error) {
    console.error('Original object not found:', error)
    throw new PhotoServiceError(
      400,
      'The uploaded file was not found in storage. Please try uploading again.'
    )
  }

  const cleanupOriginal = () => deleteObjectsBestEffort([originalKey], [])

  if (original.length === 0) {
    await cleanupOriginal()
    throw new PhotoServiceError(400, 'The uploaded file is empty')
  }
  if (original.length > MAX_ORIGINAL_BYTES) {
    await cleanupOriginal()
    throw new PhotoServiceError(413, `Photo must be ${MAX_UPLOAD_MB} MB or smaller`)
  }

  // 2. Make sure it really is an image we can process
  try {
    const dims = await readImageDimensions(original)
    if (!ALLOWED_SHARP_FORMATS.has(dims.format)) throw new Error(`Unsupported format ${dims.format}`)
  } catch (error) {
    console.error('Unsupported image upload:', error)
    await cleanupOriginal()
    throw new PhotoServiceError(
      400,
      'That file is not a supported image. Upload a JPEG, PNG, WebP or AVIF.'
    )
  }

  // 3. Camera metadata (read from the original; never copied to the derivatives)
  const camera = await extractCameraMetadata(original)

  // 4. Generate and upload responsive derivatives to the public bucket
  let processed
  try {
    processed = await processAndUploadDerivatives(original, photoId)
  } catch (error) {
    console.error('Image processing failed:', error)
    await cleanupOriginal()
    throw new PhotoServiceError(500, 'Could not process this image. Please try again.')
  }

  // 4b. Sanitized full-resolution variant for family downloads (private bucket).
  // If this fails the photo still works; the family route regenerates it lazily.
  let fullKey: string | null = null
  try {
    const fullJpeg = await renderFullSizeJpeg(original)
    fullKey = fullVariantKey(photoId)
    await putPrivateObject(fullKey, fullJpeg, 'image/jpeg')
  } catch (error) {
    console.error('Full-size variant generation failed:', error)
    fullKey = null
  }

  // 5. Save the record
  try {
    const inserted = await queryRows(
      `INSERT INTO photos
        (id, category, species, scientific_name, date_captured, location, airline, camera,
         original_key, image_key, width, height, sizes)
       VALUES ($1::uuid, $2, $3, $4, $5::date, $6, $7, $8::jsonb, $9, $10, $11, $12, $13::jsonb)
       RETURNING ${SELECT_COLUMNS}`,
      [
        photoId,
        category,
        species,
        scientificName,
        dateCaptured,
        location || null,
        airline || null,
        camera ? JSON.stringify(camera) : null,
        originalKey,
        processed.imageKey,
        processed.width,
        processed.height,
        JSON.stringify(processed.sizes),
      ]
    )
    if (!inserted[0]) throw new Error('Insert returned no row')
    return rowToPhoto(inserted[0])
  } catch (error) {
    console.error('Failed to save photo record:', error)
    await deleteObjectsBestEffort(
      fullKey ? [originalKey, fullKey] : [originalKey],
      derivativeKeys(processed.imageKey, processed.sizes)
    )
    if (error instanceof PhotoServiceError) throw error
    throw new PhotoServiceError(500, 'Could not save the photo. Please try again.')
  }
}

export async function updatePhotoRecord(id: string, updates: PhotoUpdate): Promise<Photo | null> {
  if (!isUuid(id)) return null

  const sets: string[] = []
  const params: unknown[] = []
  const set = (column: string, value: unknown, cast = '') => {
    params.push(value)
    sets.push(`${column} = $${params.length}${cast}`)
  }

  if (updates.species !== undefined) {
    const value = updates.species.trim()
    if (!value) throw new PhotoServiceError(400, 'Species is required')
    set('species', value.slice(0, 160))
  }
  if (updates.scientificName !== undefined) {
    const value = updates.scientificName.trim()
    if (!value) throw new PhotoServiceError(400, 'Scientific name is required')
    set('scientific_name', value.slice(0, 160))
  }
  if (updates.dateCaptured !== undefined) {
    if (!isValidDateOnly(updates.dateCaptured)) {
      throw new PhotoServiceError(400, 'Invalid capture date')
    }
    set('date_captured', updates.dateCaptured, '::date')
  }
  if (updates.location !== undefined) {
    set('location', updates.location.trim().slice(0, 160) || null)
  }
  if (updates.airline !== undefined) {
    set('airline', updates.airline.trim().slice(0, 100) || null)
  }
  if (updates.category !== undefined) {
    if (!isCategory(updates.category)) throw new PhotoServiceError(400, 'Invalid category')
    set('category', updates.category)
  }

  if (sets.length === 0) return getPhotoById(id)

  params.push(id)
  const rows = await queryRows(
    `UPDATE photos SET ${sets.join(', ')} WHERE id = $${params.length}::uuid RETURNING ${SELECT_COLUMNS}`,
    params
  )
  return rows[0] ? rowToPhoto(rows[0]) : null
}

export async function deletePhotoRecord(id: string): Promise<boolean> {
  if (!isUuid(id)) return false

  const rows = await queryRows(
    `DELETE FROM photos WHERE id = $1::uuid RETURNING ${SELECT_COLUMNS}`,
    [id]
  )
  const row = rows[0]
  if (!row) return false

  const sizes = parseSizes(row.sizes)
  await deleteObjectsBestEffort(
    [row.original_key, fullVariantKey(row.id)],
    derivativeKeys(row.image_key, sizes)
  )
  return true
}

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export type FamilyDownloadFile = {
  id: string
  filename: string
  fullKey: string
}

/**
 * Prepare sanitized full-resolution files for the family page.
 * Ensures the `full/<id>.jpg` variant exists (generating it from the original
 * if necessary) and returns friendly, unique download filenames.
 */
export async function getFamilyDownloadFiles(ids: string[]): Promise<FamilyDownloadFile[]> {
  const uniqueIds = [...new Set(ids.filter((id) => isUuid(id)))]
  if (uniqueIds.length === 0) return []

  const placeholders = uniqueIds.map((_, index) => `$${index + 1}::uuid`).join(', ')
  const rows = await queryRows(
    `SELECT ${SELECT_COLUMNS} FROM photos WHERE id IN (${placeholders})`,
    uniqueIds
  )
  const byId = new Map(rows.map((row) => [row.id, row]))

  const usedNames = new Set<string>()
  const files: FamilyDownloadFile[] = []

  for (const id of uniqueIds) {
    const row = byId.get(id)
    if (!row) continue

    const fullKey = fullVariantKey(row.id)
    try {
      if (!(await privateObjectExists(fullKey))) {
        const { body } = await getOriginalObject(row.original_key)
        const jpeg = await renderFullSizeJpeg(body)
        await putPrivateObject(fullKey, jpeg, 'image/jpeg')
      }
    } catch (error) {
      console.error(`Could not prepare full-size variant for ${row.id}:`, error)
      continue
    }

    const base = `${String(row.date_captured).slice(0, 10)}-${slugify(row.species) || 'photo'}`
    let filename = `${base}.jpg`
    let counter = 2
    while (usedNames.has(filename.toLowerCase())) {
      filename = `${base}-${counter++}.jpg`
    }
    usedNames.add(filename.toLowerCase())
    files.push({ id: row.id, filename, fullKey })
  }

  return files
}

export type ExifRefreshResult = {
  total: number
  updated: number
  skipped: number
  errors: string[]
}

/** Re-read EXIF from every stored original and refresh the camera column. */
export async function refreshAllExif(): Promise<ExifRefreshResult> {
  const sql = getSql()
  const rows = (await sql.query(
    `SELECT id::text AS id, original_key FROM photos ORDER BY uploaded_at ASC`
  )) as unknown as { id: string; original_key: string }[]

  const results: ExifRefreshResult = {
    total: rows.length,
    updated: 0,
    skipped: 0,
    errors: [],
  }

  for (const row of rows) {
    try {
      const { body } = await getOriginalObject(row.original_key)
      const camera = await extractCameraMetadata(body)
      if (camera) {
        await sql.query(`UPDATE photos SET camera = $1::jsonb WHERE id = $2::uuid`, [
          JSON.stringify(camera),
          row.id,
        ])
        results.updated++
      } else {
        results.skipped++
      }
    } catch (error) {
      results.errors.push(
        `Failed to process ${row.id}: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  return results
}
