#!/usr/bin/env node
/**
 * Generate the sanitized full-resolution download variant (`full/<id>.jpg` in
 * the private R2 bucket) for every photo that doesn't have one yet.
 *
 *   npm run backfill:full
 *
 * Safe to run repeatedly. New uploads generate this variant automatically in
 * the upload pipeline; the family download route also regenerates it lazily
 * if it's missing.
 */
import sharp from 'sharp'
import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { neon } from '@neondatabase/serverless'

const required = [
  'DATABASE_URL',
  'R2_ACCOUNT_ID',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_PRIVATE_BUCKET',
]
const missing = required.filter((key) => !process.env[key])
if (missing.length > 0) {
  console.error(`Missing environment variables: ${missing.join(', ')}`)
  process.exit(1)
}

const sql = neon(process.env.DATABASE_URL)
const PRIVATE_BUCKET = process.env.R2_PRIVATE_BUCKET
const s3 = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
})

async function exists(key) {
  try {
    await s3.send(new HeadObjectCommand({ Bucket: PRIVATE_BUCKET, Key: key }))
    return true
  } catch (error) {
    const status = error?.$metadata?.httpStatusCode
    if (status === 404 || error?.name === 'NotFound' || error?.name === 'NoSuchKey') return false
    throw error
  }
}

const rows = await sql.query(
  `SELECT id::text AS id, species, original_key FROM photos ORDER BY uploaded_at ASC`
)
let created = 0
let skipped = 0
let failed = 0

for (let i = 0; i < rows.length; i++) {
  const row = rows[i]
  const fullKey = `full/${row.id}.jpg`
  const label = `[${i + 1}/${rows.length}] ${row.species}`
  try {
    if (await exists(fullKey)) {
      skipped++
      console.log(`${label}: already has full variant`)
      continue
    }
    const original = await s3.send(
      new GetObjectCommand({ Bucket: PRIVATE_BUCKET, Key: row.original_key })
    )
    const buffer = Buffer.from(await original.Body.transformToByteArray())
    const meta = await sharp(buffer, { failOn: 'none' }).metadata()
    const jpeg = await sharp(buffer, { failOn: 'none' })
      .rotate()
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 90 })
      .toBuffer()
    await s3.send(
      new PutObjectCommand({
        Bucket: PRIVATE_BUCKET,
        Key: fullKey,
        Body: jpeg,
        ContentType: 'image/jpeg',
      })
    )
    created++
    console.log(
      `${label}: created ${fullKey} (${meta.width}x${meta.height}, ${(jpeg.length / 1024 / 1024).toFixed(2)} MB)`
    )
  } catch (error) {
    failed++
    console.error(`${label}: FAILED - ${error instanceof Error ? error.message : error}`)
  }
}

console.log(`\nDone. Created ${created}, already existed ${skipped}, failed ${failed}.`)
if (failed > 0) process.exitCode = 1
