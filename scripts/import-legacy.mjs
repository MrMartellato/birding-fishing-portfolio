#!/usr/bin/env node
/**
 * Import photos from the old (pre-migration) site into Neon + R2.
 *
 *   npm run import:legacy -- "C:/path/to/old/birding-fishing-portfolio" [--clear-demo]
 *
 * Expects the old project layout:
 *   data/photos.json      metadata (category, species, scientificName, dateCaptured, filename, uploadedAt, camera)
 *   public/uploads/<file> the uploaded image files
 *
 * Each photo is uploaded to the private bucket (originals/<uuid>.<ext>),
 * resized into AVIF + WebP derivatives in the public bucket and inserted into
 * the `photos` table with is_demo = false. Re-running is safe: row ids are
 * derived deterministically from the legacy entry ids, so already-imported
 * photos are skipped.
 *
 * --clear-demo removes the seeded demo rows (is_demo = true) and their R2
 * objects after a successful import.
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import sharp from 'sharp'
import { DeleteObjectsCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { neon } from '@neondatabase/serverless'
import { extractCameraMetadata } from '../lib/exif.ts'

const args = process.argv.slice(2)
const clearDemo = args.includes('--clear-demo')
const legacyDir = args.find((a) => !a.startsWith('--'))
if (!legacyDir) {
  console.error('Usage: npm run import:legacy -- "C:/path/to/old/birding-fishing-portfolio" [--clear-demo]')
  process.exit(1)
}

const requiredEnv = [
  'DATABASE_URL',
  'R2_ACCOUNT_ID',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_PUBLIC_BUCKET',
  'R2_PRIVATE_BUCKET',
]
const missingEnv = requiredEnv.filter((name) => !process.env[name])
if (missingEnv.length > 0) {
  console.error(`Missing environment variables: ${missingEnv.join(', ')}`)
  process.exit(1)
}

const dataFile = path.join(legacyDir, 'data', 'photos.json')
const uploadsDir = path.join(legacyDir, 'public', 'uploads')
if (!fs.existsSync(dataFile) || !fs.existsSync(uploadsDir)) {
  console.error(`Could not find data/photos.json and public/uploads under ${legacyDir}`)
  process.exit(1)
}

const sql = neon(process.env.DATABASE_URL)
const s3 = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
})
const PUBLIC_BUCKET = process.env.R2_PUBLIC_BUCKET
const PRIVATE_BUCKET = process.env.R2_PRIVATE_BUCKET
const DERIVATIVE_WIDTHS = [400, 800, 1600, 2400]
const MAX_BYTES = 60 * 1024 * 1024

// Canonical common names from the autocomplete catalogs (matched by scientific name)
function loadCatalogNames() {
  const map = new Map()
  for (const file of ['birding.json', 'fishing.json']) {
    const rows = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public', 'catalog', file), 'utf8'))
    for (const [common, scientific] of rows) {
      map.set(String(scientific).toLowerCase(), common)
    }
  }
  return map
}
const catalogBySci = loadCatalogNames()

const titleCase = (value) =>
  value
    .trim()
    .split(/\s+/)
    .map((word) =>
      word
        .split('-')
        .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
        .join('-')
    )
    .join(' ')

function uuidFromLegacyId(id) {
  const hash = crypto.createHash('sha256').update(`legacy-birding-fishing:${id}`).digest()
  hash[6] = (hash[6] & 0x0f) | 0x80
  hash[8] = (hash[8] & 0x3f) | 0x80
  const hex = hash.subarray(0, 16).toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

async function deleteKeys(bucket, keys) {
  for (let i = 0; i < keys.length; i += 1000) {
    const batch = keys.slice(i, i + 1000)
    if (batch.length === 0) continue
    await s3.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
      })
    )
  }
}

const FORMAT_INFO = {
  jpeg: { ext: 'jpg', contentType: 'image/jpeg' },
  png: { ext: 'png', contentType: 'image/png' },
  webp: { ext: 'webp', contentType: 'image/webp' },
  avif: { ext: 'avif', contentType: 'image/avif' },
}

const legacyEntries = JSON.parse(fs.readFileSync(dataFile, 'utf8'))
const stats = { imported: 0, skippedExisting: 0, skippedMissing: 0, skippedInvalid: 0, errors: [] }

for (let index = 0; index < legacyEntries.length; index++) {
  const entry = legacyEntries[index]
  const label = `[${index + 1}/${legacyEntries.length}] ${entry.species}`

  const sourcePath = path.join(uploadsDir, String(entry.filename || ''))
  if (!entry.filename || !fs.existsSync(sourcePath)) {
    stats.skippedMissing++
    console.log(`${label}: skipped (file missing: ${entry.filename})`)
    continue
  }

  const photoId = uuidFromLegacyId(String(entry.id))
  const existing = await sql.query(`SELECT 1 FROM photos WHERE id = $1::uuid`, [photoId])
  if (existing.length > 0) {
    stats.skippedExisting++
    console.log(`${label}: already imported, skipping`)
    continue
  }

  const publicKeys = []
  let originalKey = null
  try {
    const buffer = fs.readFileSync(sourcePath)
    if (buffer.length === 0 || buffer.length > MAX_BYTES) {
      throw new Error(`Unsupported file size (${buffer.length} bytes)`)
    }

    const meta = await sharp(buffer, { failOn: 'error', limitInputPixels: 100_000_000 }).metadata()
    const info = FORMAT_INFO[meta.format || '']
    if (!info || !meta.width || !meta.height) throw new Error(`Unsupported image format: ${meta.format}`)
    const swap = (meta.orientation ?? 1) >= 5
    const width = swap ? meta.height : meta.width
    const height = swap ? meta.width : meta.height

    // Original (the file that was uploaded to the old site) → private bucket
    originalKey = `originals/${photoId}.${info.ext}`
    await s3.send(
      new PutObjectCommand({
        Bucket: PRIVATE_BUCKET,
        Key: originalKey,
        Body: buffer,
        ContentType: info.contentType,
      })
    )

    // Responsive AVIF + WebP derivatives → public bucket
    const maxWidth = Math.min(width, Math.max(...DERIVATIVE_WIDTHS))
    const sizes = Array.from(
      new Set([...DERIVATIVE_WIDTHS.filter((w) => w < maxWidth), maxWidth])
    ).sort((a, b) => a - b)
    const imageKey = `photos/${photoId}`
    for (const size of sizes) {
      const resized = sharp(buffer, { failOn: 'error', limitInputPixels: 100_000_000 })
        .rotate()
        .resize({ width: size, withoutEnlargement: true })

      const avif = await resized.clone().avif({ quality: 52, effort: 4 }).toBuffer()
      const avifKey = `${imageKey}/${size}.avif`
      publicKeys.push(avifKey)
      await s3.send(
        new PutObjectCommand({
          Bucket: PUBLIC_BUCKET,
          Key: avifKey,
          Body: avif,
          ContentType: 'image/avif',
          CacheControl: 'public, max-age=31536000, immutable',
        })
      )

      const webp = await resized.clone().webp({ quality: 82, effort: 4 }).toBuffer()
      const webpKey = `${imageKey}/${size}.webp`
      publicKeys.push(webpKey)
      await s3.send(
        new PutObjectCommand({
          Bucket: PUBLIC_BUCKET,
          Key: webpKey,
          Body: webp,
          ContentType: 'image/webp',
          CacheControl: 'public, max-age=31536000, immutable',
        })
      )
    }

    // Camera metadata: fresh EXIF first, old site's stored camera JSON as fallback
    const freshCamera = await extractCameraMetadata(buffer).catch(() => undefined)
    const oldCamera =
      entry.camera && typeof entry.camera === 'object' && Object.keys(entry.camera).length > 0
        ? entry.camera
        : undefined
    const camera = freshCamera || oldCamera

    const category = ['birding', 'fishing', 'planespotting'].includes(entry.category)
      ? entry.category
      : null
    if (!category) throw new Error(`Invalid category: ${entry.category}`)

    const scientificName = String(entry.scientificName || '').trim()
    const species =
      category === 'planespotting'
        ? String(entry.species || '').trim()
        : catalogBySci.get(scientificName.toLowerCase()) || titleCase(String(entry.species || ''))

    const uploadedAt = Number.isNaN(new Date(entry.uploadedAt).getTime())
      ? new Date().toISOString()
      : new Date(entry.uploadedAt).toISOString()

    await sql.query(
      `INSERT INTO photos
         (id, category, species, scientific_name, date_captured, location, airline, camera,
          original_key, image_key, width, height, sizes, is_demo, uploaded_at)
       VALUES ($1::uuid, $2, $3, $4, $5::date, $6, $7, $8::jsonb, $9, $10, $11, $12, $13::jsonb, false, $14::timestamptz)`,
      [
        photoId,
        category,
        species,
        scientificName,
        entry.dateCaptured,
        entry.location ? String(entry.location).trim() : null,
        category === 'planespotting' && entry.airline ? String(entry.airline).trim() : null,
        camera ? JSON.stringify(camera) : null,
        originalKey,
        imageKey,
        width,
        height,
        JSON.stringify(sizes),
        uploadedAt,
      ]
    )

    stats.imported++
    console.log(
      `${label}: imported as "${species}" (${category}, ${entry.dateCaptured}, ${width}x${height}, sizes ${sizes.join('/')})${freshCamera ? '' : oldCamera ? ' [camera from old data]' : ''}`
    )
  } catch (error) {
    stats.errors.push(`${entry.species} (${entry.filename}): ${error instanceof Error ? error.message : String(error)}`)
    console.error(`${label}: FAILED - ${error instanceof Error ? error.message : error}`)
    // best-effort cleanup of anything already uploaded for this entry
    try {
      if (originalKey) await deleteKeys(PRIVATE_BUCKET, [originalKey])
      if (publicKeys.length > 0) await deleteKeys(PUBLIC_BUCKET, publicKeys)
    } catch (cleanupError) {
      console.error('  cleanup failed:', cleanupError instanceof Error ? cleanupError.message : cleanupError)
    }
  }
}

if (clearDemo) {
  const demoRows = await sql.query(
    `SELECT id::text AS id, original_key, image_key, sizes FROM photos WHERE is_demo = true`
  )
  if (demoRows.length > 0) {
    const originalKeys = []
    const publicKeys = []
    for (const row of demoRows) {
      originalKeys.push(row.original_key)
      const sizes = Array.isArray(row.sizes) ? row.sizes : JSON.parse(row.sizes || '[]')
      for (const size of sizes) {
        publicKeys.push(`${row.image_key}/${size}.avif`, `${row.image_key}/${size}.webp`)
      }
    }
    await deleteKeys(PRIVATE_BUCKET, originalKeys)
    await deleteKeys(PUBLIC_BUCKET, publicKeys)
    await sql.query(`DELETE FROM photos WHERE is_demo = true`)
  }
  console.log(`Removed ${demoRows.length} demo photo(s) and their R2 objects.`)
}

const summary = await sql.query(
  `SELECT category, count(*)::int AS photos, count(DISTINCT lower(btrim(species)) || '|' || lower(btrim(scientific_name)))::int AS species
     FROM photos GROUP BY category ORDER BY category`
)
console.log('\nImport summary:', JSON.stringify(stats))
console.log('Database now:', summary.map((r) => `${r.category}: ${r.species} species / ${r.photos} photos`).join(' | ') || '(empty)')
if (stats.errors.length > 0) process.exitCode = 1
