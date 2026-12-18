import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated } from '@/lib/auth'
import {
  PhotoServiceError,
  deletePhotoRecord,
  updatePhotoRecord,
  isValidDateOnly,
} from '@/lib/photos'
import { isCategory } from '@/lib/types'

export const dynamic = 'force-dynamic'

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!isAuthenticated(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id } = await params
    if (!id) {
      return NextResponse.json({ error: 'Photo ID is required' }, { status: 400 })
    }

    const success = await deletePhotoRecord(id)
    if (!success) {
      return NextResponse.json({ error: 'Photo not found' }, { status: 404 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Delete error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!isAuthenticated(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id } = await params
    if (!id) {
      return NextResponse.json({ error: 'Photo ID is required' }, { status: 400 })
    }

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
    }

    const { species, scientificName, dateCaptured, category, location, airline } =
      body as Record<string, unknown>

    const updates: Parameters<typeof updatePhotoRecord>[1] = {}
    if (species !== undefined) updates.species = String(species)
    if (scientificName !== undefined) updates.scientificName = String(scientificName)
    if (dateCaptured !== undefined) {
      if (!isValidDateOnly(dateCaptured)) {
        return NextResponse.json({ error: 'Invalid capture date' }, { status: 400 })
      }
      updates.dateCaptured = dateCaptured
    }
    if (location !== undefined) updates.location = String(location)
    if (airline !== undefined) updates.airline = String(airline)
    if (category !== undefined) {
      if (!isCategory(category)) {
        return NextResponse.json({ error: 'Invalid category' }, { status: 400 })
      }
      updates.category = category
    }

    const updatedPhoto = await updatePhotoRecord(id, updates)
    if (!updatedPhoto) {
      return NextResponse.json({ error: 'Photo not found' }, { status: 404 })
    }

    return NextResponse.json({ photo: updatedPhoto })
  } catch (error) {
    if (error instanceof PhotoServiceError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Update error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
