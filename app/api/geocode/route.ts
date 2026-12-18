import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * Turn a BigDataCloud reverse-geocode response into a short, general place
 * name like "Toronto, ON" or "London, England" (never a street address).
 */
export function formatGeneralLocation(data: Record<string, unknown>): string | null {
  const city = str(data.city)
  const locality = str(data.locality)
  const subdivision = str(data.principalSubdivision)
  const subdivisionCode = str(data.principalSubdivisionCode)
  const countryName = str(data.countryName)
  const countryCode = str(data.countryCode)

  const place = city || locality || subdivision
  if (!place) return countryName || null

  const code = subdivisionCode.includes('-')
    ? subdivisionCode.split('-').pop() || ''
    : subdivisionCode

  if ((countryCode === 'CA' || countryCode === 'US') && code) {
    return `${place}, ${code}`
  }
  if (subdivision && subdivision !== place) {
    return `${place}, ${subdivision}`
  }
  return countryName ? `${place}, ${countryName}` : place
}

/** GET /api/geocode?lat=..&lon=.. — general place name for EXIF GPS coordinates. */
export async function GET(request: NextRequest) {
  const lat = Number(request.nextUrl.searchParams.get('lat'))
  const lon = Number(request.nextUrl.searchParams.get('lon'))

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 90 ||
    Math.abs(lon) > 180
  ) {
    return NextResponse.json({ error: 'Invalid coordinates' }, { status: 400 })
  }

  try {
    const response = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`,
      {
        headers: { 'User-Agent': 'birding-fishing-portfolio/1.0' },
        signal: AbortSignal.timeout(6000),
        cache: 'no-store',
      }
    )
    if (!response.ok) throw new Error(`Geocoder responded ${response.status}`)
    const data = (await response.json()) as Record<string, unknown>
    return NextResponse.json({ location: formatGeneralLocation(data) })
  } catch (error) {
    console.warn(
      'Reverse geocoding failed:',
      error instanceof Error ? error.message : error
    )
    return NextResponse.json({ location: null })
  }
}
