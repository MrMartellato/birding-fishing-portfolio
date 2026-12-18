'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import PhotoModal from '@/app/components/PhotoModal'
import PhotoImage from '@/app/components/PhotoImage'
import CatalogCombobox from '@/app/components/CatalogCombobox'
import {
  loadAirlines,
  loadLocationOptions,
  loadPhotonLocations,
  loadSpeciesCatalog,
  type CatalogOption,
} from '@/app/components/catalog'
import type { Category, Photo } from '@/lib/types'

export default function AdminPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [checkingAuth, setCheckingAuth] = useState(true)
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    fetch('/api/auth/verify', { cache: 'no-store' })
      .then((response) => {
        if (!cancelled) setIsAuthenticated(response.ok)
      })
      .catch(() => {
        if (!cancelled) setIsAuthenticated(false)
      })
      .finally(() => {
        if (!cancelled) setCheckingAuth(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })

      const data = await response.json().catch(() => ({}))

      if (response.ok) {
        setPassword('')
        setIsAuthenticated(true)
      } else {
        setError(data.error || 'Invalid password')
      }
    } catch {
      setError('An error occurred. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
    } catch {
      // ignore network errors on logout
    }
    setIsAuthenticated(false)
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-dark-bg via-dark-surface to-dark-card flex items-center justify-center">
        <p className="text-pastel-blue">Checking session...</p>
      </div>
    )
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-dark-bg via-dark-surface to-dark-card flex items-center justify-center">
        <div className="bg-dark-card/80 backdrop-blur-sm p-8 rounded-lg border border-pastel-purple/20 shadow-lg max-w-md w-full">
          <h1 className="text-2xl font-bold bg-gradient-to-r from-pastel-blue to-pastel-purple bg-clip-text text-transparent mb-6 text-center">
            Admin Login
          </h1>
          <form onSubmit={handleLogin}>
            <div className="mb-4">
              <label htmlFor="password" className="block text-sm font-medium text-pastel-blue mb-2">
                Password
              </label>
              <input
                type="password"
                id="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-2 bg-dark-surface border border-pastel-purple/30 rounded-lg text-pastel-blue placeholder-pastel-blue/50 focus:ring-2 focus:ring-pastel-purple focus:border-pastel-purple transition-colors"
                required
              />
            </div>
            {error && (
              <div className="mb-4 p-3 bg-red-900/30 border border-red-500/30 rounded-lg text-pastel-pink text-sm">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-gradient-to-r from-pastel-blue to-pastel-purple text-dark-bg py-2 px-4 rounded-lg font-semibold hover:from-pastel-purple hover:to-pastel-pink transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-pastel-purple/30"
            >
              {loading ? 'Logging in...' : 'Login'}
            </button>
          </form>
          <div className="mt-4 text-center">
            <Link href="/" className="text-sm text-pastel-blue hover:text-pastel-purple transition-colors">
              ← Back to Portfolio
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return <AdminDashboard onLogout={handleLogout} />
}

/** Species/aircraft + airline suggestions for the admin forms. */
function useCatalogOptions(category: Category): {
  species: CatalogOption[]
  airlines: CatalogOption[]
} {
  const [loaded, setLoaded] = useState<{
    category: Category
    species: CatalogOption[]
    airlines: CatalogOption[]
  }>(() => ({ category, species: [], airlines: [] }))

  useEffect(() => {
    let cancelled = false
    Promise.all([
      loadSpeciesCatalog(category),
      category === 'planespotting' ? loadAirlines() : Promise.resolve<CatalogOption[]>([]),
    ])
      .then(([species, airlines]) => {
        if (!cancelled) setLoaded({ category, species, airlines })
      })
      .catch((error) => console.error('Failed to load catalog:', error))
    return () => {
      cancelled = true
    }
  }, [category])

  return loaded.category === category
    ? { species: loaded.species, airlines: loaded.airlines }
    : { species: [], airlines: [] }
}

/** Location suggestions: places already used in the library + starter list. */
function useLocationOptions(): {
  locations: CatalogOption[]
  refreshLocations: () => void
} {
  const [locations, setLocations] = useState<CatalogOption[]>([])
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    let cancelled = false
    loadLocationOptions()
      .then((options) => {
        if (!cancelled) setLocations(options)
      })
      .catch((error) => console.error('Failed to load locations:', error))
    return () => {
      cancelled = true
    }
  }, [reloadToken])

  const refreshLocations = useCallback(() => setReloadToken((value) => value + 1), [])
  return { locations, refreshLocations }
}

