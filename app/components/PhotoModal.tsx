'use client'

import { useEffect, useState } from 'react'
import type { Photo } from '@/lib/data'

interface PhotoModalProps {
  photo: Photo | null
  allPhotos?: Photo[]
  onClose: () => void
}

export default function PhotoModal({ photo, allPhotos = [], onClose }: PhotoModalProps) {
  const [currentPhotoIndex, setCurrentPhotoIndex] = useState(0)
  
  // Determine which photos to show
  const photosToShow = allPhotos.length > 0 ? allPhotos : (photo ? [photo] : [])
  const currentPhoto = photosToShow[currentPhotoIndex] || photo
  
  useEffect(() => {
    if (photo) {
      document.body.style.overflow = 'hidden'
      // Find the index of the current photo in allPhotos
      if (allPhotos.length > 0) {
        const index = allPhotos.findIndex(p => p.id === photo.id)
        setCurrentPhotoIndex(index >= 0 ? index : 0)
      } else {
        setCurrentPhotoIndex(0)
      }
    } else {
      document.body.style.overflow = 'unset'
    }
    
    return () => {
      document.body.style.overflow = 'unset'
    }
  }, [photo, allPhotos])

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    
    const handleArrowKeys = (e: KeyboardEvent) => {
      if (photosToShow.length <= 1) return
      
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setCurrentPhotoIndex((prev) => (prev > 0 ? prev - 1 : photosToShow.length - 1))
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        setCurrentPhotoIndex((prev) => (prev < photosToShow.length - 1 ? prev + 1 : 0))
      }
    }
    
    if (photo) {
      window.addEventListener('keydown', handleEscape)
      window.addEventListener('keydown', handleArrowKeys)
      return () => {
        window.removeEventListener('keydown', handleEscape)
        window.removeEventListener('keydown', handleArrowKeys)
      }
    }
  }, [photo, onClose, photosToShow.length])

  if (!photo || !currentPhoto) return null
  
  const hasMultiplePhotos = photosToShow.length > 1

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative max-w-7xl max-h-[90vh] w-full mx-4 flex flex-col lg:flex-row bg-dark-card border border-pastel-purple/30 rounded-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-10 w-10 h-10 flex items-center justify-center bg-dark-surface/90 hover:bg-dark-surface border border-pastel-purple/30 rounded-full text-pastel-blue hover:text-pastel-purple transition-colors"
          aria-label="Close"
        >
          <svg
            className="w-6 h-6"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </button>

        {/* Image */}
        <div className="flex-1 flex items-center justify-center p-4 bg-dark-surface/50 relative">
          {hasMultiplePhotos && (
            <>
              {/* Previous button */}
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  setCurrentPhotoIndex((prev) => (prev > 0 ? prev - 1 : photosToShow.length - 1))
                }}
                className="absolute left-4 top-1/2 -translate-y-1/2 z-10 w-12 h-12 flex items-center justify-center bg-dark-surface/90 hover:bg-dark-surface border border-pastel-purple/30 rounded-full text-pastel-blue hover:text-pastel-purple transition-colors"
                aria-label="Previous photo"
              >
                <svg
                  className="w-6 h-6"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15 19l-7-7 7-7"
                  />
                </svg>
              </button>
              
              {/* Next button */}
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  setCurrentPhotoIndex((prev) => (prev < photosToShow.length - 1 ? prev + 1 : 0))
                }}
                className="absolute right-4 top-1/2 -translate-y-1/2 z-10 w-12 h-12 flex items-center justify-center bg-dark-surface/90 hover:bg-dark-surface border border-pastel-purple/30 rounded-full text-pastel-blue hover:text-pastel-purple transition-colors"
                aria-label="Next photo"
              >
                <svg
                  className="w-6 h-6"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 5l7 7-7 7"
                  />
                </svg>
              </button>
              
              {/* Photo counter */}
              <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-dark-surface/90 backdrop-blur-sm px-3 py-1 rounded-lg border border-pastel-purple/30">
                <span className="text-sm text-pastel-blue font-semibold">
                  {currentPhotoIndex + 1} / {photosToShow.length}
                </span>
              </div>
            </>
          )}
          
          <img
            src={`/uploads/${currentPhoto.filename}`}
            alt={currentPhoto.species}
            className="max-w-full max-h-[85vh] object-contain rounded-lg"
          />
        </div>

        {/* Metadata sidebar */}
        <div className="w-full lg:w-80 p-6 overflow-y-auto bg-dark-card border-t lg:border-t-0 lg:border-l border-pastel-purple/20 flex items-center">
          <div className="space-y-6 w-full">
            {/* Species info */}
            <div>
              <h2 className="text-2xl font-bold text-pastel-blue mb-1">
                {currentPhoto.species}
              </h2>
              <p className="text-pastel-purple italic">
                {currentPhoto.scientificName}
              </p>
              {currentPhoto.category === 'planespotting' && (
                <p className="text-xs text-pastel-blue/70 mt-1">
                  Type: {currentPhoto.species} | Registration: {currentPhoto.scientificName}
                </p>
              )}
              {hasMultiplePhotos && (
                <p className="text-xs text-pastel-blue/70 mt-1">
                  {photosToShow.length} photos available
                </p>
              )}
            </div>

            {/* Date */}
            <div>
              <h3 className="text-sm font-semibold text-pastel-blue/70 uppercase tracking-wide mb-2">
                Date Captured
              </h3>
              <p className="text-pastel-blue">
                {(() => {
                  const date = currentPhoto.dateCaptured.split('-')
                  return new Date(parseInt(date[0]), parseInt(date[1]) - 1, parseInt(date[2])).toLocaleDateString('en-US', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })
                })()}
              </p>
            </div>

            {/* Camera metadata */}
            {currentPhoto.camera && Object.keys(currentPhoto.camera).length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-pastel-blue/70 uppercase tracking-wide mb-3">
                  Camera Settings
                </h3>
                <div className="space-y-2">
                  {currentPhoto.camera.make && currentPhoto.camera.model && (
                    <div>
                      <span className="text-pastel-purple/70 text-sm">Camera:</span>
                      <p className="text-pastel-blue">
                        {currentPhoto.camera.make} {currentPhoto.camera.model}
                      </p>
                    </div>
                  )}
                  {currentPhoto.camera.lens && (
                    <div>
                      <span className="text-pastel-purple/70 text-sm">Lens:</span>
                      <p className="text-pastel-blue">{currentPhoto.camera.lens}</p>
                    </div>
                  )}
                  {currentPhoto.camera.focalLength && (
                    <div>
                      <span className="text-pastel-purple/70 text-sm">Focal Length:</span>
                      <p className="text-pastel-blue">{currentPhoto.camera.focalLength}</p>
                    </div>
                  )}
                  {currentPhoto.camera.aperture && (
                    <div>
                      <span className="text-pastel-purple/70 text-sm">Aperture:</span>
                      <p className="text-pastel-blue">{currentPhoto.camera.aperture}</p>
                    </div>
                  )}
                  {currentPhoto.camera.shutterSpeed && (
                    <div>
                      <span className="text-pastel-purple/70 text-sm">Shutter Speed:</span>
                      <p className="text-pastel-blue">{currentPhoto.camera.shutterSpeed}</p>
                    </div>
                  )}
                  {currentPhoto.camera.iso && (
                    <div>
                      <span className="text-pastel-purple/70 text-sm">ISO:</span>
                      <p className="text-pastel-blue">{currentPhoto.camera.iso}</p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

