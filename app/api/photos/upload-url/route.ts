import crypto from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated } from '@/lib/auth'
import { ALLOWED_UPLOAD_TYPES, MAX_ORIGINAL_BYTES, MAX_UPLOAD_MB } from '@/lib/images'
import { createOriginalUploadUrl } from '@/lib/storage'

export const dynamic = 'force-dynamic'

/**
 * Step 1 of an upload: hand the browser a short-lived presigned PUT URL so the
 * original goes straight to the private R2 bucket (bypassing Vercel's 4.5 MB
 * function body limit). Only JPG/PNG/WebP/AVIF are accepted.
 */
export async function POST(request: NextRequest) {
  try {
    if (!isAuthenticated(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json().catch(() => null)
    const contentType = String(body?.contentType || '').toLowerCase()
    const size = Number(body?.size)

    const extension = ALLOWED_UPLOAD_TYPES[contentType]
    if (!extension) {
      return NextResponse.json(
        { error: 'Unsupported file type. Upload a JPEG, PNG, WebP or AVIF image.' },
        { status: 415 }
      )
    }
    if (!Number.isFinite(size) || size <= 0) {
      return NextResponse.json({ error: 'Invalid file size' }, { status: 400 })
    }
    if (size > MAX_ORIGINAL_BYTES) {
      return NextResponse.json(
        { error: `Photo must be ${MAX_UPLOAD_MB} MB or smaller` },
        { status: 413 }
      )
    }

    const photoId = crypto.randomUUID()
    const key = `originals/${photoId}.${extension}`
    const expiresInSeconds = 600
    const uploadUrl = await createOriginalUploadUrl(key, contentType, expiresInSeconds)

    return NextResponse.json({ photoId, key, uploadUrl, expiresInSeconds })
  } catch (error) {
    console.error('Upload URL error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
