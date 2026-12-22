'use client'

import { useMemo, useRef, useState, type ComponentType, type CSSProperties, type PointerEvent, type SVGProps } from 'react'
import Link from 'next/link'
import { CATEGORY_META } from '@/lib/categories'
import { formatCount, formatMonthYear, formatShortDate } from '@/lib/format'
import {
  defaultSortDirection,
  flattenGroupPhotos,
  groupPhotosBySpecies,
  latestLiferKey,
  SORT_OPTIONS,
  sortGroups,
  sortPhotoEntries,
  type SortDirection,
  type SortMode,
} from '@/lib/group'
import {
  CATEGORIES,
  type Category,
  type GalleryItem,
  type GroupedPhoto,
  type Photo,
} from '@/lib/types'
import Ambient from './Ambient'
import DriftArena from './DriftArena'
import IndexLedger from './IndexLedger'
import PhotoModal from './PhotoModal'
import {
  BirdIcon,
  CloseIcon,
  DriftIcon,
  FeatherIcon,
  FishIcon,
  FramesIcon,
  IndexIcon,
  PlaneIcon,
  SearchIcon,
} from './icons'

const DRIFT_PAGE_SIZE = 24

const CATEGORY_ICONS: Record<Category, ComponentType<SVGProps<SVGSVGElement>>> = {
  birding: BirdIcon,
  fishing: FishIcon,
  planespotting: PlaneIcon,
}

function hexToRgb(hex: string): string {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return `${r} ${g} ${b}`
}

type ViewMode = 'drift' | 'index'
type Selection = { key: string; photoId: string } | null

