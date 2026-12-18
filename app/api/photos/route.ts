import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated } from '@/lib/auth'
import { getPhotos, createPhotoFromUpload, PhotoServiceError } from '@/lib/photos'
import { isCategory } from '@/lib/types'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const categoryParam = request.nextUrl.searchParams.get('category')

    if (categoryParam !== null && categoryParam !== '' && !isCategory(categoryParam)) {
      return NextResponse.json({ error: 'Invalid category' }, { status: 400 })
    }

    const photos = await getPhotos(categoryParam ? categoryParam : undefined)
    return NextResponse.json({ photos })
  } catch (error) {
    console.error('Error fetching photos:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/**
 * Step 2 of an upload: the browser has PUT the original into the private R2
 * bucket; process it into web derivatives and save the metadata record.
 */
export async function POST(request: NextRequest) {
  try {
    if (!isAuthenticated(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
    }

    const { photoId, originalKey, category, species, scientificName, dateCaptured, location, airline } =
      body as Record<string, unknown>

    if (!isCategory(category)) {
      return NextResponse.json({ error: 'Invalid category' }, { status: 400 })
    }

    const photo = await createPhotoFromUpload({
      photoId: String(photoId || ''),
      originalKey: String(originalKey || ''),
      category,
      species: String(species || ''),
      scientificName: String(scientificName || ''),
      dateCaptured: String(dateCaptured || ''),
      location: location === undefined || location === null ? undefined : String(location),
      airline: airline === undefined || airline === null ? undefined : String(airline),
    })

    return NextResponse.json({ photo }, { status: 201 })
  } catch (error) {
    if (error instanceof PhotoServiceError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Create photo error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
