import type { Category } from '@/lib/types'

export type CatalogOption = {
  /** Canonical name inserted into the form field */
  label: string
  /** Secondary display value (scientific name, ICAO/IATA codes, country…) */
  detail: string
  /** Extra search terms separated by "|" */
  keywords: string
  /** Pre-normalized search fields (built once when the catalog loads) */
  sLabel: string
  sDetail: string
  sKeywords: string[]
}

export type SearchMode = 'label' | 'detail'

type RawRow = [string, string, string?]

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

const cache = new Map<string, Promise<CatalogOption[]>>()

function fetchOptions(name: string): Promise<CatalogOption[]> {
  let pending = cache.get(name)
  if (!pending) {
    pending = fetch(`/catalog/${name}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load catalog: ${name}`)
        return res.json() as Promise<RawRow[]>
      })
      .then((rows) =>
        rows.map(([label, detail, keywords]) => ({
          label,
          detail: detail || '',
          keywords: keywords || '',
          sLabel: normalize(label),
          sDetail: normalize(detail || ''),
          sKeywords: (keywords || '')
            .split('|')
            .map((term) => normalize(term))
            .filter(Boolean),
        }))
      )
    pending.catch(() => cache.delete(name))
    cache.set(name, pending)
  }
  return pending
}

/** Species/type catalog for a category (birds & fish: species; planespotting: aircraft types). */
export function loadSpeciesCatalog(category: Category): Promise<CatalogOption[]> {
  return fetchOptions(category === 'planespotting' ? 'aircraft' : category)
}

/** Airline suggestions (used by the planespotting form). */
export function loadAirlines(): Promise<CatalogOption[]> {
  return fetchOptions('airlines')
}

let staticLocations: Promise<string[]> | null = null

function fetchStaticLocations(): Promise<string[]> {
  if (!staticLocations) {
    staticLocations = fetch('/catalog/locations.json')
      .then((res) => (res.ok ? (res.json() as Promise<string[]>) : []))
      .catch(() => [])
  }
  return staticLocations
}

/**
 * Location suggestions: places already used in the photo library (live from
 * /api/locations) merged with the starter list in /catalog/locations.json.
 * Fetched fresh each time so newly used places show up straight away.
 */
export async function loadLocationOptions(): Promise<CatalogOption[]> {
  const [starter, used] = await Promise.all([
    fetchStaticLocations(),
    fetch('/api/locations', { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<{ locations?: string[] }>) : { locations: [] }))
      .then((data) => data.locations || [])
      .catch(() => [] as string[]),
  ])

  const seen = new Set<string>()
  const merged: string[] = []
  for (const name of [...used, ...starter]) {
    const trimmed = String(name || '').trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(trimmed)
  }
  merged.sort((a, b) => a.localeCompare(b))

  return merged.map(toLocationOption)
}

function toLocationOption(label: string): CatalogOption {
  return {
    label,
    detail: '',
    keywords: '',
    sLabel: normalize(label),
    sDetail: '',
    sKeywords: [],
  }
}

/**
 * Remote location suggestions via our /api/places proxy (Photon, OpenStreetMap).
 * Used alongside the local suggestions for the Location field.
 */
export async function loadPhotonLocations(query: string): Promise<CatalogOption[]> {
  const q = query.trim()
  if (q.length < 2) return []
  try {
    const res = await fetch(`/api/places?q=${encodeURIComponent(q)}`, { cache: 'no-store' })
    if (!res.ok) return []
    const data = (await res.json()) as { suggestions?: string[] }
    return (data.suggestions || []).map(toLocationOption)
  } catch {
    return []
  }
}

function hasWordStart(haystack: string, needle: string): boolean {
  let index = haystack.indexOf(needle)
  while (index !== -1) {
    if (index === 0 || /[\s\-/(),.'"]/.test(haystack[index - 1])) return true
    index = haystack.indexOf(needle, index + 1)
  }
  return false
}

/**
 * Ranked autocomplete suggestions. An empty query returns the first few
 * entries so the dropdown arrow always has something to show; free text that
 * doesn't match anything can still be used as-is.
 */
export function searchCatalog(
  options: CatalogOption[],
  query: string,
  mode: SearchMode = 'label',
  limit = 12
): CatalogOption[] {
  if (options.length === 0) return []
  const q = normalize(query)
  if (!q) return options.slice(0, limit)

  const ranked: { option: CatalogOption; rank: number; label: string }[] = []

  for (const option of options) {
    const primary = mode === 'detail' ? option.sDetail : option.sLabel
    const secondary = mode === 'detail' ? option.sLabel : option.sDetail

    let rank = -1
    if (primary === q) rank = 0
    else if (primary.startsWith(q)) rank = 1
    else if (hasWordStart(primary, q)) rank = 2
    else if (primary.includes(q)) rank = 3
    else if (secondary === q) rank = 4
    else if (secondary.startsWith(q)) rank = 5
    else if (hasWordStart(secondary, q)) rank = 6
    else if (secondary.includes(q)) rank = 7
    else {
      for (const keyword of option.sKeywords) {
        if (keyword === q) {
          rank = 8
          break
        }
        if (keyword.startsWith(q) || keyword.includes(q)) rank = 9
      }
    }

    if (rank >= 0) ranked.push({ option, rank, label: option.sLabel })
  }

  ranked.sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label))
  return ranked.slice(0, limit).map((entry) => entry.option)
}
