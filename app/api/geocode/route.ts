import { NextRequest, NextResponse } from 'next/server'
import { formatPhotonReverse, type PhotonFeature } from '@/lib/photon'

export const dynamic = 'force-dynamic'

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * Turn a BigDataCloud reverse-geocode response into a short, general place
 * name like "Toronto, ON" (used as a fallback when Photon can't resolve a place).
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

async function reverseViaPhoton(lat: number, lon: number): Promise<string | null> {
  try {
    const res = await fetch(
      `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&limit=1&lang=en`,
      {
        headers: { 'User-Agent': 'birding-fishing-portfolio/1.0 (personal life-list admin)' },
        signal: AbortSignal.timeout(5000),
        cache: 'no-store',
      }
    )
    if (!res.ok) return null
    const data = (await res.json()) as { features?: PhotonFeature[] }
    return formatPhotonReverse(data.features?.[0])
  } catch {
    return null
  }
}

async function reverseViaBigDataCloud(lat: number, lon: number): Promise<string | null> {
  try {
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`,
      {
        headers: { 'User-Agent': 'birding-fishing-portfolio/1.0' },
        signal: AbortSignal.timeout(6000),
        cache: 'no-store',
      }
    )
    if (!res.ok) return null
    const data = (await res.json()) as Record<string, unknown>
    return formatGeneralLocation(data)
  } catch {
    return null
  }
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

  // Photon (OpenStreetMap) first, BigDataCloud as a fallback
  const location = (await reverseViaPhoton(lat, lon)) || (await reverseViaBigDataCloud(lat, lon))
  if (!location) console.warn('Reverse geocoding returned no place name for', lat, lon)
  return NextResponse.json({ location })
}
