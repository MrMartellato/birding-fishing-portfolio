/**
 * Helpers for turning Photon (photon.komoot.io, OpenStreetMap-based) results
 * into short, general place labels like "Lake Simcoe, ON" or "High Park, Toronto".
 * Businesses, street addresses, transit stops etc. are filtered out.
 */

export type PhotonFeature = {
  properties?: Record<string, unknown>
}

const CA_PROVINCES: Record<string, string> = {
  Ontario: 'ON',
  Quebec: 'QC',
  'British Columbia': 'BC',
  Alberta: 'AB',
  Manitoba: 'MB',
  Saskatchewan: 'SK',
  'Nova Scotia': 'NS',
  'New Brunswick': 'NB',
  'Newfoundland and Labrador': 'NL',
  'Prince Edward Island': 'PE',
  Yukon: 'YT',
  'Northwest Territories': 'NT',
  Nunavut: 'NU',
}

const US_STATES: Record<string, string> = {
  Alabama: 'AL', Alaska: 'AK', Arizona: 'AZ', Arkansas: 'AR', California: 'CA',
  Colorado: 'CO', Connecticut: 'CT', Delaware: 'DE', Florida: 'FL', Georgia: 'GA',
  Hawaii: 'HI', Idaho: 'ID', Illinois: 'IL', Indiana: 'IN', Iowa: 'IA', Kansas: 'KS',
  Kentucky: 'KY', Louisiana: 'LA', Maine: 'ME', Maryland: 'MD', Massachusetts: 'MA',
  Michigan: 'MI', Minnesota: 'MN', Mississippi: 'MS', Missouri: 'MO', Montana: 'MT',
  Nebraska: 'NE', Nevada: 'NV', 'New Hampshire': 'NH', 'New Jersey': 'NJ',
  'New Mexico': 'NM', 'New York': 'NY', 'North Carolina': 'NC', 'North Dakota': 'ND',
  Ohio: 'OH', Oklahoma: 'OK', Oregon: 'OR', Pennsylvania: 'PA', 'Rhode Island': 'RI',
  'South Carolina': 'SC', 'South Dakota': 'SD', Tennessee: 'TN', Texas: 'TX', Utah: 'UT',
  Vermont: 'VT', Virginia: 'VA', Washington: 'WA', 'West Virginia': 'WV',
  Wisconsin: 'WI', Wyoming: 'WY', 'District of Columbia': 'DC',
}

// OSM keys/values that describe general places (no businesses, streets or addresses)
const ALLOWED_KEY_VALUES: Record<string, Set<string> | null> = {
  place: new Set([
    'city', 'town', 'village', 'hamlet', 'suburb', 'quarter', 'neighbourhood',
    'locality', 'county', 'state', 'region', 'province', 'island', 'islet',
    'borough', 'municipality', 'city_district', 'district',
  ]),
  water: null, // lakes, ponds, reservoirs, bays…
  waterway: new Set(['river', 'canal', 'stream', 'riverbank', 'reservoir']),
  natural: new Set([
    'water', 'bay', 'cape', 'peninsula', 'beach', 'peak', 'mountain_range',
    'strait', 'glacier', 'spring', 'wood', 'wetland', 'island', 'cliff', 'heath',
    'scrub', 'fell', 'rock', 'dune',
  ]),
  leisure: new Set(['park', 'nature_reserve', 'garden', 'golf_course']),
  boundary: new Set(['national_park', 'protected_area']),
  aeroway: new Set(['aerodrome']),
}

// Features where the region/province reads better than the nearby town
const PREFER_REGION_KEYS = new Set(['water', 'waterway', 'boundary'])

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function regionFor(props: Record<string, unknown>): string {
  const countryCode = str(props.countrycode).toUpperCase()
  const state = str(props.state)
  if (countryCode === 'CA' && CA_PROVINCES[state]) return CA_PROVINCES[state]
  if (countryCode === 'US' && US_STATES[state]) return US_STATES[state]
  return state
}

function isAllowed(props: Record<string, unknown>): boolean {
  const key = str(props.osm_key)
  const value = str(props.osm_value)
  if (!(key in ALLOWED_KEY_VALUES)) return false
  const allowed = ALLOWED_KEY_VALUES[key]
  return allowed === null || allowed.has(value)
}

/**
 * Format one Photon autocomplete feature as a general location label.
 * Returns null for features we don't want to suggest (businesses, streets…).
 */
export function formatPhotonLocation(feature: PhotonFeature): string | null {
  const props = feature.properties
  if (!props || !isAllowed(props)) return null

  const name = str(props.name) || str(props.city) || str(props.locality) || str(props.county)
  if (!name) return null

  const key = str(props.osm_key)
  const value = str(props.osm_value)
  const city = str(props.city)
  const county = str(props.county)
  const region = regionFor(props)
  const country = str(props.country)

  const isAdministrative = key === 'place' && ['county', 'state', 'region', 'province'].includes(value)

  if (key === 'place' || isAdministrative) {
    if (isAdministrative && region && name !== region) return `${name}, ${region}`
    return region ? `${name}, ${region}` : country ? `${name}, ${country}` : name
  }

  if (PREFER_REGION_KEYS.has(key) || (key === 'natural' && value === 'water')) {
    return region ? `${name}, ${region}` : country ? `${name}, ${country}` : name
  }

  if (city && city.toLowerCase() !== name.toLowerCase()) {
    return `${name}, ${city}`
  }
  if (county && county.toLowerCase() !== name.toLowerCase() && key !== 'leisure') {
    return `${name}, ${county}`
  }
  if (region) return `${name}, ${region}`
  return country ? `${name}, ${country}` : name
}

/** Extract filtered, de-duplicated location labels from a Photon search response. */
export function extractLocationSuggestions(data: unknown, limit = 8): string[] {
  const features = (data as { features?: PhotonFeature[] } | null)?.features
  if (!Array.isArray(features)) return []

  const seen = new Set<string>()
  const suggestions: string[] = []
  for (const feature of features) {
    const label = formatPhotonLocation(feature)
    if (!label) continue
    const key = label.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    suggestions.push(label)
    if (suggestions.length >= limit) break
  }
  return suggestions
}

/**
 * Format a Photon reverse-geocode feature as a general place: prefers the
 * city/town, then district/locality/county, then the feature name itself.
 */
export function formatPhotonReverse(feature: PhotonFeature | undefined): string | null {
  const props = feature?.properties
  if (!props) return null

  const place =
    str(props.city) ||
    str(props.town) ||
    str(props.village) ||
    str(props.district) ||
    str(props.locality) ||
    str(props.county) ||
    str(props.name)
  if (!place) return null

  const region = regionFor(props)
  if (region && place.toLowerCase() !== region.toLowerCase()) {
    const countryCode = str(props.countrycode).toUpperCase()
    if (countryCode === 'CA' || countryCode === 'US') return `${place}, ${region}`
    if (str(props.state)) return `${place}, ${str(props.state)}`
  }
  const country = str(props.country)
  return region ? `${place}, ${region}` : country ? `${place}, ${country}` : place
}
