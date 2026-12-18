'use client'

import type { CategoryMeta } from '@/lib/categories'
import { formatShortDate } from '@/lib/format'
import type { GalleryItem, GroupedPhoto, Photo } from '@/lib/types'
import { ArrowUpRightIcon, FramesIcon, MapPinIcon } from './icons'
import PhotoImage from './PhotoImage'

type IndexLedgerProps = {
  items: GalleryItem[]
  meta: CategoryMeta
  /** True when each row is an individual photo instead of a species stack */
  expanded?: boolean
  onOpen: (group: GroupedPhoto, photo: Photo) => void
  startIndex?: number
}

export default function IndexLedger({
  items,
  meta,
  expanded = false,
  onOpen,
  startIndex = 0,
}: IndexLedgerProps) {
  const gridCols = expanded
    ? 'md:grid-cols-[44px_92px_minmax(0,1.5fr)_minmax(0,1fr)_40px]'
    : 'md:grid-cols-[44px_92px_minmax(0,1.5fr)_minmax(0,1fr)_120px_40px]'

  return (
    <div className="overflow-hidden rounded-[24px] border border-white/10 bg-[#0a0d1b]/60 backdrop-blur-xl">
      <div
        className={`hidden ${gridCols} items-center gap-4 border-b border-white/[0.08] px-6 py-3.5 font-mono text-[9px] uppercase tracking-[0.22em] text-white/35 md:grid`}
      >
        <span>#</span>
        <span>Photo</span>
        <span>{meta.subjectLabel}</span>
        <span>{expanded ? 'Date taken' : 'First seen'}</span>
        {!expanded && <span>Sightings</span>}
        <span className="sr-only">Open</span>
      </div>

      <ul className="divide-y divide-white/[0.06]">
        {items.map((item, index) => {
          const photo = item.photo
          const dateText = expanded
            ? formatShortDate(photo.dateCaptured)
            : formatShortDate(item.group.dateFirstCaptured)

          return (
            <li key={item.key}>
              <button
                type="button"
                onClick={() => onOpen(item.group, photo)}
                aria-label={`Open ${item.species}, ${item.scientificName} — ${item.dateAria}${photo.location ? ` in ${photo.location}` : ''}${item.stackCount > 1 ? `, ${item.stackCount} photos` : ''}`}
                className={`group grid w-full grid-cols-[28px_60px_minmax(0,1fr)_32px] items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-white/[0.04] focus-visible:bg-white/[0.05] focus-visible:outline-none sm:gap-4 sm:px-6 md:py-4 ${gridCols}`}
              >
                <span className="font-mono text-[10px] text-white/35">
                  {String(startIndex + index + 1).padStart(2, '0')}
                </span>

                <span className="relative block h-12 w-[60px] overflow-hidden rounded-xl border border-white/10 md:h-14 md:w-[92px]">
                  <PhotoImage
                    photo={photo}
                    alt=""
                    sizes="96px"
                    className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-110"
                  />
                </span>

                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="truncate font-display text-lg leading-tight text-cream transition-colors group-hover:text-white md:text-xl">
                      {item.species}
                    </span>
                    {item.showLatestLifer && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[rgb(var(--accent-rgb)/0.45)] bg-[rgb(var(--accent-rgb)/0.08)] px-2 py-0.5 font-mono text-[8px] uppercase tracking-[0.16em] text-[color:var(--accent)]">
                        <span className="h-1 w-1 rounded-full bg-[color:var(--accent)]" />
                        {meta.newestLabel}
                      </span>
                    )}
                  </span>
                  <span
                    className={
                      meta.identifierItalic
                        ? 'block truncate font-display text-xs italic text-white/50'
                        : 'mt-0.5 block truncate font-mono text-[10px] uppercase tracking-[0.16em] text-[color:var(--accent)]'
                    }
                  >
                    {item.scientificName}
                    {!meta.identifierItalic && photo.airline ? (
                      <span className="text-white/50"> · {photo.airline}</span>
                    ) : null}
                  </span>
                  {photo.location && (
                    <span className="mt-1 flex items-center gap-1.5 text-xs text-white/45">
                      <MapPinIcon className="h-3 w-3 shrink-0 text-[color:var(--accent)] opacity-80" />
                      <span className="truncate">{photo.location}</span>
                    </span>
                  )}
                  <span className="mt-1.5 block font-mono text-[9px] uppercase tracking-[0.14em] text-white/40 md:hidden">
                    {expanded
                      ? `Taken ${dateText}`
                      : `First seen ${dateText} · ${item.stackCount} ${item.stackCount === 1 ? 'photo' : 'photos'}`}
                  </span>
                </span>

                <span className="hidden md:block">
                  <span className="block font-mono text-[10px] uppercase tracking-[0.16em] text-white/35">
                    {expanded ? 'Taken' : 'First'}
                  </span>
                  <span className="mt-0.5 block text-sm text-white/75">{dateText}</span>
                </span>

                {!expanded && (
                  <span className="hidden items-center gap-2 text-sm text-white/65 md:flex">
                    <FramesIcon className="h-3.5 w-3.5 text-white/35" />
                    {item.stackCount} {item.stackCount === 1 ? 'photo' : 'photos'}
                  </span>
                )}

                <span className="flex h-8 w-8 items-center justify-center justify-self-end rounded-full border border-white/10 text-white/45 transition-all duration-300 group-hover:border-[rgb(var(--accent-rgb)/0.5)] group-hover:bg-[rgb(var(--accent-rgb)/0.12)] group-hover:text-[color:var(--accent)]">
                  <ArrowUpRightIcon className="h-4 w-4" />
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
