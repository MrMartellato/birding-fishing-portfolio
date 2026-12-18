'use client'

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { CATEGORY_META } from '@/lib/categories'
import { formatLongDate, formatShortDate } from '@/lib/format'
import type { Photo } from '@/lib/types'
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CameraIcon,
  CloseIcon,
  MapPinIcon,
  MaximizeIcon,
  MinimizeIcon,
} from './icons'
import PhotoImage from './PhotoImage'

interface PhotoModalProps {
  photo: Photo | null
  allPhotos?: Photo[]
  onClose: () => void
}

type ZoomState = { photoId: string; width: number; height: number }

const ZOOM_PADDING = 32

function buildSrcSet(photo: Photo, format: 'avif' | 'webp'): string {
  return photo.sources.map((source) => `${source[format]} ${source.width}w`).join(', ')
}

export default function PhotoModal({ photo, allPhotos = [], onClose }: PhotoModalProps) {
  // Which photo the visitor has paged to since opening this entry. The
  // starting index is derived from the `photo` prop, so no effect is needed.
  const [paged, setPaged] = useState<{ photoId: string; index: number } | null>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [zoom, setZoom] = useState<ZoomState | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const zoomImgRef = useRef<HTMLImageElement>(null)
  const zoomPointRef = useRef<{ rx: number; ry: number; px: number; py: number } | null>(null)
  const pressRef = useRef<{
    x: number
    y: number
    scrollLeft: number
    scrollTop: number
    moved: boolean
    zoomed: boolean
  } | null>(null)

  const photosToShow = allPhotos.length > 0 ? allPhotos : photo ? [photo] : []
  const total = photosToShow.length

  const startIndex =
    photo && total > 0 ? Math.max(0, photosToShow.findIndex((p) => p.id === photo.id)) : 0
  const currentPhotoIndex =
    paged && photo && paged.photoId === photo.id && total > 0
      ? paged.index % total
      : startIndex
  const currentPhoto = photosToShow[currentPhotoIndex] || photo

  const currentId = currentPhoto?.id ?? ''
  const isZoomed = Boolean(zoom && zoom.photoId === currentId)
  const zoomedWidth = zoom && zoom.photoId === currentId ? zoom.width : 0
  const zoomedHeight = zoom && zoom.photoId === currentId ? zoom.height : 0
  const showFullscreen = fullscreen && Boolean(photo)

  const goToIndex = (index: number) => {
    if (!photo || total === 0) return
    setZoom(null)
    setPaged({ photoId: photo.id, index: ((index % total) + total) % total })
  }

  const closeModal = () => {
    setFullscreen(false)
    setZoom(null)
    onClose()
  }

  // Lock page scroll while open and move focus into the dialog
  useEffect(() => {
    if (!photo) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const raf = requestAnimationFrame(() => closeRef.current?.focus())
    return () => {
      cancelAnimationFrame(raf)
      document.body.style.overflow = previousOverflow
    }
  }, [photo])

  // Move focus to the fullscreen dialog's close button when entering fullscreen
  useEffect(() => {
    if (!fullscreen) return
    const raf = requestAnimationFrame(() => closeRef.current?.focus())
    return () => cancelAnimationFrame(raf)
  }, [fullscreen])

  // When zooming in, centre the view on the clicked point (pixel-peep UX)
  useEffect(() => {
    if (!isZoomed) return
    const container = stageRef.current
    const point = zoomPointRef.current
    if (!container || !point) return
    const frame = requestAnimationFrame(() => {
      container.scrollLeft = Math.max(0, ZOOM_PADDING + point.rx * zoomedWidth - point.px)
      container.scrollTop = Math.max(0, ZOOM_PADDING + point.ry * zoomedHeight - point.py)
    })
    return () => cancelAnimationFrame(frame)
  }, [isZoomed, zoomedWidth, zoomedHeight])

  useEffect(() => {
    if (!photo) return
    const photoId = photo.id
    const baseIndex = startIndex
    const count = total

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (fullscreen) {
          setFullscreen(false)
          setZoom(null)
        } else {
          onClose()
        }
        return
      }
      if (count > 1) {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          const direction = e.key === 'ArrowLeft' ? -1 : 1
          setPaged((prev) => {
            const base = prev && prev.photoId === photoId ? prev.index : baseIndex
            return { photoId, index: (base + direction + count) % count }
          })
          setZoom(null)
        }
      }
      if (e.key === 'Tab') {
        const panel = panelRef.current
        if (!panel) return
        const focusables = Array.from(
          panel.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
          )
        )
        if (focusables.length === 0) return
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [photo, onClose, total, startIndex, fullscreen])

  if (!photo || !currentPhoto) return null

  const meta = CATEGORY_META[currentPhoto.category]
  const hasMultiple = total > 1
  const camera = currentPhoto.camera || {}
  const cameraEntries = Object.entries(camera).filter(([, value]) => value !== undefined && value !== '')
  const hasCamera = cameraEntries.length > 0

  const sortedDates = photosToShow.map((p) => p.dateCaptured.slice(0, 10)).sort()
  const firstDate = sortedDates[0] || currentPhoto.dateCaptured
  const latestDate = sortedDates[sortedDates.length - 1] || currentPhoto.dateCaptured

  const step = (direction: number) => {
    goToIndex(currentPhotoIndex + direction)
  }

  const themeStyle = {
    ['--accent' as string]: meta.accent,
    ['--accent-2' as string]: meta.accent2,
    ['--accent-rgb' as string]: meta.accentRgb,
  } as CSSProperties

  const zoomAtPoint = (clientX: number, clientY: number) => {
    const img = zoomImgRef.current
    const container = stageRef.current
    if (!img || !container || !img.naturalWidth || !img.naturalHeight) return
    const rect = img.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    const largest = currentPhoto.sources[currentPhoto.sources.length - 1]
    if (!largest) return

    const rx = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    const ry = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height))

    // Zoom to the largest available derivative at 1:1 pixels (fewer than 1400px:
    // zoom deeper so pixel-peeping tiny legacy images is still useful).
    const baseW = largest.width
    const baseH = Math.max(1, Math.round(largest.width * (currentPhoto.height / currentPhoto.width)))
    const factor = baseW >= 1400 ? 1 : Math.max(2, Math.min(4, 1200 / baseW))

    const containerRect = container.getBoundingClientRect()
    zoomPointRef.current = {
      rx,
      ry,
      px: clientX - containerRect.left,
      py: clientY - containerRect.top,
    }
    setZoom({
      photoId: currentId,
      width: Math.round(baseW * factor),
      height: Math.round(baseH * factor),
    })
  }

  const handleZoomPointerDown = (e: ReactPointerEvent<HTMLImageElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const container = stageRef.current
    pressRef.current = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: container?.scrollLeft ?? 0,
      scrollTop: container?.scrollTop ?? 0,
      moved: false,
      zoomed: isZoomed,
    }
    if (isZoomed) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // ignore browsers that don't support pointer capture
      }
    }
  }

  const handleZoomPointerMove = (e: ReactPointerEvent<HTMLImageElement>) => {
    const press = pressRef.current
    if (!press) return
    const dx = e.clientX - press.x
    const dy = e.clientY - press.y
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) press.moved = true
    if (press.zoomed && press.moved && stageRef.current) {
      stageRef.current.scrollLeft = press.scrollLeft - dx
      stageRef.current.scrollTop = press.scrollTop - dy
    }
  }

  const handleZoomPointerUp = (e: ReactPointerEvent<HTMLImageElement>) => {
    const press = pressRef.current
    pressRef.current = null
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId)
      } catch {
        // ignore
      }
    }
    if (!press || press.moved) return
    if (press.zoomed) {
      setZoom(null)
    } else {
      zoomAtPoint(e.clientX, e.clientY)
    }
  }

  const handleZoomPointerCancel = () => {
    pressRef.current = null
  }

  // -------------------------------------------------------------------------
  // Fullscreen pixel-peep view
  // -------------------------------------------------------------------------
  if (showFullscreen) {
    return (
      <div
        ref={panelRef}
        className="animate-fade-in fixed inset-0 z-[80] flex flex-col bg-[#03040a]/95 backdrop-blur-xl"
        role="dialog"
        aria-modal="true"
        aria-label={`${currentPhoto.species} — fullscreen photo`}
        style={themeStyle}
        onClick={() => {
          if (!isZoomed) {
            setFullscreen(false)
            setZoom(null)
          }
        }}
      >
        <div
          className="relative z-20 flex items-center justify-between gap-3 border-b border-white/[0.07] bg-[#060810]/85 px-4 py-3 backdrop-blur-md sm:px-6"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="min-w-0">
            <p className="truncate font-mono text-[9px] uppercase tracking-[0.22em] text-[color:var(--accent)]">
              {meta.label}
              {hasMultiple
                ? ` · ${String(currentPhotoIndex + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`
                : ''}
            </p>
            <p className="truncate font-display text-lg leading-tight text-cream sm:text-xl">
              {currentPhoto.species}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="mr-2 hidden font-mono text-[9px] uppercase tracking-[0.16em] text-white/40 lg:inline">
              {isZoomed ? 'Drag to pan · click image to fit' : 'Click image to zoom · ← → browse'}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setZoom(null)
                setFullscreen(false)
              }}
              aria-label="Exit fullscreen"
              className="flex h-10 items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-4 text-xs font-medium text-white/80 transition-colors hover:border-white/35 hover:bg-white/10 hover:text-white"
            >
              <MinimizeIcon className="h-4 w-4" />
              Exit fullscreen
            </button>
            <button
              ref={closeRef}
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                closeModal()
              }}
              aria-label="Close"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/[0.05] text-white/80 transition-colors hover:border-white/35 hover:bg-white/10 hover:text-white"
            >
              <CloseIcon className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="relative min-h-0 flex-1">
          <div
            ref={stageRef}
            className={`absolute inset-0 ${isZoomed ? 'overflow-auto' : 'overflow-hidden'}`}
          >
            <div
              className="flex"
              style={{
                minWidth: '100%',
                minHeight: '100%',
                width: isZoomed ? zoomedWidth + ZOOM_PADDING * 2 : undefined,
                height: isZoomed ? zoomedHeight + ZOOM_PADDING * 2 : undefined,
                alignItems: 'center',
                justifyContent: 'center',
                padding: ZOOM_PADDING,
              }}
            >
              <picture onClick={(e) => e.stopPropagation()}>
                <source
                  type="image/avif"
                  srcSet={buildSrcSet(currentPhoto, 'avif')}
                  sizes={isZoomed ? `${zoomedWidth}px` : '100vw'}
                />
                <source
                  type="image/webp"
                  srcSet={buildSrcSet(currentPhoto, 'webp')}
                  sizes={isZoomed ? `${zoomedWidth}px` : '100vw'}
                />
                <img
                  key={currentPhoto.id}
                  ref={zoomImgRef}
                  src={currentPhoto.src}
                  alt={`${currentPhoto.species}${hasMultiple ? ` — photo ${currentPhotoIndex + 1} of ${total}` : ''}`}
                  draggable={false}
                  onPointerDown={handleZoomPointerDown}
                  onPointerMove={handleZoomPointerMove}
                  onPointerUp={handleZoomPointerUp}
                  onPointerCancel={handleZoomPointerCancel}
                  className={`animate-plate-in select-none shadow-[0_30px_90px_-20px_rgba(0,0,0,0.95)] ${
                    isZoomed
                      ? 'max-w-none cursor-grab active:cursor-grabbing'
                      : 'cursor-zoom-in rounded-lg object-contain'
                  }`}
                  style={
                    isZoomed
                      ? {
                          width: zoomedWidth,
                          height: zoomedHeight,
                          maxWidth: 'none',
                          maxHeight: 'none',
                          flexShrink: 0,
                          touchAction: 'none',
                        }
                      : {
                          maxWidth: 'calc(100vw - 64px)',
                          maxHeight: 'calc(100vh - 140px)',
                        }
                  }
                />
              </picture>
            </div>
          </div>

          {hasMultiple && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  step(-1)
                }}
                aria-label="Previous photo"
                className="absolute left-3 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white/85 backdrop-blur-md transition-all hover:scale-105 hover:border-white/35 hover:bg-black/70 sm:left-5 sm:h-12 sm:w-12"
              >
                <ArrowLeftIcon className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  step(1)
                }}
                aria-label="Next photo"
                className="absolute right-3 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white/85 backdrop-blur-md transition-all hover:scale-105 hover:border-white/35 hover:bg-black/70 sm:right-5 sm:h-12 sm:w-12"
              >
                <ArrowRightIcon className="h-5 w-5" />
              </button>
            </>
          )}
        </div>
      </div>
    )
  }

  // -------------------------------------------------------------------------
  // Standard photo details view
  // -------------------------------------------------------------------------
  return (
    <div
      className="animate-fade-in fixed inset-0 z-[70] flex items-center justify-center bg-[#04060d]/85 p-3 backdrop-blur-xl sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`${currentPhoto.species} — photo details`}
      style={themeStyle}
      onClick={closeModal}
    >
      <div
        ref={panelRef}
        className="animate-modal-in relative flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-[26px] border border-white/10 bg-[#0a0d1b]/95 shadow-[0_50px_120px_-30px_rgba(0,0,0,0.95)] md:grid md:max-h-[90vh] md:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_390px]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          ref={closeRef}
          type="button"
          onClick={closeModal}
          aria-label="Close"
          className="absolute right-4 top-4 z-30 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white/80 backdrop-blur-md transition-colors hover:border-white/35 hover:bg-black/70 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
        >
          <CloseIcon className="h-5 w-5" />
        </button>

        {/* Image stage */}
        <div className="relative flex min-h-0 shrink-0 items-center justify-center overflow-hidden bg-[#05070f] p-4 sm:p-8 md:min-h-[540px]">
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(80% 70% at 50% 45%, rgb(var(--accent-rgb) / 0.16), transparent 70%)',
            }}
          />
          <div className="grain pointer-events-none absolute inset-0" />

          <div className="relative z-10 flex max-h-[44vh] w-full items-center justify-center md:max-h-[78vh]">
            <button
              type="button"
              onClick={() => setFullscreen(true)}
              aria-label={`Open ${currentPhoto.species} in fullscreen`}
              title="Open fullscreen"
              className="group flex max-h-full max-w-full cursor-zoom-in items-center justify-center rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
            >
              <PhotoImage
                key={currentPhoto.id}
                photo={currentPhoto}
                alt={`${currentPhoto.species}${hasMultiple ? ` — photo ${currentPhotoIndex + 1} of ${total}` : ''}`}
                sizes="(min-width: 768px) 60vw, 92vw"
                loading="eager"
                className="animate-plate-in max-h-[42vh] max-w-full rounded-xl border border-white/10 object-contain shadow-[0_30px_70px_-20px_rgba(0,0,0,0.9)] transition-transform duration-300 md:max-h-[76vh]"
              />
            </button>
          </div>

          {hasMultiple && (
            <>
              <button
                type="button"
                onClick={() => step(-1)}
                aria-label="Previous photo"
                className="absolute left-3 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white/85 backdrop-blur-md transition-all hover:scale-105 hover:border-white/35 hover:bg-black/70 sm:left-5 sm:h-12 sm:w-12"
              >
                <ArrowLeftIcon className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => step(1)}
                aria-label="Next photo"
                className="absolute right-3 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white/85 backdrop-blur-md transition-all hover:scale-105 hover:border-white/35 hover:bg-black/70 sm:right-5 sm:h-12 sm:w-12"
              >
                <ArrowRightIcon className="h-5 w-5" />
              </button>
              <div className="absolute left-4 top-4 z-20 rounded-full border border-white/15 bg-black/50 px-3 py-1.5 font-mono text-[10px] tracking-[0.2em] text-white/80 backdrop-blur-md sm:left-5 sm:top-5">
                {String(currentPhotoIndex + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
              </div>
            </>
          )}

          <button
            type="button"
            onClick={() => setFullscreen(true)}
            className="absolute bottom-4 right-4 z-20 inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/55 px-3.5 py-2 font-mono text-[10px] uppercase tracking-[0.18em] text-white/80 backdrop-blur-md transition-colors hover:border-white/35 hover:bg-black/75 hover:text-white"
          >
            <MaximizeIcon className="h-3.5 w-3.5" />
            Fullscreen
          </button>
        </div>

        {/* Photo details */}
        <aside className="flex min-h-0 flex-col overflow-y-auto border-t border-white/10 bg-[#0a0d1b] p-5 sm:p-7 md:border-l md:border-t-0">
          <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.24em] text-[color:var(--accent)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[color:var(--accent)] shadow-[0_0_10px_var(--accent)]" />
            {meta.label}
          </p>

          <h2 className="mt-3 pr-12 font-display text-3xl leading-[1.05] tracking-[-0.01em] text-cream sm:text-4xl">
            {currentPhoto.species}
          </h2>
          <div className={meta.identifierItalic ? 'mt-2' : 'mt-3'}>
            {meta.identifierItalic ? (
              <p className="font-display text-base italic text-white/55">{currentPhoto.scientificName}</p>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5">
                <p className="inline-flex w-fit items-center rounded-lg border border-[rgb(var(--accent-rgb)/0.35)] bg-[rgb(var(--accent-rgb)/0.1)] px-2.5 py-1 font-mono text-sm tracking-[0.18em] text-[color:var(--accent)]">
                  {currentPhoto.scientificName}
                </p>
                {currentPhoto.airline && (
                  <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-white/65">
                    {currentPhoto.airline}
                  </p>
                )}
              </div>
            )}
            {meta.identifierItalic && currentPhoto.airline && (
              <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.16em] text-white/65">
                {currentPhoto.airline}
              </p>
            )}
          </div>

          {currentPhoto.location && (
            <p className="mt-3 flex items-center gap-2 text-sm text-white/60">
              <MapPinIcon className="h-4 w-4 shrink-0 text-[color:var(--accent)]" />
              <span>{currentPhoto.location}</span>
            </p>
          )}

          {/* Key dates */}
          <dl className="mt-6 grid grid-cols-3 gap-3 rounded-2xl border border-white/10 bg-white/[0.025] p-4">
            <div>
              <dt className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/35">First seen</dt>
              <dd className="mt-1.5 text-sm leading-snug text-cream/90">{formatShortDate(firstDate)}</dd>
            </div>
            <div>
              <dt className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/35">Latest</dt>
              <dd className="mt-1.5 text-sm leading-snug text-cream/90">{formatShortDate(latestDate)}</dd>
            </div>
            <div>
              <dt className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/35">Photos</dt>
              <dd className="mt-1.5 font-display text-xl leading-none text-cream/90">{total}</dd>
            </div>
          </dl>

          <p className="mt-4 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-white/35">
            <span>Taken</span>
            <span className="text-white/70">{formatLongDate(currentPhoto.dateCaptured)}</span>
          </p>

          {/* Frames of this species */}
          {hasMultiple && (
            <div className="mt-7">
              <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-white/35">More photos</p>
              <div className="no-scrollbar mt-3 flex gap-2.5 overflow-x-auto pb-1">
                {photosToShow.map((p, index) => {
                  const active = index === currentPhotoIndex
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => goToIndex(index)}
                      aria-label={`View photo ${index + 1} of ${total}`}
                      aria-current={active}
                      className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border transition-all duration-300 ${
                        active
                          ? 'scale-105 border-[rgb(var(--accent-rgb)/0.8)] opacity-100 shadow-[0_0_0_3px_rgb(var(--accent-rgb)/0.18)]'
                          : 'border-white/10 opacity-55 hover:opacity-90'
                      }`}
                    >
                      <PhotoImage
                        photo={p}
                        alt=""
                        sizes="64px"
                        className="h-full w-full object-cover"
                      />
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* EXIF */}
          {hasCamera && (
            <div className="mt-7">
              <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.22em] text-white/35">
                <CameraIcon className="h-3.5 w-3.5" />
                Camera
              </p>
              <div className="mt-3 space-y-4">
                <div className="space-y-1.5">
                  {camera.make && camera.model && (
                    <p className="text-sm text-cream/90">
                      {camera.make} {camera.model}
                    </p>
                  )}
                  {!camera.make && camera.model && <p className="text-sm text-cream/90">{camera.model}</p>}
                  {camera.lens && <p className="text-sm text-white/55">{camera.lens}</p>}
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-white/[0.07] pt-4">
                  {camera.focalLength && (
                    <div>
                      <dt className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/35">Focal length</dt>
                      <dd className="mt-1 font-mono text-sm text-cream/90">{camera.focalLength}</dd>
                    </div>
                  )}
                  {camera.aperture && (
                    <div>
                      <dt className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/35">Aperture</dt>
                      <dd className="mt-1 font-mono text-sm text-cream/90">{camera.aperture}</dd>
                    </div>
                  )}
                  {camera.shutterSpeed && (
                    <div>
                      <dt className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/35">Shutter</dt>
                      <dd className="mt-1 font-mono text-sm text-cream/90">{camera.shutterSpeed}</dd>
                    </div>
                  )}
                  {camera.iso !== undefined && (
                    <div>
                      <dt className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/35">ISO</dt>
                      <dd className="mt-1 font-mono text-sm text-cream/90">{camera.iso}</dd>
                    </div>
                  )}
                </dl>
              </div>
            </div>
          )}

          <p className="mt-auto pt-7 font-mono text-[9px] uppercase tracking-[0.18em] text-white/25">
            {hasMultiple
              ? 'Click photo for fullscreen · ← → browse · Esc close'
              : 'Click photo for fullscreen · Esc close'}
          </p>
        </aside>
      </div>
    </div>
  )
}
