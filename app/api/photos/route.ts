import { NextRequest, NextResponse } from 'next/server'
import { getPhotos } from '@/lib/data'

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const category = searchParams.get('category') as 'birding' | 'fishing' | 'planespotting' | null

    const photos = getPhotos(category || undefined)

    return NextResponse.json({ photos })
  } catch (error) {
    console.error('Error fetching photos:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

