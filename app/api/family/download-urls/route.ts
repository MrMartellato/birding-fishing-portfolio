import { NextRequest, NextResponse } from 'next/server'
import { isFamilyAuthenticated } from '@/lib/auth'
import { getFamilyDownloadFiles } from '@/lib/photos'
import { createPrivateDownloadUrl } from '@/lib/storage'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

const MAX_SELECTION = 100
const URL_TTL_SECONDS = 600

/**
 * POST /api/family/download-urls  { ids: string[] }
 * Returns short-lived presigned R2 URLs for sanitized full-resolution JPEGs.
 */
export async function POST(request: NextRequest) {
  try {
    if (!isFamilyAuthenticated(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json().catch(() => null)
    const rawIds = Array.isArray(body?.ids) ? body.ids : []
    const ids = rawIds.map((id: unknown) => String(id || '')).filter(Boolean)

    if (ids.length === 0) {
      return NextResponse.json({ error: 'No photos selected' }, { status: 400 })
    }
    if (ids.length > MAX_SELECTION) {
      return NextResponse.json(
        { error: `Please select ${MAX_SELECTION} photos or fewer at a time.` },
        { status: 400 }
      )
    }

    const files = await getFamilyDownloadFiles(ids)
    if (files.length === 0) {
      return NextResponse.json({ error: 'Selected photos were not found.' }, { status: 404 })
    }

    const withUrls = await Promise.all(
      files.map(async (file) => ({
        id: file.id,
        filename: file.filename,
        url: await createPrivateDownloadUrl(file.fullKey, URL_TTL_SECONDS),
      }))
    )

    return NextResponse.json({ files: withUrls })
  } catch (error) {
    console.error('Family download-urls error:', error)
    return NextResponse.json({ error: 'Could not prepare downloads' }, { status: 500 })
  }
}