export default function Portfolio({ photos }: { photos: Photo[] }) {
  const [category, setCategory] = useState<Category>('birding')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortMode>('recent')
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc')
  const [expandStacks, setExpandStacks] = useState(false)
  const [view, setView] = useState<ViewMode>('drift')
  const [visibleCount, setVisibleCount] = useState(DRIFT_PAGE_SIZE)
  const [selection, setSelection] = useState<Selection>(null)
  const shellRef = useRef<HTMLDivElement>(null)

  const meta = CATEGORY_META[category]

  // Group once per category
  const groupedByCategory = useMemo(() => {
    const result = {} as Record<Category, GroupedPhoto[]>
    for (const c of CATEGORIES) {
      result[c] = groupPhotosBySpecies(photos.filter((p) => p.category === c))
    }
    return result
  }, [photos])

  const counts = useMemo(() => {
    const result = {} as Record<Category, { species: number; sightings: number }>
    for (const c of CATEGORIES) {
      const groups = groupedByCategory[c]
      result[c] = {
        species: groups.length,
        sightings: groups.reduce((sum, g) => sum + g.photoCount, 0),
      }
    }
    return result
  }, [groupedByCategory])

  const categoryGroups = groupedByCategory[category]
  const liferKey = useMemo(() => latestLiferKey(categoryGroups), [categoryGroups])
  const latestLifer = useMemo(
    () => categoryGroups.find((g) => g.key === liferKey) || null,
    [categoryGroups, liferKey]
  )

  const filteredSorted = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = q
      ? categoryGroups.filter(
          (g) =>
            g.species.toLowerCase().includes(q) ||
            g.scientificName.toLowerCase().includes(q) ||
            g.allPhotos.some(
              (p) =>
                (p.location && p.location.toLowerCase().includes(q)) ||
                (p.airline && p.airline.toLowerCase().includes(q))
            )
        )
      : categoryGroups
    return sortGroups(filtered, sort, sortDirection)
  }, [categoryGroups, query, sort, sortDirection])

  // Turn species groups into gallery items: one per species (stacked) or one
  // per individual photo when "Expand stacks" is on.
  const galleryItems: GalleryItem[] = useMemo(() => {
    if (!expandStacks) {
      return filteredSorted.map((group) => ({
        key: group.key,
        speciesKey: group.key,
        species: group.species,
        scientificName: group.scientificName,
        category: group.category,
        photo: group.latestPhoto,
        group,
        dateLabel: `First seen ${formatMonthYear(group.dateFirstCaptured)}`,
        dateAria: `first seen ${formatMonthYear(group.dateFirstCaptured)}`,
        stackCount: group.photoCount,
        showLatestLifer: group.key === liferKey,
      }))
    }

    return sortPhotoEntries(flattenGroupPhotos(filteredSorted), sort, sortDirection).map(
      ({ group, photo }) => ({
        key: photo.id,
        speciesKey: group.key,
        species: group.species,
        scientificName: group.scientificName,
        category: group.category,
        photo,
        group,
        dateLabel: `Taken ${formatShortDate(photo.dateCaptured)}`,
        dateAria: `taken ${formatShortDate(photo.dateCaptured)}`,
        stackCount: 1,
        showLatestLifer: group.key === liferKey && photo.id === group.latestPhoto.id,
      })
    )
  }, [expandStacks, filteredSorted, sort, sortDirection, liferKey])

  const selectedGroup = selection ? categoryGroups.find((g) => g.key === selection.key) || null : null
  const selectedPhoto = selectedGroup
    ? selectedGroup.allPhotos.find((p) => p.id === selection?.photoId) || selectedGroup.allPhotos[0]
    : null

  const selectCategory = (next: Category) => {
    if (next === category) return
    setCategory(next)
    setQuery('')
    setSelection(null)
    setVisibleCount(DRIFT_PAGE_SIZE)
  }

  // Filtering or re-sorting starts the floating view from the first page again
  const updateQuery = (value: string) => {
    setQuery(value)
    setVisibleCount(DRIFT_PAGE_SIZE)
  }

  const updateSort = (value: SortMode) => {
    setSort(value)
    setSortDirection(defaultSortDirection(value))
    setVisibleCount(DRIFT_PAGE_SIZE)
  }

  const updateSortDirection = (value: SortDirection) => {
    if (value === sortDirection) return
    setSortDirection(value)
    setVisibleCount(DRIFT_PAGE_SIZE)
  }

  const toggleExpandStacks = () => {
    setExpandStacks((prev) => !prev)
    setVisibleCount(DRIFT_PAGE_SIZE)
  }

  const openPhoto = (group: GroupedPhoto, photo: Photo) => {
    setSelection({ key: group.key, photoId: photo.id })
  }

  // Pointer-following parallax + spotlight
  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = shellRef.current
    if (!el) return
    const mx = (e.clientX / window.innerWidth) * 2 - 1
    const my = (e.clientY / window.innerHeight) * 2 - 1
    el.style.setProperty('--mx', Math.max(-1, Math.min(1, mx)).toFixed(3))
    el.style.setProperty('--my', Math.max(-1, Math.min(1, my)).toFixed(3))
  }

  const resetPointer = () => {
    const el = shellRef.current
    if (!el) return
    el.style.setProperty('--mx', '0')
    el.style.setProperty('--my', '0')
  }

  const themeStyle = {
    ['--accent' as string]: meta.accent,
    ['--accent-2' as string]: meta.accent2,
    ['--accent-rgb' as string]: meta.accentRgb,
    ['--accent-2-rgb' as string]: hexToRgb(meta.accent2),
  } as CSSProperties

  const visibleItems = galleryItems.slice(0, visibleCount)
  const remaining = galleryItems.length - visibleItems.length
  const CategoryEmptyIcon = CATEGORY_ICONS[category]
  const trimmedQuery = query.trim()

  return (
    <>
      <PhotoModal
        photo={selectedPhoto}
        allPhotos={selectedGroup ? selectedGroup.allPhotos : []}
        onClose={() => setSelection(null)}
      />

      <div
        ref={shellRef}
        style={themeStyle}
        onPointerMove={handlePointerMove}
        onPointerLeave={resetPointer}
        className="relative min-h-screen overflow-hidden bg-ink-950"
      >
        <Ambient category={category} />

        {/* Work-in-progress notice */}
        <div className="relative z-50 border-b border-[rgb(var(--accent-rgb)/0.22)] bg-[rgb(var(--accent-rgb)/0.08)]">
          <p className="mx-auto flex max-w-7xl items-center justify-center gap-2.5 px-5 py-2 text-center font-mono text-[10px] uppercase tracking-[0.18em] text-[color:var(--accent)] sm:px-8 sm:text-[11px]">
            <span
              className="inline-block h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[color:var(--accent)]"
              aria-hidden="true"
            />
            This website is still a work in progress — some things may change.
          </p>
        </div>

        {/* Navigation */}
        <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-ink-950/60 backdrop-blur-xl">
          <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between px-5 sm:px-8">
            <Link href="/" className="group flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-[color:var(--accent)] transition-transform duration-500 group-hover:-rotate-12">
                <FeatherIcon className="h-[18px] w-[18px]" />
              </span>
              <span className="leading-none">
                <span className="block font-display text-[19px] italic tracking-[-0.01em] text-cream">
                  Eric&rsquo;s Life Lists
                </span>
                <span className="mt-1 hidden font-mono text-[8px] uppercase tracking-[0.28em] text-white/40 sm:block">
                  Birding · Fishing · Planespotting
                </span>
              </span>
            </Link>
          </div>
        </header>

        <div className="relative z-10">
          <main className="mx-auto max-w-7xl px-5 pb-20 pt-10 sm:px-8 sm:pt-14">
            {/* Hero */}
            <section className="grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:items-end">
              <div key={category} className="animate-fade-in">
                <h1 className="font-display text-[clamp(2.5rem,5.2vw,4.3rem)] font-medium leading-[1] tracking-[-0.025em] text-cream">
                  {meta.titleLead}{' '}
                  <em className="bg-gradient-to-r from-[color:var(--accent)] to-[color:var(--accent-2)] bg-clip-text font-light italic text-transparent">
                    {meta.titleAccent}
                  </em>
                </h1>
                <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-white/55">{meta.description}</p>
              </div>

              <div className="grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 backdrop-blur-xl">
                <Stat label={meta.statLabel} value={formatCount(counts[category].species)} />
                <Stat label="Photos" value={formatCount(counts[category].sightings)} />
                <Stat
                  label={meta.newestLabel}
                  value={latestLifer ? formatMonthYear(latestLifer.dateFirstCaptured) : '—'}
                  small
                />
              </div>
            </section>

            {/* Collection switcher + controls */}
            <section className="mt-10 sm:mt-12">
              <div
                role="tablist"
                aria-label="Collections"
                className="no-scrollbar flex items-end gap-1 overflow-x-auto border-b border-white/10 sm:gap-2"
              >
                  {CATEGORIES.map((c) => {
                    const cm = CATEGORY_META[c]
                    const Icon = CATEGORY_ICONS[c]
                    const active = c === category
                    return (
                      <button
                        key={c}
                        id={`collection-tab-${c}`}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        aria-controls="collection-panel"
                        onClick={() => selectCategory(c)}
                        className={`group relative flex shrink-0 items-center gap-2.5 border-b-2 px-3 pb-3.5 pt-1 text-left transition-colors duration-300 sm:gap-3 sm:px-4 ${
                          active
                            ? 'border-[color:var(--accent)] text-cream'
                            : 'border-transparent text-white/45 hover:text-white/80'
                        }`}
                      >
                        <Icon
                          className={`h-[18px] w-[18px] shrink-0 transition-colors duration-300 ${
                            active ? 'text-[color:var(--accent)]' : 'text-white/40 group-hover:text-white/70'
                          }`}
                        />
                        <span>
                          <span className="block font-display text-lg leading-none sm:text-2xl">{cm.label}</span>
                          <span className="mt-1.5 block font-mono text-[8px] uppercase tracking-[0.18em] text-white/35 sm:text-[9px]">
                            {counts[c].species} {cm.itemNoun}
                          </span>
                        </span>
                      </button>
                    )
                  })}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  {/* Search */}
                  <div className="relative w-full min-w-[180px] sm:w-64">
                    <label htmlFor="species-search" className="sr-only">
                      Search {meta.label}
                    </label>
                    <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
                    <input
                      id="species-search"
                      type="text"
                      value={query}
                      onChange={(e) => updateQuery(e.target.value)}
                      placeholder={meta.searchPlaceholder}
                      autoComplete="off"
                      className="h-10 w-full rounded-full border border-white/10 bg-white/[0.04] pl-10 pr-9 text-sm text-cream outline-none transition-colors placeholder:text-white/30 focus:border-white/30 focus:bg-white/[0.07]"
                    />
                    {query && (
                      <button
                        type="button"
                        onClick={() => updateQuery('')}
                        aria-label="Clear search"
                        className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-white/40 transition-colors hover:bg-white/10 hover:text-white"
                      >
                        <CloseIcon className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Sort */}
                  <div className="relative">
                    <label htmlFor="sort-mode" className="sr-only">
                      Sort by
                    </label>
                    <select
                      id="sort-mode"
                      value={sort}
                      onChange={(e) => updateSort(e.target.value as SortMode)}
                      className="h-10 cursor-pointer appearance-none rounded-full border border-white/10 bg-white/[0.04] pl-4 pr-9 text-sm text-white/70 outline-none transition-colors hover:text-white focus:border-white/30"
                    >
                      {SORT_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value} className="bg-ink-900 text-cream">
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <svg
                      className="pointer-events-none absolute right-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </div>

                  {/* Sort direction */}
                  <div
                    className="inline-flex h-10 items-center rounded-full border border-white/10 bg-white/[0.04] p-1"
                    role="group"
                    aria-label="Sort direction"
                  >
                    <button
                      type="button"
                      aria-pressed={sortDirection === 'asc'}
                      aria-label="Sort ascending"
                      title="Ascending"
                      onClick={() => updateSortDirection('asc')}
                      className={`inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-semibold transition-all duration-300 ${
                        sortDirection === 'asc'
                          ? 'bg-[color:var(--accent)] text-ink-950 shadow-sm'
                          : 'text-white/50 hover:text-white/85'
                      }`}
                    >
                      <span aria-hidden="true">↑</span>
                      Asc
                    </button>
                    <button
                      type="button"
                      aria-pressed={sortDirection === 'desc'}
                      aria-label="Sort descending"
                      title="Descending"
                      onClick={() => updateSortDirection('desc')}
                      className={`inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-semibold transition-all duration-300 ${
                        sortDirection === 'desc'
                          ? 'bg-[color:var(--accent)] text-ink-950 shadow-sm'
                          : 'text-white/50 hover:text-white/85'
                      }`}
                    >
                      <span aria-hidden="true">↓</span>
                      Desc
                    </button>
                  </div>

                  {/* View toggle */}
                  <div className="inline-flex h-10 items-center rounded-full border border-white/10 bg-white/[0.04] p-1" role="group" aria-label="View mode">
                    <button
                      type="button"
                      aria-pressed={view === 'drift'}
                      onClick={() => setView('drift')}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-all duration-300 ${
                        view === 'drift'
                          ? 'bg-[color:var(--accent)] text-ink-950 shadow-sm'
                          : 'text-white/50 hover:text-white/85'
                      }`}
                    >
                      <DriftIcon className="h-3.5 w-3.5" />
                      Drift
                    </button>
                    <button
                      type="button"
                      aria-pressed={view === 'index'}
                      onClick={() => setView('index')}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-all duration-300 ${
                        view === 'index'
                          ? 'bg-[color:var(--accent)] text-ink-950 shadow-sm'
                          : 'text-white/50 hover:text-white/85'
                      }`}
                    >
                      <IndexIcon className="h-3.5 w-3.5" />
                      Index
                    </button>
                  </div>

                  {/* Stack toggle */}
                  <button
                    type="button"
                    aria-pressed={expandStacks}
                    onClick={toggleExpandStacks}
                    title="Show every photo as its own card instead of stacking photos by species"
                    className={`inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-xs font-semibold transition-all duration-300 ${
                      expandStacks
                        ? 'border-[rgb(var(--accent-rgb)/0.6)] bg-[rgb(var(--accent-rgb)/0.16)] text-[color:var(--accent)]'
                        : 'border-white/10 bg-white/[0.04] text-white/60 hover:border-white/25 hover:text-white/90'
                    }`}
                  >
                    <FramesIcon className="h-3.5 w-3.5" />
                    Expand stacks
                  </button>
              </div>

              {/* Result summary (search) */}
              {trimmedQuery && categoryGroups.length > 0 && (
                <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.18em] text-white/40" role="status">
                  {filteredSorted.length === 0
                    ? `No matches for “${trimmedQuery}”`
                    : `${filteredSorted.length} of ${categoryGroups.length} ${meta.itemNoun} for “${trimmedQuery}”`}
                </p>
              )}
            </section>

            {/* Collection */}
            <section
              id="collection-panel"
              role="tabpanel"
              aria-labelledby={`collection-tab-${category}`}
              className="mt-8"
              aria-live="polite"
            >
              {categoryGroups.length === 0 ? (
                <EmptyState
                  icon={<CategoryEmptyIcon className="h-6 w-6" />}
                  title="No photos yet"
                  body="New photos will show up here once they're added."
                />
              ) : filteredSorted.length === 0 ? (
                <EmptyState
                  icon={<SearchIcon className="h-6 w-6" />}
                  title={`No results for “${trimmedQuery}”`}
                  body={`Try a different name, or clear the search to see everything in ${meta.label.toLowerCase()}.`}
                  action={
                    <button
                      type="button"
                      onClick={() => updateQuery('')}
                      className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-5 py-2.5 text-sm font-medium text-white/80 transition-colors hover:border-white/30 hover:text-white"
                    >
                      Clear search
                    </button>
                  }
                />
              ) : view === 'drift' ? (
                <>
                  <DriftArena items={visibleItems} meta={meta} onOpen={openPhoto} />

                  {remaining > 0 ? (
                    <div className="mt-6 flex flex-col items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setVisibleCount((count) => count + DRIFT_PAGE_SIZE)}
                        className="rounded-full border border-white/15 bg-white/[0.05] px-6 py-2.5 text-sm font-medium text-white/80 backdrop-blur-md transition-all hover:border-white/30 hover:bg-white/[0.09] hover:text-white"
                      >
                        Show {Math.min(DRIFT_PAGE_SIZE, remaining)} more
                      </button>
                      <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-white/30">
                        Showing {visibleItems.length} of {galleryItems.length}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2 text-center font-mono text-[9px] uppercase tracking-[0.22em] text-white/25">
                      Hover to enlarge · click for details
                    </p>
                  )}
                </>
              ) : (
                <IndexLedger
                  items={galleryItems}
                  meta={meta}
                  expanded={expandStacks}
                  onOpen={openPhoto}
                />
              )}
            </section>
          </main>
        </div>
      </div>
    </>
  )
}

function Stat({ label, value, small = false }: { label: string; value: string; small?: boolean }) {
  return (
    <div className="bg-[#0a0e1d]/75 px-3.5 py-4 sm:px-5 sm:py-5">
      <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-white/40 sm:text-[9px]">{label}</p>
      <p
        className={`mt-2 whitespace-nowrap font-display leading-none tracking-[-0.02em] text-cream ${
          small ? 'text-lg sm:text-2xl' : 'text-2xl sm:text-4xl'
        }`}
      >
        {value}
      </p>
    </div>
  )
}

function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: React.ReactNode
  title: string
  body: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex min-h-[380px] flex-col items-center justify-center rounded-[28px] border border-dashed border-white/[0.12] bg-white/[0.02] px-6 text-center backdrop-blur-sm">
      <div className="flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-[color:var(--accent)]">
        {icon}
      </div>
      <h3 className="mt-5 font-display text-2xl text-cream sm:text-3xl">{title}</h3>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-white/50">{body}</p>
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  )
}
