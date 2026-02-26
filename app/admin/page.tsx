'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import PhotoModal from '@/app/components/PhotoModal'
import type { Photo, GroupedPhoto } from '@/lib/data'

export default function AdminPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const router = useRouter()

  useEffect(() => {
    checkAuth()
  }, [])

  const checkAuth = async () => {
    const token = localStorage.getItem('adminToken')
    if (token) {
      try {
        const response = await fetch('/api/auth/verify', {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (response.ok) {
          setIsAuthenticated(true)
        } else {
          localStorage.removeItem('adminToken')
        }
      } catch (error) {
        localStorage.removeItem('adminToken')
      }
    }
  }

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

      const data = await response.json()

      if (response.ok) {
        localStorage.setItem('adminToken', data.token)
        setIsAuthenticated(true)
      } else {
        setError(data.error || 'Invalid password')
      }
    } catch (error) {
      setError('An error occurred. Please try again.')
    } finally {
      setLoading(false)
    }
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
            <a href="/" className="text-sm text-pastel-blue hover:text-pastel-purple transition-colors">
              ← Back to Portfolio
            </a>
          </div>
        </div>
      </div>
    )
  }

  return <AdminDashboard />
}

function EditModal({ 
  photo, 
  onClose, 
  onSave 
}: { 
  photo: Photo
  onClose: () => void
  onSave: (updates: { species: string; scientificName: string; dateCaptured: string }) => void
}) {
  const [formData, setFormData] = useState({
    species: photo.species,
    scientificName: photo.scientificName,
    dateCaptured: photo.dateCaptured,
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave(formData)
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
            <input
              type="text"
              id="edit-species"
              value={formData.species}
              onChange={(e) => setFormData({ ...formData, species: e.target.value })}
              className="w-full px-4 py-2 bg-dark-surface border border-pastel-purple/30 rounded-lg text-pastel-blue placeholder-pastel-blue/50 focus:ring-2 focus:ring-pastel-purple focus:border-pastel-purple transition-colors"
              required
            />
          </div>

          <div>
            <label htmlFor="edit-scientific" className="block text-sm font-medium text-pastel-blue mb-2">
              {photo.category === 'planespotting' ? 'Registration' : 'Scientific Name'}
            </label>
            <input
              type="text"
              id="edit-scientific"
              value={formData.scientificName}
              onChange={(e) => setFormData({ ...formData, scientificName: e.target.value })}
              className="w-full px-4 py-2 bg-dark-surface border border-pastel-purple/30 rounded-lg text-pastel-blue placeholder-pastel-blue/50 focus:ring-2 focus:ring-pastel-purple focus:border-pastel-purple transition-colors"
              required
            />
          </div>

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

function AdminDashboard() {
  const [formData, setFormData] = useState({
    category: 'birding' as 'birding' | 'fishing' | 'planespotting',
    species: '',
    scientificName: '',
    dateCaptured: '',
    photo: null as File | null,
  })
  const [uploading, setUploading] = useState(false)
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

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFormData((prev) => ({ ...prev, photo: e.target.files![0] }))
    }
  }

  useEffect(() => {
    fetchPhotos()
  }, [selectedCategory])

  const fetchPhotos = async () => {
    try {
      setLoadingPhotos(true)
      const response = await fetch('/api/photos')
      const data = await response.json()
      let allPhotos: Photo[] = data.photos || []
      
      // Filter by category if selected
      if (selectedCategory) {
        allPhotos = allPhotos.filter(p => p.category === selectedCategory)
      }
      
      // Sort by uploadedAt descending (latest first)
      allPhotos.sort((a, b) => 
        new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
      )
      
      setPhotos(allPhotos)
    } catch (error) {
      console.error('Error fetching photos:', error)
    } finally {
      setLoadingPhotos(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this photo?')) {
      return
    }

    setDeletingId(id)
    const token = localStorage.getItem('adminToken')
    
    if (!token) {
      setError('Not authenticated')
      setDeletingId(null)
      return
    }

    try {
      const response = await fetch(`/api/photos/${id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (response.ok) {
        setSuccess('Photo deleted successfully!')
        setTimeout(() => setSuccess(''), 3000)
        fetchPhotos()
      } else {
        const data = await response.json()
        setError(data.error || 'Failed to delete photo')
      }
    } catch (error) {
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

    const token = localStorage.getItem('adminToken')
    if (!token) {
      setError('Not authenticated')
      setUpdatingEXIF(false)
      return
    }

    try {
      const response = await fetch('/api/photos/update-exif', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      const data = await response.json()

      if (response.ok) {
        setExifUpdateResult(data.results)
        setSuccess(`EXIF update completed! Updated: ${data.results.updated}, Skipped: ${data.results.skipped}`)
        setTimeout(() => setSuccess(''), 10000)
        fetchPhotos() // Refresh the photos list
      } else {
        setError(data.error || 'Failed to update EXIF data')
      }
    } catch (error) {
      setError('An error occurred while updating EXIF data')
    } finally {
      setUpdatingEXIF(false)
    }
  }

  const handleSaveEdit = async (updates: { species: string; scientificName: string; dateCaptured: string }) => {
    if (!editingPhoto) return

    const token = localStorage.getItem('adminToken')
    if (!token) {
      setError('Not authenticated')
      return
    }

    try {
      const response = await fetch(`/api/photos/${editingPhoto.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(updates),
      })

      if (response.ok) {
        setSuccess('Photo updated successfully!')
        setTimeout(() => setSuccess(''), 3000)
        setEditingPhoto(null)
        fetchPhotos()
      } else {
        const data = await response.json()
        setError(data.error || 'Failed to update photo')
      }
    } catch (error) {
      setError('An error occurred. Please try again.')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setUploading(true)
    setSuccess('')
    setError('')

    if (!formData.photo) {
      setError('Please select a photo')
      setUploading(false)
      return
    }

    const token = localStorage.getItem('adminToken')
    if (!token) {
      setError('Not authenticated')
      setUploading(false)
      return
    }

    const uploadFormData = new FormData()
    uploadFormData.append('category', formData.category)
    uploadFormData.append('species', formData.species)
    uploadFormData.append('scientificName', formData.scientificName)
    uploadFormData.append('dateCaptured', formData.dateCaptured)
    uploadFormData.append('photo', formData.photo)

    try {
      const response = await fetch('/api/photos/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: uploadFormData,
      })

      const data = await response.json()

      if (response.ok) {
        setSuccess('Photo uploaded successfully!')
        setFormData({
          category: formData.category,
          species: '',
          scientificName: '',
          dateCaptured: '',
          photo: null,
        })
        // Reset file input
        const fileInput = document.getElementById('photo') as HTMLInputElement
        if (fileInput) fileInput.value = ''
        // Refresh photos list
        fetchPhotos()
      } else {
        setError(data.error || 'Failed to upload photo')
      }
    } catch (error) {
      setError('An error occurred. Please try again.')
    } finally {
      setUploading(false)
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
            <a
              href="/"
              className="text-sm text-pastel-blue hover:text-pastel-purple font-medium transition-colors"
            >
              ← Back to Portfolio
            </a>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-dark-card/60 backdrop-blur-sm rounded-lg border border-pastel-purple/20 shadow-lg p-8 mb-8">
          <h2 className="text-xl font-semibold text-pastel-blue mb-6">Upload New Photo</h2>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label htmlFor="category" className="block text-sm font-medium text-pastel-blue mb-2">
                Category
              </label>
              <select
                id="category"
                name="category"
                value={formData.category}
                onChange={handleInputChange}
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
              <input
                type="text"
                id="species"
                name="species"
                value={formData.species}
                onChange={handleInputChange}
                className="w-full px-4 py-2 bg-dark-surface border border-pastel-purple/30 rounded-lg text-pastel-blue placeholder-pastel-blue/50 focus:ring-2 focus:ring-pastel-purple focus:border-pastel-purple transition-colors"
                placeholder={formData.category === 'planespotting' ? 'e.g., Boeing 737' : 'e.g., Northern Cardinal'}
                required
              />
            </div>

            <div>
              <label htmlFor="scientificName" className="block text-sm font-medium text-pastel-blue mb-2">
                {formData.category === 'airplanes' ? 'Registration' : 'Scientific Name'}
              </label>
              <input
                type="text"
                id="scientificName"
                name="scientificName"
                value={formData.scientificName}
                onChange={handleInputChange}
                className="w-full px-4 py-2 bg-dark-surface border border-pastel-purple/30 rounded-lg text-pastel-blue placeholder-pastel-blue/50 focus:ring-2 focus:ring-pastel-purple focus:border-pastel-purple transition-colors"
                placeholder={formData.category === 'planespotting' ? 'e.g., N123AB' : 'e.g., Cardinalis cardinalis'}
                required
              />
            </div>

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
              <label htmlFor="photo" className="block text-sm font-medium text-pastel-blue mb-2">
                Photo
              </label>
              <input
                type="file"
                id="photo"
                name="photo"
                accept="image/*"
                onChange={handleFileChange}
                className="w-full px-4 py-2 bg-dark-surface border border-pastel-purple/30 rounded-lg text-pastel-blue file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-pastel-purple file:text-dark-bg hover:file:bg-pastel-blue transition-colors focus:ring-2 focus:ring-pastel-purple focus:border-pastel-purple"
                required
              />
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
              {uploading ? 'Uploading...' : 'Upload Photo'}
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
                    <img
                      src={`/uploads/${photo.filename}`}
                      alt={photo.species}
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
                    {photo.category === 'planespotting' && (
                      <p className="text-xs text-pastel-blue/50 mb-1">
                        Type: {photo.species} | Reg: {photo.scientificName}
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

