import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

function env(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is not configured`)
  return value
}

let cachedClient: { key: string; client: S3Client } | null = null

/** S3-compatible client for Cloudflare R2 (path-style addressing). */
function getClient(): S3Client {
  const endpoint = `https://${env('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com`
  const key = `${endpoint}|${env('R2_ACCESS_KEY_ID')}`
  if (!cachedClient || cachedClient.key !== key) {
    cachedClient = {
      key,
      client: new S3Client({
        region: 'auto',
        endpoint,
        forcePathStyle: true,
        credentials: {
          accessKeyId: env('R2_ACCESS_KEY_ID'),
          secretAccessKey: env('R2_SECRET_ACCESS_KEY'),
        },
      }),
    }
  }
  return cachedClient.client
}

export function publicBucket(): string {
  return env('R2_PUBLIC_BUCKET')
}

export function privateBucket(): string {
  return env('R2_PRIVATE_BUCKET')
}

/** Public URL for a key in the public bucket. */
export function publicUrl(key: string): string {
  const base = env('R2_PUBLIC_URL').replace(/\/+$/, '')
  return `${base}/${key.replace(/^\/+/, '')}`
}

/** Presigned PUT URL so the browser can upload the original straight to R2. */
export async function createOriginalUploadUrl(
  key: string,
  contentType: string,
  expiresInSeconds = 600
): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: privateBucket(),
    Key: key,
    ContentType: contentType,
  })
  return getSignedUrl(getClient(), command, { expiresIn: expiresInSeconds })
}

export async function getOriginalObject(key: string): Promise<{ body: Buffer; contentType?: string }> {
  const result = await getClient().send(
    new GetObjectCommand({ Bucket: privateBucket(), Key: key })
  )
  if (!result.Body) throw new Error('Empty object body')
  const bytes = await result.Body.transformToByteArray()
  return { body: Buffer.from(bytes), contentType: result.ContentType }
}

/** Store an object in the private bucket (originals, full-size variants). */
export async function putPrivateObject(
  key: string,
  body: Buffer,
  contentType: string
): Promise<void> {
  await getClient().send(
    new PutObjectCommand({
      Bucket: privateBucket(),
      Key: key,
      Body: body,
      ContentType: contentType,
    })
  )
}

export async function privateObjectExists(key: string): Promise<boolean> {
  try {
    await getClient().send(new HeadObjectCommand({ Bucket: privateBucket(), Key: key }))
    return true
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
    const name = (error as { name?: string }).name
    if (status === 404 || name === 'NotFound' || name === 'NoSuchKey') return false
    throw error
  }
}

/** Short-lived presigned GET URL for a private object (family downloads). */
export async function createPrivateDownloadUrl(
  key: string,
  expiresInSeconds = 600
): Promise<string> {
  const command = new GetObjectCommand({ Bucket: privateBucket(), Key: key })
  return getSignedUrl(getClient(), command, { expiresIn: expiresInSeconds })
}

export async function putPublicObject(
  key: string,
  body: Buffer,
  contentType: string
): Promise<void> {
  await getClient().send(
    new PutObjectCommand({
      Bucket: publicBucket(),
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: 'public, max-age=31536000, immutable',
    })
  )
}

async function deleteBatch(bucket: string, keys: string[]): Promise<void> {
  if (keys.length === 0) return
  // S3 DeleteObjects accepts up to 1000 keys per request
  for (let i = 0; i < keys.length; i += 1000) {
    const batch = keys.slice(i, i + 1000)
    await getClient().send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
      })
    )
  }
}

export async function deleteOriginalObjects(keys: string[]): Promise<void> {
  await deleteBatch(privateBucket(), keys)
}

export async function deletePublicObjects(keys: string[]): Promise<void> {
  await deleteBatch(publicBucket(), keys)
}

/**
 * Try to delete stored objects without throwing — used for cleanup paths
 * where a storage hiccup shouldn't mask the original error.
 */
export async function deleteObjectsBestEffort(
  originalKeys: string[],
  publicKeys: string[]
): Promise<void> {
  try {
    await deleteOriginalObjects(originalKeys)
  } catch (error) {
    console.error('Failed to delete original object(s):', error)
  }
  try {
    await deletePublicObjects(publicKeys)
  } catch (error) {
    console.error('Failed to delete public object(s):', error)
  }
}
