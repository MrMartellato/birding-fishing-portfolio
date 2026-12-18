'use client'

import { useEffect, useState, type CSSProperties, type SVGProps } from 'react'
import Link from 'next/link'
import { formatShortDate } from '@/lib/format'
import type { Photo } from '@/lib/types'
import { FeatherIcon } from './icons'
import PhotoImage from './PhotoImage'

type DownloadFile = { id: string; filename: string; url: string }

const THEME = {
  ['--accent' as string]: '#86d993',
  ['--accent-2' as string]: '#3fb9a5',
  ['--accent-rgb' as string]: '134 217 147',
} as CSSProperties

function CheckIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="m5 12 5 5 9-10" />
    </svg>
  )
}

function DownloadIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 21h14" />
    </svg>
  )
}

async function fetchBlob(url: string): Promise<Blob> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Download failed (${res.status})`)
  return res.blob()
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 15000)
}

export default function FamilyGallery() {
  const [checkingAuth, setCheckingAuth] = useState(true)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [password, setPassword] = useState('')
  const [loginLoading, setLoginLoading] = useState(false)
  const [error, setError] = useState('')

  const [photos, setPhotos] = useState<Photo[]>([])
  const [loadingPhotos, setLoadingPhotos] = useState(true)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [downloading, setDownloading] = useState(false)
  const [progress, setProgress] = useState('')
  const [downloadError, setDownloadError] = useState('')

  useEffect(() => {
    let cancelled = false
    fetch('/api/family/verify', { cache: 'no-store' })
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

  useEffect(() => {
    if (!isAuthenticated) return
    let cancelled = false
    fetch('/api/photos', { cache: 'no-store' })
      .then((response) => response.json())
      .then((data: { photos?: Photo[] }) => {
        if (cancelled) return
        const list = [...(data.photos || [])].sort(
          (a, b) =>
            new Date(b.dateCaptured).getTime() - new Date(a.dateCaptured).getTime() ||
            new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
        )
        setPhotos(list)
      })
      .catch((loadError) => console.error('Failed to load photos:', loadError))
      .finally(() => {
        if (!cancelled) setLoadingPhotos(false)
      })
    return () => {
      cancelled = true
    }
  }, [isAuthenticated])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginLoading(true)
    setError('')
    try {
      const response = await fetch('/api/family/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      const data = await response.json().catch(() => ({}))
      if (response.ok) {
        setPassword('')
        setLoadingPhotos(true)
        setIsAuthenticated(true)
      } else {
        setError(data.error || 'Incorrect password')
      }
    } catch {
      setError('An error occurred. Please try again.')
    } finally {
      setLoginLoading(false)
    }
  }

  const handleLogout = async () => {
    try {
      await fetch('/api/family/logout', { method: 'POST' })
    } catch {
      // ignore network errors on logout
    }
    setIsAuthenticated(false)
    setPhotos([])
    setSelected(new Set())
    setProgress('')
    setDownloadError('')
  }

  const togglePhoto = (id: string) => {
    if (downloading) return
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const selectAll = () => {
    if (downloading) return
    setSelected(new Set(photos.map((photo) => photo.id)))
  }

  const clearSelection = () => {
    if (downloading) return
    setSelected(new Set())
  }

  const handleDownload = async () => {
    const ids = [...selected]
    if (ids.length === 0 || downloading) return

    setDownloading(true)
    setDownloadError('')
    setProgress(ids.length === 1 ? 'Preparing full-size photo…' : `Preparing ${ids.length} full-size photos…`)

    try {
      const response = await fetch('/api/family/download-urls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      })
      const data = (await response.json().catch(() => ({}))) as {
        files?: DownloadFile[]
        error?: string
      }
      if (!response.ok || !data.files || data.files.length === 0) {
        throw new Error(data.error || 'Could not prepare downloads')
      }
      const files = data.files

      if (files.length === 1) {
        setProgress('Downloading…')
        const blob = await fetchBlob(files[0].url)
        saveBlob(blob, files[0].filename)
      } else {
        const JSZip = (await import('jszip')).default
        const zip = new JSZip()
        for (let i = 0; i < files.length; i++) {
          setProgress(`Downloading ${i + 1} of ${files.length}…`)
          const blob = await fetchBlob(files[i].url)
          zip.file(files[i].filename, blob)
        }
        setProgress('Building zip file…')
        const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' })
        saveBlob(zipBlob, `family-photos-${files.length}.zip`)
      }

      setProgress(ids.length === 1 ? 'Download ready — check your downloads.' : `Zip with ${ids.length} photos ready — check your downloads.`)
      window.setTimeout(() => setProgress(''), 6000)
    } catch (downloadErrorValue) {
      setDownloadError(
        downloadErrorValue instanceof Error
          ? downloadErrorValue.message
          : 'Download failed. Please try again.'
      )
      setProgress('')
    } finally {
      setDownloading(false)
    }
  }

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-950 text-sm text-white/40">
        Checking access…
      </div>
    )
  }

  if (!isAuthenticated) {
    return (
      <div style={THEME} className="relative flex min-h-screen items-center justify-center overflow-hidden bg-ink-950 px-4 py-12">
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(60% 50% at 50% 35%, rgb(134 217 147 / 0.12), transparent 70%)' }}
        />
        <div className="relative w-full max-w-md rounded-[26px] border border-white/10 bg-[#0b0f1f]/85 p-8 shadow-[0_40px_100px_-30px_rgba(0,0,0,0.9)] backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-[color:var(--accent)]">
              <FeatherIcon className="h-5 w-5" />
            </span>
            <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-white/40">
              Eric&rsquo;s Life Lists · Family
            </p>
          </div>
          <h1 className="mt-6 font-display text-4xl leading-none tracking-[-0.02em] text-cream">
            Family photos
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-white/55">
            Enter the family password to view the photos and download full-size files.
          </p>
          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label htmlFor="family-password" className="mb-2 block font-mono text-[9px] uppercase tracking-[0.2em] text-white/40">
                Password
              </label>
              <input
                id="family-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
                autoFocus
                className="h-11 w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm text-cream outline-none transition-colors placeholder:text-white/25 focus:border-white/40 focus:bg-white/[0.06]"
              />
            </div>
            {error && (
              <p className="rounded-xl border border-red-400/25 bg-red-500/10 px-4 py-3 text-sm text-red-200" role="alert">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={loginLoading}
              className="h-11 w-full rounded-xl bg-[color:var(--accent)] font-semibold text-ink-950 transition-transform hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loginLoading ? 'Checking…' : 'View photos'}
            </button>
          </form>
          <div className="mt-6 text-center">
            <Link href="/" className="text-xs text-white/35 transition-colors hover:text-white/70">
              ← Back to portfolio
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div style={THEME} className="relative min-h-screen bg-ink-950 text-cream">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[480px]"
        style={{ background: 'radial-gradient(55% 60% at 50% 0%, rgb(134 217 147 / 0.1), transparent 70%)' }}
      />

      <header className="relative z-20 border-b border-white/[0.07] bg-ink-950/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8">
          <Link href="/" className="group flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-[color:var(--accent)]">
              <FeatherIcon className="h-[18px] w-[18px]" />
            </span>
            <span className="leading-none">
              <span className="block font-display text-[19px] italic tracking-[-0.01em] text-cream">
                Eric&rsquo;s Life Lists
              </span>
              <span className="mt-1 hidden font-mono text-[8px] uppercase tracking-[0.28em] text-white/40 sm:block">
                Family photos
              </span>
            </span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-medium text-white/70 transition-colors hover:border-white/30 hover:text-white"
          >
            Log out
          </button>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-10">
        <div className="flex flex-col gap-2">
          <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-[color:var(--accent)]">
            Family access
          </p>
          <h1 className="font-display text-[clamp(2.2rem,4.5vw,3.6rem)] leading-[1] tracking-[-0.02em] text-cream">
            Family photos
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-white/55">
            Pick the photos you want, then download the full-size versions. Downloads are generated
            from the uploaded originals with camera and location metadata removed.
          </p>
        </div>

        <div className="sticky top-0 z-30 -mx-5 mt-6 border-y border-white/10 bg-ink-950/85 px-5 py-3 backdrop-blur-xl sm:-mx-8 sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/50" aria-live="polite">
                {selected.size > 0 ? `${selected.size} of ${photos.length} selected` : `${photos.length} photos`}
              </span>
              {photos.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={selectAll}
                    disabled={downloading || selected.size === photos.length}
                    className="rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-white/75 transition-colors hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Select all
                  </button>
                  {selected.size > 0 && (
                    <button
                      type="button"
                      onClick={clearSelection}
                      disabled={downloading}
                      className="rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-white/75 transition-colors hover:border-white/30 hover:text-white disabled:opacity-40"
                    >
                      Clear
                    </button>
                  )}
                </>
              )}
            </div>
            <button
              type="button"
              onClick={handleDownload}
              disabled={selected.size === 0 || downloading || loadingPhotos}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-[color:var(--accent)] px-5 text-sm font-semibold text-ink-950 shadow-lg transition-all hover:scale-[1.02] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:scale-100"
            >
              <DownloadIcon className="h-4 w-4" />
              {downloading
                ? progress || 'Preparing…'
                : selected.size > 0
                  ? `Download selected (${selected.size})`
                  : 'Download selected'}
            </button>
          </div>
          {downloadError && (
            <p className="mt-2 text-xs text-red-200" role="alert">
              {downloadError}
            </p>
          )}
          {!downloading && progress && (
            <p className="mt-2 text-xs text-[color:var(--accent)]" role="status">
              {progress}
            </p>
          )}
        </div>

        {loadingPhotos ? (
          <p className="py-20 text-center text-sm text-white/40">Loading photos…</p>
        ) : photos.length === 0 ? (
          <p className="py-20 text-center text-sm text-white/40">No photos yet.</p>
        ) : (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
            {photos.map((photo) => {
              const active = selected.has(photo.id)
              return (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => togglePhoto(photo.id)}
                  aria-pressed={active}
                  aria-label={`${active ? 'Deselect' : 'Select'} ${photo.species}, taken ${formatShortDate(photo.dateCaptured)}`}
                  className={`group relative block overflow-hidden rounded-2xl border text-left transition-all duration-300 ${
                    active
                      ? 'border-[color:var(--accent)] shadow-[0_0_0_2px_rgb(134_217_147/0.3),0_18px_40px_-18px_rgba(0,0,0,0.8)]'
                      : 'border-white/10 hover:border-white/30'
                  }`}
                >
                  <span className="relative block aspect-[4/3] w-full overflow-hidden bg-black/40">
                    <PhotoImage
                      photo={photo}
                      alt=""
                      sizes="(min-width: 1280px) 230px, (min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
                      className={`h-full w-full object-cover transition-all duration-500 ${
                        active ? 'scale-[1.02]' : 'group-hover:scale-[1.03]'
                      }`}
                    />
                    <span className="absolute inset-x-0 bottom-0 block bg-gradient-to-t from-black/85 via-black/40 to-transparent px-3 pb-2.5 pt-8">
                      <span className="block truncate font-display text-sm leading-tight text-cream">
                        {photo.species}
                      </span>
                      <span className="mt-0.5 block font-mono text-[9px] uppercase tracking-[0.14em] text-white/50">
                        {formatShortDate(photo.dateCaptured)}
                      </span>
                    </span>
                    <span
                      className={`absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full border transition-all ${
                        active
                          ? 'border-[color:var(--accent)] bg-[color:var(--accent)] text-ink-950'
                          : 'border-white/40 bg-black/45 text-transparent backdrop-blur-sm group-hover:border-white/70'
                      }`}
                    >
                      <CheckIcon className="h-4 w-4" />
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </main>
    </div>
  )
}
