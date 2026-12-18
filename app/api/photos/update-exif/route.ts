import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated } from '@/lib/auth'
import { refreshAllExif } from '@/lib/photos'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(request: NextRequest) {
  try {
    if (!isAuthenticated(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const results = await refreshAllExif()
    return NextResponse.json({ message: 'EXIF data update completed', results })
  } catch (error) {
    console.error('Error updating EXIF data:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
