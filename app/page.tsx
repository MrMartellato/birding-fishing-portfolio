'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import PhotoModal from '@/app/components/PhotoModal'
import type { Photo, GroupedPhoto } from '@/lib/data'

export default function Home() {
  const [selectedCategory, setSelectedCategory] = useState<'birding' | 'fishing' | 'planespotting'>('birding')
  const [groupedPhotos, setGroupedPhotos] = useState<GroupedPhoto[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedPhoto, setSelectedPhoto] = useState<Photo | null>(null)
  const [allPhotosForSpecies, setAllPhotosForSpecies] = useState<Photo[]>([])
  const [sortBy, setSortBy] = useState<'dateFirstCaptured' | 'dateCaptured'>('dateCaptured')
  const [sortOrder, setSortOrder] = useState<'ascending' | 'descending'>('descending')
  const [birdingCount, setBirdingCount] = useState<number>(0)
  const [fishingCount, setFishingCount] = useState<number>(0)
  const [searchQuery, setSearchQuery] = useState<string>('')

  useEffect(() => {
    fetchPhotos()
    setSearchQuery('') // Reset search when category changes
  }, [selectedCategory])

  const fetchPhotos = async () => {
    try {
      // Fetch all photos to calculate counts
      const allResponse = await fetch('/api/photos')
      const allData = await allResponse.json()
      const allPhotos: Photo[] = allData.photos || []
      
      // Calculate unique species counts for birding and fishing
      const birdingSpecies = new Set<string>()
      const fishingSpecies = new Set<string>()
      
      for (const photo of allPhotos) {
        if (photo.category === 'birding') {
          const key = `${photo.species.toLowerCase()}|${photo.scientificName.toLowerCase()}`
          birdingSpecies.add(key)
        } else if (photo.category === 'fishing') {
          const key = `${photo.species.toLowerCase()}|${photo.scientificName.toLowerCase()}`
          fishingSpecies.add(key)
        }
      }
      
      setBirdingCount(birdingSpecies.size)
      setFishingCount(fishingSpecies.size)
      
      // Fetch photos for selected category
      const response = await fetch(`/api/photos?category=${selectedCategory}`)
      const data = await response.json()
      const photos: Photo[] = data.photos || []
      
      // Group photos by species
      const grouped = new Map<string, Photo[]>()
      for (const photo of photos) {
        const key = `${photo.species.toLowerCase()}|${photo.scientificName.toLowerCase()}`
        if (!grouped.has(key)) {
          grouped.set(key, [])
        }
        grouped.get(key)!.push(photo)
      }
      
      // Convert to GroupedPhoto array
      const groupedArray: GroupedPhoto[] = []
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
        groupedArray.push({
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
      
      // Sort the array based on current sortBy and sortOrder
      if (sortBy === 'dateFirstCaptured') {
        groupedArray.sort((a, b) => {
          const diff = new Date(a.dateFirstCaptured).getTime() - new Date(b.dateFirstCaptured).getTime()
          if (diff !== 0) return sortOrder === 'ascending' ? diff : -diff
          // If dates are the same, use upload order (uploadedAt)
          const uploadDiff = new Date(a.firstPhoto.uploadedAt).getTime() - new Date(b.firstPhoto.uploadedAt).getTime()
          return sortOrder === 'ascending' ? uploadDiff : -uploadDiff
        })
      } else if (sortBy === 'dateCaptured') {
        groupedArray.sort((a, b) => {
          const diff = new Date(a.latestPhoto.dateCaptured).getTime() - new Date(b.latestPhoto.dateCaptured).getTime()
          if (diff !== 0) return sortOrder === 'ascending' ? diff : -diff
          // If dates are the same, use upload order (uploadedAt)
          const uploadDiff = new Date(a.latestPhoto.uploadedAt).getTime() - new Date(b.latestPhoto.uploadedAt).getTime()
          return sortOrder === 'ascending' ? uploadDiff : -uploadDiff
        })
      }
      
      setGroupedPhotos(groupedArray)
    } catch (error) {
      console.error('Error fetching photos:', error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setGroupedPhotos(prev => {
      if (prev.length === 0) return prev
      const sorted = [...prev]
      if (sortBy === 'dateFirstCaptured') {
        sorted.sort((a, b) => {
          const diff = new Date(a.dateFirstCaptured).getTime() - new Date(b.dateFirstCaptured).getTime()
          if (diff !== 0) return sortOrder === 'ascending' ? diff : -diff
          // If dates are the same, use upload order (uploadedAt)
          const uploadDiff = new Date(a.firstPhoto.uploadedAt).getTime() - new Date(b.firstPhoto.uploadedAt).getTime()
          return sortOrder === 'ascending' ? uploadDiff : -uploadDiff
        })
      } else if (sortBy === 'dateCaptured') {
        sorted.sort((a, b) => {
          const diff = new Date(a.latestPhoto.dateCaptured).getTime() - new Date(b.latestPhoto.dateCaptured).getTime()
          if (diff !== 0) return sortOrder === 'ascending' ? diff : -diff
          // If dates are the same, use upload order (uploadedAt)
          const uploadDiff = new Date(a.latestPhoto.uploadedAt).getTime() - new Date(b.latestPhoto.uploadedAt).getTime()
          return sortOrder === 'ascending' ? uploadDiff : -uploadDiff
        })
      }
      return sorted
    })
  }, [sortBy, sortOrder])

  return (
    <>
      <PhotoModal 
        photo={selectedPhoto} 
        allPhotos={allPhotosForSpecies}
        onClose={() => {
          setSelectedPhoto(null)
          setAllPhotosForSpecies([])
        }} 
      />
      <div className="min-h-screen bg-gradient-to-br from-dark-bg via-dark-surface to-dark-card">
      <nav className="bg-dark-surface/80 backdrop-blur-sm border-b border-pastel-purple/20 shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <h1 className="text-2xl font-bold bg-gradient-to-r from-pastel-blue via-pastel-purple to-pastel-pink bg-clip-text text-transparent">
              Eric's Birding, Fishing, and Planespotting Lists
            </h1>
            <Link 
              href="/admin" 
              className="text-sm text-pastel-blue hover:text-pastel-purple font-medium transition-colors"
            >
              Admin
            </Link>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <div className="flex flex-wrap items-center gap-4 mb-6">
            <div className="flex space-x-4">
              <button
                onClick={() => setSelectedCategory('birding')}
                className={`px-6 py-3 rounded-lg font-semibold transition-all ${
                  selectedCategory === 'birding'
                    ? 'bg-gradient-to-r from-pastel-blue to-pastel-purple text-dark-bg shadow-lg shadow-pastel-blue/30'
                    : 'bg-dark-card text-pastel-blue hover:bg-dark-card/80 border border-pastel-blue/30'
                }`}
              >
                🐦 Birding {birdingCount > 0 && `(${birdingCount})`}
              </button>
              <button
                onClick={() => setSelectedCategory('fishing')}
                className={`px-6 py-3 rounded-lg font-semibold transition-all ${
                  selectedCategory === 'fishing'
                    ? 'bg-gradient-to-r from-pastel-green to-pastel-blue text-dark-bg shadow-lg shadow-pastel-green/30'
                    : 'bg-dark-card text-pastel-green hover:bg-dark-card/80 border border-pastel-green/30'
                }`}
              >
                🎣 Fishing {fishingCount > 0 && `(${fishingCount})`}
              </button>
              <button
                onClick={() => setSelectedCategory('planespotting')}
                className={`px-6 py-3 rounded-lg font-semibold transition-all ${
                  selectedCategory === 'planespotting'
                    ? 'bg-gradient-to-r from-pastel-purple to-pastel-pink text-dark-bg shadow-lg shadow-pastel-purple/30'
                    : 'bg-dark-card text-pastel-purple hover:bg-dark-card/80 border border-pastel-purple/30'
                }`}
              >
                ✈️ Planespotting
              </button>
            </div>
            <div className="flex items-center gap-2 ml-auto">
              <label className="text-sm text-pastel-blue font-medium">Sort by:</label>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'dateFirstCaptured' | 'dateCaptured')}
                className="px-4 py-2 bg-dark-surface border border-pastel-purple/30 rounded-lg text-pastel-blue focus:ring-2 focus:ring-pastel-purple focus:border-pastel-purple transition-colors"
              >
                <option value="dateFirstCaptured" className="bg-dark-surface">Date First Captured</option>
                <option value="dateCaptured" className="bg-dark-surface">Date Captured (Latest)</option>
              </select>
              <select
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as 'ascending' | 'descending')}
                className="px-4 py-2 bg-dark-surface border border-pastel-purple/30 rounded-lg text-pastel-blue focus:ring-2 focus:ring-pastel-purple focus:border-pastel-purple transition-colors"
              >
                <option value="ascending" className="bg-dark-surface">Ascending</option>
                <option value="descending" className="bg-dark-surface">Descending</option>
              </select>
            </div>
          </div>
          <div className="mb-4">
            <input
              type="text"
              placeholder={`Search ${selectedCategory}...`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full max-w-md px-4 py-2 bg-dark-surface border border-pastel-purple/30 rounded-lg text-pastel-blue placeholder-pastel-blue/50 focus:ring-2 focus:ring-pastel-purple focus:border-pastel-purple transition-colors"
            />
          </div>
        </div>

        {loading ? (
          <div className="text-center py-12">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-pastel-purple"></div>
            <p className="mt-4 text-pastel-blue">Loading photos...</p>
          </div>
        ) : (() => {
          // Filter photos based on search query
          const filteredPhotos = groupedPhotos.filter((grouped) => {
            if (!searchQuery.trim()) return true
            const query = searchQuery.toLowerCase()
            return (
              grouped.species.toLowerCase().includes(query) ||
              grouped.scientificName.toLowerCase().includes(query)
            )
          })
          
          return filteredPhotos.length === 0 ? (
            <div className="text-center py-12 bg-dark-card/50 rounded-lg border border-pastel-purple/20 backdrop-blur-sm">
              <p className="text-pastel-blue text-lg">
                {searchQuery ? `No results found for "${searchQuery}" in the ${selectedCategory} collection.` : `No photos yet in the ${selectedCategory} collection.`}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {filteredPhotos.map((grouped) => (
              <div
                key={`${grouped.species}-${grouped.scientificName}`}
                className="bg-dark-card/60 backdrop-blur-sm rounded-lg border border-pastel-purple/20 overflow-hidden hover:border-pastel-blue/50 hover:shadow-lg hover:shadow-pastel-purple/20 transition-all"
              >
                <div 
                  className="relative h-64 bg-dark-surface overflow-hidden cursor-pointer"
                  onClick={() => {
                    const displayPhoto = sortBy === 'dateFirstCaptured' ? grouped.firstPhoto : grouped.latestPhoto
                    setSelectedPhoto(displayPhoto)
                    setAllPhotosForSpecies(grouped.allPhotos)
                  }}
                >
                  <img
                    src={`/uploads/${sortBy === 'dateFirstCaptured' ? grouped.firstPhoto.filename : grouped.latestPhoto.filename}`}
                    alt={grouped.species}
                    className="w-full h-full object-cover"
                  />
                  {grouped.photoCount > 1 && (
                    <div className="absolute top-2 right-2 bg-dark-surface/90 backdrop-blur-sm px-2 py-1 rounded-lg border border-pastel-purple/30">
                      <span className="text-xs text-pastel-blue font-semibold">
                        {grouped.photoCount} photos
                      </span>
                    </div>
                  )}
                </div>
                <div className="p-4">
                  <h3 className="font-semibold text-lg text-pastel-blue mb-1">
                    {grouped.species}
                  </h3>
                  <p className="text-sm text-pastel-purple italic mb-2">
                    {grouped.scientificName}
                  </p>
                  <div className="space-y-1">
                    <p className="text-xs text-pastel-blue/70">
                      📅 Latest: {(() => {
                        const date = grouped.latestPhoto.dateCaptured.split('-')
                        return new Date(parseInt(date[0]), parseInt(date[1]) - 1, parseInt(date[2])).toLocaleDateString()
                      })()}
                    </p>
                    <p className="text-xs text-pastel-blue/70">
                      🎯 First: {(() => {
                        const date = grouped.dateFirstCaptured.split('-')
                        return new Date(parseInt(date[0]), parseInt(date[1]) - 1, parseInt(date[2])).toLocaleDateString()
                      })()}
                    </p>
                    {sortBy === 'dateFirstCaptured' && (
                      <p className="text-xs text-pastel-purple/70 italic">
                        Showing first photo
                      </p>
                    )}
                    {sortBy === 'dateCaptured' && (
                      <p className="text-xs text-pastel-purple/70 italic">
                        Showing latest photo
                      </p>
                    )}
                  </div>
                </div>
              </div>
              ))}
            </div>
          )
        })()}
      </main>
    </div>
    </>
  )
}

