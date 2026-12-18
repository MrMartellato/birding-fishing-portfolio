import { NextResponse } from 'next/server'
import { getDistinctLocations } from '@/lib/photos'

export const dynamic = 'force-dynamic'

/** Locations already used in the library, most-used first (for admin autocomplete). */
export async function GET() {
  try {
    const locations = await getDistinctLocations()
    return NextResponse.json({ locations })
  } catch (error) {
    console.error('Error fetching locations:', error)
    return NextResponse.json({ locations: [] })
  }
}
