import fs from 'fs'
import path from 'path'

const dataDir = path.join(process.cwd(), 'data')
const photosFile = path.join(dataDir, 'photos.json')

export type Photo = {
  id: string
  category: 'birding' | 'fishing' | 'planespotting'
  species: string
  scientificName: string
  dateCaptured: string
  filename: string
  uploadedAt: string
  camera?: {
    make?: string
    model?: string
    iso?: number
    aperture?: string
    shutterSpeed?: string
    focalLength?: string
    lens?: string
  }
}

// Ensure data directory exists
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true })
}

// Initialize photos file if it doesn't exist
if (!fs.existsSync(photosFile)) {
  fs.writeFileSync(photosFile, JSON.stringify([]))
}

export function getPhotos(category?: 'birding' | 'fishing' | 'planespotting'): Photo[] {
  try {
    const data = fs.readFileSync(photosFile, 'utf-8')
    const photos: Photo[] = JSON.parse(data)
    
    if (category) {
      return photos.filter((photo) => photo.category === category)
    }
    
    return photos
  } catch (error) {
    console.error('Error reading photos:', error)
    return []
  }
}

export function addPhoto(photo: Omit<Photo, 'id' | 'uploadedAt'>): Photo {
  try {
    const photos = getPhotos()
    const newPhoto: Photo = {
      ...photo,
      id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
      uploadedAt: new Date().toISOString(),
    }
    
    photos.push(newPhoto)
    fs.writeFileSync(photosFile, JSON.stringify(photos, null, 2))
    
    return newPhoto
  } catch (error) {
    console.error('Error adding photo:', error)
    throw error
  }
}

export function updatePhoto(id: string, updates: Partial<Omit<Photo, 'id' | 'uploadedAt' | 'filename'>>): Photo | null {
  try {
    const photos = getPhotos()
    const photoIndex = photos.findIndex((photo) => photo.id === id)
    
    if (photoIndex === -1) {
      return null
    }
    
    // Update the photo
    photos[photoIndex] = {
      ...photos[photoIndex],
      ...updates,
    }
    
    fs.writeFileSync(photosFile, JSON.stringify(photos, null, 2))
    
    return photos[photoIndex]
  } catch (error) {
    console.error('Error updating photo:', error)
    throw error
  }
}

export function deletePhoto(id: string): boolean {
  try {
    const photos = getPhotos()
    const photoIndex = photos.findIndex((photo) => photo.id === id)
    
    if (photoIndex === -1) {
      return false
    }
    
    // Delete the file from uploads directory
    const photo = photos[photoIndex]
    const filepath = path.join(process.cwd(), 'public', 'uploads', photo.filename)
    if (fs.existsSync(filepath)) {
      fs.unlinkSync(filepath)
    }
    
    // Remove from array
    photos.splice(photoIndex, 1)
    fs.writeFileSync(photosFile, JSON.stringify(photos, null, 2))
    
    return true
  } catch (error) {
    console.error('Error deleting photo:', error)
    throw error
  }
}

export type GroupedPhoto = {
  species: string
  scientificName: string
  category: 'birding' | 'fishing' | 'planespotting'
  latestPhoto: Photo
  firstPhoto: Photo
  dateFirstCaptured: string
  photoCount: number
  allPhotos: Photo[]
}

export function getPhotosGroupedBySpecies(category?: 'birding' | 'fishing' | 'planespotting'): GroupedPhoto[] {
  const photos = getPhotos(category)
  
  // Group photos by species and scientificName (case-insensitive)
  const grouped = new Map<string, Photo[]>()
  
  for (const photo of photos) {
    const key = `${photo.species.toLowerCase()}|${photo.scientificName.toLowerCase()}`
    if (!grouped.has(key)) {
      grouped.set(key, [])
    }
    grouped.get(key)!.push(photo)
  }
  
  // Convert to array and sort each group by uploadedAt (latest first)
  const result: GroupedPhoto[] = []
  
  for (const [key, photoList] of grouped.entries()) {
    // Sort by dateCaptured ascending, then uploadedAt ascending (for finding first photo)
    const sortedByDateAsc = [...photoList].sort((a, b) => {
      const dateDiff = new Date(a.dateCaptured).getTime() - new Date(b.dateCaptured).getTime()
      if (dateDiff !== 0) return dateDiff
      return new Date(a.uploadedAt).getTime() - new Date(b.uploadedAt).getTime()
    })
    
    // Sort by dateCaptured descending, then uploadedAt descending (for finding latest photo)
    const sortedByDateDesc = [...photoList].sort((a, b) => {
      const dateDiff = new Date(b.dateCaptured).getTime() - new Date(a.dateCaptured).getTime()
      if (dateDiff !== 0) return dateDiff
      return new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
    })
    
    // Find the earliest date captured (first photo of this species)
    // If multiple photos have the same date, use the one uploaded first
    const firstPhoto = sortedByDateAsc[0]
    const dateFirstCaptured = new Date(firstPhoto.dateCaptured).toISOString().split('T')[0] // Format as YYYY-MM-DD
    
    // Find the latest date captured (most recent photo of this species)
    // If multiple photos have the same date, use the one uploaded last
    const latestPhoto = sortedByDateDesc[0]
    
    // Keep original list sorted by uploadedAt descending for display
    photoList.sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime())
    result.push({
      species: latestPhoto.species,
      scientificName: latestPhoto.scientificName,
      category: latestPhoto.category,
      latestPhoto,
      firstPhoto,
      dateFirstCaptured,
      photoCount: photoList.length,
      allPhotos: photoList,
    })
  }
  
  // Sort result by latest photo's uploadedAt (latest first)
  result.sort((a, b) => 
    new Date(b.latestPhoto.uploadedAt).getTime() - new Date(a.latestPhoto.uploadedAt).getTime()
  )
  
  return result
}

export function getPhotosBySpecies(
  species: string,
  scientificName: string,
  category?: 'birding' | 'fishing' | 'planespotting'
): Photo[] {
  const photos = getPhotos(category)
  
  return photos
    .filter(
      (photo) =>
        photo.species.toLowerCase() === species.toLowerCase() &&
        photo.scientificName.toLowerCase() === scientificName.toLowerCase()
    )
    .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime())
}

