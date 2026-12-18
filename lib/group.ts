import type { Category, GroupedPhoto, Photo } from './types'

export type SortMode = 'recent' | 'lifer' | 'alpha'
export type SortDirection = 'asc' | 'desc'

export const SORT_OPTIONS: { value: SortMode; label: string }[] = [
  { value: 'recent', label: 'Sighting date' },
  { value: 'lifer', label: 'First discovered' },
  { value: 'alpha', label: 'Name' },
]

/** Sensible starting direction when a sort option is picked. */
export function defaultSortDirection(mode: SortMode): SortDirection {
  return mode === 'recent' ? 'desc' : 'asc'
}

export function speciesKey(photo: Pick<Photo, 'species' | 'scientificName'>): string {
  return `${photo.species.trim().toLowerCase()}|${photo.scientificName.trim().toLowerCase()}`
}

function time(value: string | undefined): number {
  if (!value) return 0
  const t = new Date(value).getTime()
  return Number.isNaN(t) ? 0 : t
}

function directionSign(direction: SortDirection): number {
  return direction === 'asc' ? 1 : -1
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

/** Sort species groups by the chosen field and direction. */
export function sortGroups(
  groups: GroupedPhoto[],
  mode: SortMode,
  direction: SortDirection = defaultSortDirection(mode)
): GroupedPhoto[] {
  const sign = directionSign(direction)
  const sorted = [...groups]
  sorted.sort((a, b) => {
    let cmp = 0
    if (mode === 'lifer') {
      cmp = time(a.dateFirstCaptured) - time(b.dateFirstCaptured)
    } else if (mode === 'alpha') {
      cmp = a.species.localeCompare(b.species)
    } else {
      cmp =
        time(a.dateLatestCaptured) - time(b.dateLatestCaptured) ||
        time(a.latestPhoto.uploadedAt) - time(b.latestPhoto.uploadedAt)
    }
    if (cmp !== 0) return cmp * sign
    return a.species.localeCompare(b.species) || a.key.localeCompare(b.key)
  })
  return sorted
}

export type PhotoEntry = { group: GroupedPhoto; photo: Photo }

/** Flatten species groups into individual photos (one entry per photo). */
export function flattenGroupPhotos(groups: GroupedPhoto[]): PhotoEntry[] {
  const entries: PhotoEntry[] = []
  for (const group of groups) {
    for (const photo of group.allPhotos) {
      entries.push({ group, photo })
    }
  }
  return entries
}

/** Sort individual photos: by their own capture date, species' lifer date, or species name. */
export function sortPhotoEntries(
  entries: PhotoEntry[],
  mode: SortMode,
  direction: SortDirection = defaultSortDirection(mode)
): PhotoEntry[] {
  const sign = directionSign(direction)
  const sorted = [...entries]
  sorted.sort((a, b) => {
    let cmp = 0
    if (mode === 'lifer') {
      cmp =
        time(a.group.dateFirstCaptured) - time(b.group.dateFirstCaptured) ||
        time(a.photo.dateCaptured) - time(b.photo.dateCaptured)
    } else if (mode === 'alpha') {
      cmp =
        a.group.species.localeCompare(b.group.species) ||
        time(a.photo.dateCaptured) - time(b.photo.dateCaptured)
    } else {
      cmp =
        time(a.photo.dateCaptured) - time(b.photo.dateCaptured) ||
        time(a.photo.uploadedAt) - time(b.photo.uploadedAt)
    }
    if (cmp !== 0) return cmp * sign
    return a.group.species.localeCompare(b.group.species) || a.photo.id.localeCompare(b.photo.id)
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
