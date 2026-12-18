import type { Category, GroupedPhoto, Photo } from './types'

export type SortMode = 'recent' | 'lifer' | 'newest' | 'alpha'

export const SORT_OPTIONS: { value: SortMode; label: string }[] = [
  { value: 'recent', label: 'Latest sighting' },
  { value: 'lifer', label: 'First discovered' },
  { value: 'newest', label: 'Newest lifers' },
  { value: 'alpha', label: 'Name A–Z' },
]

export function speciesKey(photo: Pick<Photo, 'species' | 'scientificName'>): string {
  return `${photo.species.trim().toLowerCase()}|${photo.scientificName.trim().toLowerCase()}`
}

function time(value: string | undefined): number {
  if (!value) return 0
  const t = new Date(value).getTime()
  return Number.isNaN(t) ? 0 : t
}

/**
 * Group a flat list of photos into one entry per species.
 * Pure function — safe to use on both server and client.
 */
export function groupPhotosBySpecies(photos: Photo[]): GroupedPhoto[] {
  const grouped = new Map<string, Photo[]>()

  for (const photo of photos) {
    const key = speciesKey(photo)
    const list = grouped.get(key)
    if (list) list.push(photo)
    else grouped.set(key, [photo])
  }

  const result: GroupedPhoto[] = []

  for (const [key, photoList] of grouped.entries()) {
    const byCapturedAsc = [...photoList].sort((a, b) => {
      const diff = time(a.dateCaptured) - time(b.dateCaptured)
      return diff !== 0 ? diff : time(a.uploadedAt) - time(b.uploadedAt)
    })
    const byCapturedDesc = [...byCapturedAsc].reverse()

    const firstPhoto = byCapturedAsc[0]
    const latestPhoto = byCapturedDesc[0]

    result.push({
      key,
      species: latestPhoto.species,
      scientificName: latestPhoto.scientificName,
      category: latestPhoto.category,
      latestPhoto,
      firstPhoto,
      dateFirstCaptured: firstPhoto.dateCaptured.slice(0, 10),
      dateLatestCaptured: latestPhoto.dateCaptured.slice(0, 10),
      photoCount: photoList.length,
      allPhotos: byCapturedDesc,
    })
  }

  return result
}

export function sortGroups(groups: GroupedPhoto[], mode: SortMode): GroupedPhoto[] {
  const sorted = [...groups]
  sorted.sort((a, b) => {
    switch (mode) {
      case 'lifer':
        return (
          time(a.dateFirstCaptured) - time(b.dateFirstCaptured) ||
          a.species.localeCompare(b.species)
        )
      case 'newest':
        return (
          time(b.dateFirstCaptured) - time(a.dateFirstCaptured) ||
          a.species.localeCompare(b.species)
        )
      case 'alpha':
        return a.species.localeCompare(b.species)
      case 'recent':
      default:
        return (
          time(b.dateLatestCaptured) - time(a.dateLatestCaptured) ||
          time(b.latestPhoto.uploadedAt) - time(a.latestPhoto.uploadedAt) ||
          a.species.localeCompare(b.species)
        )
    }
  })
  return sorted
}

export function countSpecies(photos: Photo[], category: Category): number {
  const keys = new Set<string>()
  for (const photo of photos) {
    if (photo.category === category) keys.add(speciesKey(photo))
  }
  return keys.size
}

export function countSightings(photos: Photo[], category: Category): number {
  return photos.filter((photo) => photo.category === category).length
}

/** The species whose first-ever sighting is the most recent. */
export function latestLiferKey(groups: GroupedPhoto[]): string | null {
  let best: GroupedPhoto | null = null
  for (const group of groups) {
    if (!best || time(group.dateFirstCaptured) > time(best.dateFirstCaptured)) {
      best = group
    }
  }
  return best ? best.key : null
}