type EditUpdates = {
  species: string
  scientificName: string
  dateCaptured: string
  location: string
  airline?: string
}

function EditModal({ 
  photo, 
  onClose, 
  onSave 
}: { 
  photo: Photo
  onClose: () => void
  onSave: (updates: EditUpdates) => void
}) {
  const [formData, setFormData] = useState({
    species: photo.species,
    scientificName: photo.scientificName,
    dateCaptured: photo.dateCaptured,
    location: photo.location || '',
    airline: photo.airline || '',
  })
  const { species: speciesOptions, airlines: airlineOptions } = useCatalogOptions(photo.category)
  const { locations: locationOptions } = useLocationOptions()

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave({
      species: formData.species,
      scientificName: formData.scientificName,
      dateCaptured: formData.dateCaptured,
      location: formData.location,
      ...(photo.category === 'planespotting' ? { airline: formData.airline } : {}),
    })
  }

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative bg-dark-card border border-pastel-purple/30 rounded-lg p-6 max-w-md w-full mx-4"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center bg-dark-surface/90 hover:bg-dark-surface border border-pastel-purple/30 rounded-full text-pastel-blue hover:text-pastel-purple transition-colors"
          aria-label="Close"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        <h2 className="text-xl font-bold text-pastel-blue mb-4">Edit Photo Information</h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="edit-species" className="block text-sm font-medium text-pastel-blue mb-2">
              {photo.category === 'planespotting' ? 'Type' : 'Species'}
            </label>
            <CatalogCombobox
              id="edit-species"
              value={formData.species}
              onChange={(value) => setFormData((prev) => ({ ...prev, species: value }))}
              onSelect={(option) => {
                if (photo.category === 'planespotting') {
                  setFormData((prev) => ({ ...prev, species: option.label }))
                } else {
                  setFormData((prev) => ({
                    ...prev,
                    species: option.label,
                    scientificName: option.detail,
                  }))
                }
              }}
              options={speciesOptions}
              placeholder={
                photo.category === 'planespotting'
                  ? 'Start typing an aircraft type…'
                  : 'Start typing a species name…'
              }
              required
            />
          </div>

          <div>
            <label htmlFor="edit-scientific" className="block text-sm font-medium text-pastel-blue mb-2">
              {photo.category === 'planespotting' ? 'Registration' : 'Scientific Name'}
            </label>
            {photo.category === 'planespotting' ? (
              <input
                type="text"
                id="edit-scientific"
                value={formData.scientificName}
                onChange={(e) => setFormData({ ...formData, scientificName: e.target.value })}
                className="w-full px-4 py-2 bg-dark-surface border border-pastel-purple/30 rounded-lg text-pastel-blue placeholder-pastel-blue/50 focus:ring-2 focus:ring-pastel-purple focus:border-pastel-purple transition-colors"
                required
              />
            ) : (
              <CatalogCombobox
                id="edit-scientific"
                value={formData.scientificName}
                onChange={(value) => setFormData((prev) => ({ ...prev, scientificName: value }))}
                onSelect={(option) =>
                  setFormData((prev) => ({
                    ...prev,
                    species: option.label,
                    scientificName: option.detail,
                  }))
                }
                options={speciesOptions}
                searchMode="detail"
                placeholder="Start typing a scientific name…"
                required
              />
            )}
          </div>

          {photo.category === 'planespotting' && (
            <div>
              <label htmlFor="edit-airline" className="block text-sm font-medium text-pastel-blue mb-2">
                Airline
              </label>
              <CatalogCombobox
                id="edit-airline"
                value={formData.airline}
                onChange={(value) => setFormData((prev) => ({ ...prev, airline: value }))}
                options={airlineOptions}
                placeholder="e.g., Air Canada"
              />
            </div>
          )}

          <div>
            <label htmlFor="edit-date" className="block text-sm font-medium text-pastel-blue mb-2">
              Date Captured
            </label>
            <input
              type="date"
              id="edit-date"
              value={formData.dateCaptured}
              onChange={(e) => setFormData({ ...formData, dateCaptured: e.target.value })}
              className="w-full px-4 py-2 bg-dark-surface border border-pastel-purple/30 rounded-lg text-pastel-blue focus:ring-2 focus:ring-pastel-purple focus:border-pastel-purple transition-colors"
              required
            />
          </div>

          <div>
            <label htmlFor="edit-location" className="block text-sm font-medium text-pastel-blue mb-2">
              Location <span className="text-pastel-blue/50 font-normal">(general)</span>
            </label>
            <CatalogCombobox
              id="edit-location"
              value={formData.location}
              onChange={(value) => setFormData((prev) => ({ ...prev, location: value }))}
              options={locationOptions}
              remoteSearch={loadPhotonLocations}
              placeholder="Start typing a place…"
            />
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2 bg-dark-surface border border-pastel-purple/30 rounded-lg text-pastel-blue hover:bg-dark-surface/80 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 px-4 py-2 bg-gradient-to-r from-pastel-blue to-pastel-purple text-dark-bg rounded-lg font-semibold hover:from-pastel-purple hover:to-pastel-pink transition-all"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function AdminDashboard({ onLogout }: { onLogout: () => void }) {
  const [formData, setFormData] = useState({
    category: 'birding' as 'birding' | 'fishing' | 'planespotting',
    species: '',
    scientificName: '',
    dateCaptured: '',
    location: '',
    airline: '',
    photo: null as File | null,
  })
  const [uploading, setUploading] = useState(false)
  const [uploadStatus, setUploadStatus] = useState('')
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')
  const [photos, setPhotos] = useState<Photo[]>([])
  const [loadingPhotos, setLoadingPhotos] = useState(true)
  const [selectedPhoto, setSelectedPhoto] = useState<Photo | null>(null)
  const [allPhotosForSpecies, setAllPhotosForSpecies] = useState<Photo[]>([])
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [editingPhoto, setEditingPhoto] = useState<Photo | null>(null)
  const [selectedCategory, setSelectedCategory] = useState<'birding' | 'fishing' | 'planespotting'>('birding')
  const [updatingEXIF, setUpdatingEXIF] = useState(false)
  const [exifUpdateResult, setExifUpdateResult] = useState<{ total: number; updated: number; skipped: number; errors: string[] } | null>(null)
  const [exifNote, setExifNote] = useState('')

  const { species: speciesOptions, airlines: airlineOptions } = useCatalogOptions(formData.category)
  const { locations: locationOptions, refreshLocations } = useLocationOptions()

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  const handleCategoryChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const category = e.target.value as Category
    setFormData((prev) => ({
      ...prev,
      category,
      species: '',
      scientificName: '',
      airline: '',
    }))
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    // A new photo starts with a clean auto-filled date/location
    setFormData((prev) => ({ ...prev, photo: file, dateCaptured: '', location: '' }))
    setExifNote('Reading EXIF data…')
    setError('')

    if (!/^image\/(jpeg|png|webp|avif)$/i.test(file.type)) {
      setExifNote('')
      return
    }

    try {
      // Read EXIF in the browser (works on the File directly, no upload needed)
      const exifr = (await import('exifr')).default
      const data = (await exifr
        .parse(file, { gps: true, mergeOutput: true, reviveValues: true })
        .catch(() => null)) as Record<string, unknown> | null

      if (!data) {
        setExifNote('No EXIF data found — enter the date and location manually.')
        return
      }

      // 1. Capture date
      const rawDate = data.DateTimeOriginal ?? data.CreateDate ?? data.DateTimeDigitized
      let dateValue = ''
      if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
        const year = rawDate.getFullYear()
        const month = String(rawDate.getMonth() + 1).padStart(2, '0')
        const day = String(rawDate.getDate()).padStart(2, '0')
        dateValue = `${year}-${month}-${day}`
      } else if (typeof rawDate === 'string') {
        const match = /^(\d{4})[:\-](\d{2})[:\-](\d{2})/.exec(rawDate)
        if (match) dateValue = `${match[1]}-${match[2]}-${match[3]}`
      }
      if (dateValue) {
        setFormData((prev) => (prev.photo === file ? { ...prev, dateCaptured: dateValue } : prev))
      }

      // 2. GPS → general place name (via our /api/geocode proxy)
      const lat = Number(data.latitude)
      const lon = Number(data.longitude)
      const hasGps =
        Number.isFinite(lat) &&
        Number.isFinite(lon) &&
        !(lat === 0 && lon === 0) &&
        Math.abs(lat) <= 90 &&
        Math.abs(lon) <= 180

      const notes: string[] = []
      if (dateValue) notes.push('date from EXIF')

      if (hasGps) {
        try {
          const res = await fetch(`/api/geocode?lat=${lat}&lon=${lon}`, { cache: 'no-store' })
          const geo = (await res.json()) as { location?: string | null }
          if (geo.location) {
            setFormData((prev) =>
              prev.photo === file && !prev.location.trim()
                ? { ...prev, location: geo.location as string }
                : prev
            )
            notes.push('location from GPS (general area)')
          } else {
            notes.push('GPS found but no place name resolved')
          }
        } catch {
          notes.push('GPS found but the place lookup failed')
        }
      }

      if (notes.length === 0) {
        setExifNote('No EXIF date or GPS found — enter the date and location manually.')
      } else if (!hasGps) {
        setExifNote(`Auto-filled ${notes.join('; ')}. No GPS in this photo, so the location wasn’t filled.`)
      } else {
        setExifNote(`Auto-filled ${notes.join('; ')}. Edit either field if needed.`)
      }
    } catch (error) {
      console.error('EXIF read failed:', error)
      setExifNote('Could not read EXIF data — enter the date and location manually.')
    }
  }

  const fetchPhotos = useCallback(async () => {
    try {
      const response = await fetch(`/api/photos?category=${selectedCategory}`, {
        cache: 'no-store',
      })
      const data = await response.json()
      const allPhotos: Photo[] = data.photos || []
      allPhotos.sort(
        (a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
      )
      setPhotos(allPhotos)
    } catch (error) {
      console.error('Error fetching photos:', error)
    } finally {
      setLoadingPhotos(false)
    }
  }, [selectedCategory])

  useEffect(() => {
    // Async data fetch: the state updates happen after the request resolves
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchPhotos()
  }, [fetchPhotos])

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this photo?')) {
      return
    }

    setDeletingId(id)

    try {
      const response = await fetch(`/api/photos/${id}`, { method: 'DELETE' })
      if (response.ok) {
        setSuccess('Photo deleted successfully!')
        setTimeout(() => setSuccess(''), 3000)
        fetchPhotos()
        refreshLocations()
      } else {
        const data = await response.json().catch(() => ({}))
        setError(data.error || 'Failed to delete photo')
      }
    } catch {
      setError('An error occurred. Please try again.')
    } finally {
      setDeletingId(null)
    }
  }

  const handleEdit = (photo: Photo) => {
    setEditingPhoto(photo)
  }

  const handleUpdateEXIF = async () => {
    if (!confirm('This will update EXIF data for all photos. This may take a while. Continue?')) {
      return
    }

    setUpdatingEXIF(true)
    setExifUpdateResult(null)
    setError('')
    setSuccess('')

    try {
      const response = await fetch('/api/photos/update-exif', { method: 'POST' })
      const data = await response.json().catch(() => ({}))

      if (response.ok) {
        setExifUpdateResult(data.results)
        setSuccess(`EXIF update completed! Updated: ${data.results.updated}, Skipped: ${data.results.skipped}`)
        setTimeout(() => setSuccess(''), 10000)
        fetchPhotos() // Refresh the photos list
      } else {
        setError(data.error || 'Failed to update EXIF data')
      }
    } catch {
      setError('An error occurred while updating EXIF data')
    } finally {
      setUpdatingEXIF(false)
    }
  }

  const handleSaveEdit = async (updates: EditUpdates) => {
    if (!editingPhoto) return

    try {
      const response = await fetch(`/api/photos/${editingPhoto.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      })

      if (response.ok) {
        setSuccess('Photo updated successfully!')
        setTimeout(() => setSuccess(''), 3000)
        setEditingPhoto(null)
        fetchPhotos()
        refreshLocations()
      } else {
        const data = await response.json().catch(() => ({}))
        setError(data.error || 'Failed to update photo')
      }
    } catch {
      setError('An error occurred. Please try again.')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSuccess('')
    setError('')

    const file = formData.photo
    if (!file) {
      setError('Please select a photo')
      return
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/avif']
    if (!allowedTypes.includes(file.type)) {
      setError('Unsupported file type. Upload a JPEG, PNG, WebP or AVIF image.')
      return
    }
    if (file.size > 60 * 1024 * 1024) {
      setError('Photo must be 60 MB or smaller')
      return
    }

    setUploading(true)
    try {
      // 1. Ask the server for a presigned upload URL
      setUploadStatus('Preparing upload...')
      const urlResponse = await fetch('/api/photos/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, contentType: file.type, size: file.size }),
      })
      const urlData = await urlResponse.json().catch(() => ({}))
      if (!urlResponse.ok) {
        setError(urlData.error || 'Failed to prepare upload')
        return
      }

      // 2. Upload the original straight to the private R2 bucket
      setUploadStatus('Uploading photo...')
      let putResponse: Response
      try {
        putResponse = await fetch(urlData.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': file.type },
          body: file,
        })
      } catch {
        setError('Could not reach photo storage. Please check your connection and try again.')
        return
      }
      if (!putResponse.ok) {
        setError(`Upload to storage failed (HTTP ${putResponse.status}). Please try again.`)
        return
      }

      // 3. Ask the server to process the image and save the entry
      setUploadStatus('Processing photo...')
      const response = await fetch('/api/photos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          photoId: urlData.photoId,
          originalKey: urlData.key,
          category: formData.category,
          species: formData.species,
          scientificName: formData.scientificName,
          dateCaptured: formData.dateCaptured,
          location: formData.location,
          airline: formData.category === 'planespotting' ? formData.airline : '',
        }),
      })
      const data = await response.json().catch(() => ({}))

      if (response.ok) {
        setSuccess('Photo uploaded successfully!')
        setFormData({
          category: formData.category,
          species: '',
          scientificName: '',
          dateCaptured: '',
          location: '',
          airline: '',
          photo: null,
        })
        const fileInput = document.getElementById('photo') as HTMLInputElement
        if (fileInput) fileInput.value = ''
        setExifNote('')
        fetchPhotos()
        refreshLocations()
      } else {
        setError(data.error || 'Failed to process photo')
      }
    } catch {
      setError('An error occurred. Please try again.')
    } finally {
      setUploading(false)
      setUploadStatus('')
    }
  }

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
      {editingPhoto && (
        <EditModal
          photo={editingPhoto}
          onClose={() => setEditingPhoto(null)}
          onSave={handleSaveEdit}
        />
      )}
      <div className="min-h-screen bg-gradient-to-br from-dark-bg via-dark-surface to-dark-card">
      <nav className="bg-dark-surface/80 backdrop-blur-sm border-b border-pastel-purple/20 shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <h1 className="text-2xl font-bold bg-gradient-to-r from-pastel-blue via-pastel-purple to-pastel-pink bg-clip-text text-transparent">
              Admin Dashboard
            </h1>
            <div className="flex items-center gap-5">
              <Link
                href="/"
                className="text-sm text-pastel-blue hover:text-pastel-purple font-medium transition-colors"
              >
                ← Back to Portfolio
              </Link>
              <button
                type="button"
                onClick={onLogout}
                className="text-sm text-pastel-blue/70 hover:text-pastel-pink font-medium transition-colors"
              >
                Log out
              </button>
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-dark-card/60 backdrop-blur-sm rounded-lg border border-pastel-purple/20 shadow-lg p-8 mb-8">
          <h2 className="text-xl font-semibold text-pastel-blue mb-6">Upload New Photo</h2>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label htmlFor="photo" className="block text-sm font-medium text-pastel-blue mb-2">
                Photo
              </label>
              <input
                type="file"
                id="photo"
                name="photo"
                accept="image/jpeg,image/png,image/webp,image/avif"
                onChange={handleFileChange}
                className="w-full px-4 py-2 bg-dark-surface border border-pastel-purple/30 rounded-lg text-pastel-blue file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-pastel-purple file:text-dark-bg hover:file:bg-pastel-blue transition-colors focus:ring-2 focus:ring-pastel-purple focus:border-pastel-purple"
                required
              />
              <p className="mt-1.5 text-xs text-pastel-blue/60">
                {exifNote ||
                  'Date and location are filled in automatically from the photo’s EXIF data when available. JPEG, PNG, WebP or AVIF up to 60 MB.'}
              </p>
            </div>

            <div>
              <label htmlFor="category" className="block text-sm font-medium text-pastel-blue mb-2">
                Category
              </label>
              <select
                id="category"
                name="category"
                value={formData.category}
                onChange={handleCategoryChange}
                className="w-full px-4 py-2 bg-dark-surface border border-pastel-purple/30 rounded-lg text-pastel-blue focus:ring-2 focus:ring-pastel-purple focus:border-pastel-purple transition-colors"
                required
              >
                <option value="birding" className="bg-dark-surface">Birding</option>
                <option value="fishing" className="bg-dark-surface">Fishing</option>
                <option value="planespotting" className="bg-dark-surface">Planespotting</option>
              </select>
            </div>

            <div>
              <label htmlFor="species" className="block text-sm font-medium text-pastel-blue mb-2">
                {formData.category === 'planespotting' ? 'Type' : 'Species'}
              </label>
              <CatalogCombobox
                id="species"
                value={formData.species}
                onChange={(value) => setFormData((prev) => ({ ...prev, species: value }))}
                onSelect={(option) => {
                  if (formData.category === 'planespotting') {
                    setFormData((prev) => ({ ...prev, species: option.label }))
                  } else {
                    setFormData((prev) => ({
                      ...prev,
                      species: option.label,
                      scientificName: option.detail,
                    }))
                  }
                }}
                options={speciesOptions}
                placeholder={
                  formData.category === 'planespotting'
                    ? 'Start typing an aircraft type…'
                    : formData.category === 'fishing'
                      ? 'Start typing a fish species…'
                      : 'Start typing a bird species…'
                }
                required
              />
              <p className="mt-1.5 text-xs text-pastel-blue/45">
                {formData.category === 'planespotting'
                  ? 'Start typing to pick from the list of aircraft types. You can still enter your own text.'
                  : 'Start typing to pick from the list — the scientific name fills in automatically. You can still enter your own text.'}
              </p>
            </div>

            <div>
              <label htmlFor="scientificName" className="block text-sm font-medium text-pastel-blue mb-2">
                {formData.category === 'planespotting' ? 'Registration' : 'Scientific Name'}
              </label>
              {formData.category === 'planespotting' ? (
                <>
                  <input
                    type="text"
                    id="scientificName"
                    name="scientificName"
                    value={formData.scientificName}
                    onChange={handleInputChange}
                    className="w-full px-4 py-2 bg-dark-surface border border-pastel-purple/30 rounded-lg text-pastel-blue placeholder-pastel-blue/50 focus:ring-2 focus:ring-pastel-purple focus:border-pastel-purple transition-colors"
                    placeholder="e.g., C-GKQA"
                    required
                  />
                  <p className="mt-1.5 text-xs text-pastel-blue/45">
                    Registrations are unique to each aircraft, so this one is typed in.
                  </p>
                </>
              ) : (
                <CatalogCombobox
                  id="scientificName"
                  value={formData.scientificName}
                  onChange={(value) => setFormData((prev) => ({ ...prev, scientificName: value }))}
                  onSelect={(option) =>
                    setFormData((prev) => ({
                      ...prev,
                      species: option.label,
                      scientificName: option.detail,
                    }))
                  }
                  options={speciesOptions}
                  searchMode="detail"
                  placeholder={
                    formData.category === 'fishing'
                      ? 'e.g., Micropterus salmoides'
                      : 'e.g., Cardinalis cardinalis'
                  }
                  required
                />
              )}
            </div>

            {formData.category === 'planespotting' && (
              <div>
                <label htmlFor="airline" className="block text-sm font-medium text-pastel-blue mb-2">
                  Airline
                </label>
                <CatalogCombobox
                  id="airline"
                  value={formData.airline}
                  onChange={(value) => setFormData((prev) => ({ ...prev, airline: value }))}
                  options={airlineOptions}
                  placeholder="Start typing an airline name…"
                />
              </div>
            )}

            <div>
              <label htmlFor="dateCaptured" className="block text-sm font-medium text-pastel-blue mb-2">
                Date Photo was Captured
              </label>
              <input
                type="date"
                id="dateCaptured"
                name="dateCaptured"
                value={formData.dateCaptured}
                onChange={handleInputChange}
                className="w-full px-4 py-2 bg-dark-surface border border-pastel-purple/30 rounded-lg text-pastel-blue focus:ring-2 focus:ring-pastel-purple focus:border-pastel-purple transition-colors"
                required
              />
            </div>

            <div>
              <label htmlFor="location" className="block text-sm font-medium text-pastel-blue mb-2">
                Location <span className="text-pastel-blue/50 font-normal">(general)</span>
              </label>
              <CatalogCombobox
                id="location"
                value={formData.location}
                onChange={(value) => setFormData((prev) => ({ ...prev, location: value }))}
                options={locationOptions}
                remoteSearch={loadPhotonLocations}
                placeholder="Start typing a place…"
              />
              <p className="mt-1.5 text-xs text-pastel-blue/45">
                General area only (park, lake, city or airport). Suggestions include places you’ve already
                used plus live results from OpenStreetMap (Photon).
              </p>
            </div>

            {success && (
              <div className="p-4 bg-green-900/30 border border-pastel-green/30 rounded-lg text-pastel-green">
                {success}
              </div>
            )}

            {error && (
              <div className="p-4 bg-red-900/30 border border-red-500/30 rounded-lg text-pastel-pink">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={uploading}
              className="w-full bg-gradient-to-r from-pastel-blue to-pastel-purple text-dark-bg py-3 px-4 rounded-lg font-semibold hover:from-pastel-purple hover:to-pastel-pink transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-pastel-purple/30"
            >
              {uploading ? uploadStatus || 'Uploading...' : 'Upload Photo'}
            </button>
          </form>
        </div>

        {/* Photos List */}
        <div>
          <div className="mb-6">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-semibold text-pastel-blue">Photos</h2>
              <button
                onClick={handleUpdateEXIF}
                disabled={updatingEXIF}
                className="px-4 py-2 bg-gradient-to-r from-pastel-green to-pastel-blue text-dark-bg rounded-lg font-semibold hover:from-pastel-blue hover:to-pastel-purple transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-pastel-green/30 text-sm"
              >
                {updatingEXIF ? 'Updating EXIF...' : 'Update All EXIF Data'}
              </button>
            </div>
            {exifUpdateResult && (
              <div className="mb-4 p-4 bg-dark-surface/50 border border-pastel-blue/30 rounded-lg">
                <p className="text-sm text-pastel-blue mb-2">
                  <strong>EXIF Update Results:</strong>
                </p>
                <p className="text-xs text-pastel-blue/70">
                  Total: {exifUpdateResult.total} | Updated: {exifUpdateResult.updated} | Skipped: {exifUpdateResult.skipped}
                  {exifUpdateResult.errors.length > 0 && (
                    <span className="text-pastel-pink"> | Errors: {exifUpdateResult.errors.length}</span>
                  )}
                </p>
                {exifUpdateResult.errors.length > 0 && (
                  <details className="mt-2">
                    <summary className="text-xs text-pastel-pink cursor-pointer">Show errors</summary>
                    <ul className="mt-2 text-xs text-pastel-pink/70 space-y-1">
                      {exifUpdateResult.errors.slice(0, 10).map((error, i) => (
                        <li key={i}>{error}</li>
                      ))}
                      {exifUpdateResult.errors.length > 10 && (
                        <li>... and {exifUpdateResult.errors.length - 10} more errors</li>
                      )}
                    </ul>
                  </details>
                )}
              </div>
            )}
            <div className="flex space-x-4">
              <button
                onClick={() => setSelectedCategory('birding')}
                className={`px-6 py-3 rounded-lg font-semibold transition-all ${
                  selectedCategory === 'birding'
                    ? 'bg-gradient-to-r from-pastel-blue to-pastel-purple text-dark-bg shadow-lg shadow-pastel-blue/30'
                    : 'bg-dark-card text-pastel-blue hover:bg-dark-card/80 border border-pastel-blue/30'
                }`}
              >
                🐦 Birding
              </button>
              <button
                onClick={() => setSelectedCategory('fishing')}
                className={`px-6 py-3 rounded-lg font-semibold transition-all ${
                  selectedCategory === 'fishing'
                    ? 'bg-gradient-to-r from-pastel-green to-pastel-blue text-dark-bg shadow-lg shadow-pastel-green/30'
                    : 'bg-dark-card text-pastel-green hover:bg-dark-card/80 border border-pastel-green/30'
                }`}
              >
                🎣 Fishing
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
          </div>
          
          {loadingPhotos ? (
            <div className="text-center py-12">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-pastel-purple"></div>
              <p className="mt-4 text-pastel-blue">Loading photos...</p>
            </div>
          ) : photos.length === 0 ? (
            <div className="text-center py-12 bg-dark-card/50 rounded-lg border border-pastel-purple/20">
              <p className="text-pastel-blue text-lg">No photos uploaded yet{selectedCategory ? ` in the ${selectedCategory} category` : ''}.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {photos.map((photo) => (
                <div
                  key={photo.id}
                  className="bg-dark-card/60 backdrop-blur-sm rounded-lg border border-pastel-purple/20 overflow-hidden hover:border-pastel-blue/50 hover:shadow-lg hover:shadow-pastel-purple/20 transition-all"
                >
                  <div 
                    className="relative h-48 bg-dark-surface overflow-hidden cursor-pointer"
                    onClick={() => {
                      setSelectedPhoto(photo)
                      // Find all photos for this species
                      const speciesPhotos = photos.filter(p => 
                        p.species.toLowerCase() === photo.species.toLowerCase() &&
                        p.scientificName.toLowerCase() === photo.scientificName.toLowerCase()
                      )
                      setAllPhotosForSpecies(speciesPhotos)
                    }}
                  >
                    <PhotoImage
                      photo={photo}
                      alt={photo.species}
                      sizes="(min-width: 1280px) 300px, (min-width: 640px) 45vw, 92vw"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-3">
                    <h3 className="font-semibold text-pastel-blue mb-1 truncate">
                      {photo.species}
                    </h3>
                    <p className="text-xs text-pastel-purple/70 mb-3 truncate">
                      {photo.scientificName}
                    </p>
                    {(photo.airline || photo.location) && (
                      <p className="text-xs text-pastel-blue/50 mb-1 truncate">
                        {[photo.airline, photo.location].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    <p className="text-xs text-pastel-blue/70 mb-2">
                      📅 {(() => {
                        const date = photo.dateCaptured.split('-')
                        return new Date(parseInt(date[0]), parseInt(date[1]) - 1, parseInt(date[2])).toLocaleDateString()
                      })()}
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-pastel-blue/70 capitalize">
                        {photo.category}
                      </span>
                      <div className="flex gap-2">
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            handleEdit(photo)
                          }}
                          className="px-3 py-1 text-xs bg-dark-surface hover:bg-dark-surface/80 text-pastel-blue border border-pastel-purple/30 rounded transition-colors"
                        >
                          Edit
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            handleDelete(photo.id)
                          }}
                          disabled={deletingId === photo.id}
                          className="px-3 py-1 text-xs bg-red-900/30 hover:bg-red-900/50 text-pastel-pink border border-red-500/30 rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {deletingId === photo.id ? 'Deleting...' : 'Delete'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
    </>
  )
}

