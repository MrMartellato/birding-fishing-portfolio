import { NextRequest, NextResponse } from 'next/server'
import { extractLocationSuggestions } from '@/lib/photon'

export const dynamic = 'force-dynamic'

const PHOTON_URL = 'https://photon.komoot.io/api/'
const CACHE_TTL_MS = 60 * 60 * 1000
const CACHE_MAX = 200
const cache = new Map<string, { at: number; suggestions: string[] }>()

/**
 * GET /api/places?q=rice+lake — general location autocomplete via Photon
 * (OpenStreetMap data, no API key). Returns { suggestions: string[] }.
 * On any upstream problem it returns an empty list so the client falls back to
 * the local suggestions.
 */
export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get('q') || '').trim()
  if (query.length < 2 || query.length > 120) {
    return NextResponse.json({ suggestions: [] })
  }

  const key = query.toLowerCase()
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    return NextResponse.json({ suggestions: hit.suggestions })
  }

  try {
    const url = `${PHOTON_URL}?q=${encodeURIComponent(query)}&limit=10&lang=en`
    const res = await fetch(url, {
      headers: { 'User-Agent': 'birding-fishing-portfolio/1.0 (personal life-list admin)' },
      signal: AbortSignal.timeout(5000),
      cache: 'no-store',
    })
    if (!res.ok) throw new Error(`Photon responded ${res.status}`)
    const data = await res.json()
    const suggestions = extractLocationSuggestions(data, 8)

    if (cache.size >= CACHE_MAX) {
      const oldest = cache.keys().next().value
      if (oldest !== undefined) cache.delete(oldest)
    }
    cache.set(key, { at: Date.now(), suggestions })
    return NextResponse.json({ suggestions })
  } catch (error) {
    console.warn('Photon lookup failed:', error instanceof Error ? error.message : error)
    return NextResponse.json({ suggestions: [] })
  }
}
