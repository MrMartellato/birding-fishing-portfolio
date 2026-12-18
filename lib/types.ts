export const CATEGORIES = ['birding', 'fishing', 'planespotting'] as const

export type Category = (typeof CATEGORIES)[number]

export function isCategory(value: unknown): value is Category {
  return typeof value === 'string' && (CATEGORIES as readonly string[]).includes(value)
}

export type CameraMetadata = {
  make?: string
  model?: string
  iso?: number
  aperture?: string
  shutterSpeed?: string
  focalLength?: string
  lens?: string
}

export type PhotoSource = {
  width: number
  avif: string
  webp: string
}

export type Photo = {
  id: string
  category: Category
  species: string
  scientificName: string
  dateCaptured: string
  /** General location, e.g. "Tommy Thompson Park, Toronto" */
  location?: string
  /** Airline (planespotting only), e.g. "Porter Airlines" */
  airline?: string
  camera?: CameraMetadata
  uploadedAt: string
  /** Intrinsic dimensions of the (auto-oriented) original */
  width: number
  height: number
  /** Responsive derivatives served from R2, smallest first */
  sources: PhotoSource[]
  /** Largest WebP, used as the <img> fallback */
  src: string
}

export type PhotoUploadInput = {
  photoId: string
  originalKey: string
  category: Category
  species: string
  scientificName: string
  dateCaptured: string
  location?: string
  airline?: string
}

export type PhotoUpdate = Partial<
  Pick<
    Photo,
    'category' | 'species' | 'scientificName' | 'dateCaptured' | 'location' | 'airline'
  >
>

export type GroupedPhoto = {
  key: string
  species: string
  scientificName: string
  category: Category
  latestPhoto: Photo
  firstPhoto: Photo
  dateFirstCaptured: string
  dateLatestCaptured: string
  photoCount: number
  allPhotos: Photo[]
}

/**
 * One card/row in the gallery. In stacked mode it represents a species
 * (cover photo = latest); in expanded mode each photo is its own item.
 */
export type GalleryItem = {
  key: string
  speciesKey: string
  species: string
  scientificName: string
  category: Category
  photo: Photo
  group: GroupedPhoto
  /** Caption line, e.g. "First seen Jun 2025" or "Taken Jun 30, 2025" */
  dateLabel: string
  /** Lowercase version used in aria-label descriptions */
  dateAria: string
  /** Number of photos in the species stack (1 when expanded) */
  stackCount: number
  showLatestLifer: boolean
}
