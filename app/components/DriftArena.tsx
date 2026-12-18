'use client'

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { CategoryMeta } from '@/lib/categories'
import { formatMonthYear } from '@/lib/format'
import type { GroupedPhoto, Photo } from '@/lib/types'
import { FramesIcon, MapPinIcon } from './icons'
import PhotoImage from './PhotoImage'

type DriftArenaProps = {
  items: GroupedPhoto[]
  meta: CategoryMeta
  latestLiferKey: string | null
  onOpen: (group: GroupedPhoto, photo: Photo) => void
}

type Slot = {
  key: string
  x: number
  y: number
  w: number
  h: number
  rot: number
  depth: number
  bobDur: number
  bobDelay: number
}

function hashString(value: string): number {
  let hash = 2166136261
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function makeRng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

type Layout = { slots: Slot[]; height: number }

type Draft = {
  key: string
  row: number
  w: number
  h: number
  xBase: number
  jitterX: number
  rot: number
  depth: number
  bobDur: number
  bobDelay: number
}

// Hover scale in globals.css (1.32) means a hovered card extends 0.66*w from its centre
const HOVER_SPREAD = 0.66

function computeLayout(items: GroupedPhoto[], width: number): Layout {
  if (width <= 0 || items.length === 0) return { slots: [], height: 0 }

  const compact = width < 640
  const maxCols = compact ? 2 : width < 900 ? 3 : 4
  const cols = Math.min(maxCols, Math.max(1, items.length))
  const padX = compact ? 12 : 30
  const padTop = compact ? 36 : 58
  const padBottom = compact ? 40 : 64

  const cellW = (width - padX * 2) / cols
  const baseW =
    cols === 1
      ? Math.min(width - padX * 2, compact ? 300 : 340)
      : Math.max(compact ? 108 : 140, Math.min(268, cellW * 0.72))

  const rows = Math.ceil(items.length / cols)
  const rowHeights = Array.from({ length: rows }, () => baseW * 0.92)
  const drafts: Draft[] = []

  items.forEach((item, index) => {
    const rng = makeRng(hashString(item.key) ^ 0x9e3779b9)
    const col = index % cols
    const row = Math.floor(index / cols)
    const remainingInRow = Math.min(cols, items.length - row * cols)
    const rowOffset = remainingInRow < cols ? ((cols - remainingInRow) * cellW) / 2 : 0

    // Each card keeps its photo's natural aspect ratio — no cropping.
    // Width grows with the aspect ratio (area stays roughly constant relative
    // to a 4:5 portrait) so landscape photos don't look smaller than verticals.
    const photo = item.latestPhoto
    const aspect =
      photo && photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 0.8
    const widthFactor = Math.sqrt(Math.min(aspect, 2.2) / 0.75)

    const featured = index === 0 && cols > 1 && items.length > 1
    let scale = featured ? 1.1 : 0.9 + rng() * 0.18
    if (aspect > 2.1 || aspect < 0.58) scale = Math.min(scale, 0.95)
    let w = baseW * widthFactor * scale
    let h = w / aspect

    // A single wide plate shouldn't overflow the arena on narrow screens
    if (cols === 1) {
      const maxW = width - padX * 2 - 36
      if (w > maxW) {
        const fit = maxW / w
        w *= fit
        h *= fit
      }
    }

    rowHeights[row] = Math.max(rowHeights[row], h + (compact ? 46 : 82))

    drafts.push({
      key: item.key,
      row,
      w,
      h,
      xBase: padX + col * cellW + cellW / 2 + rowOffset,
      jitterX: (rng() - 0.5) * cellW * (compact ? 0.04 : 0.15),
      rot: (rng() - 0.5) * (compact ? 5 : 10),
      depth: 0.45 + rng() * 0.85,
      bobDur: 6.5 + rng() * 5.5,
      bobDelay: -rng() * 8,
    })
  })

  const rowTops: number[] = []
  let cursor = padTop
  for (let row = 0; row < rows; row++) {
    rowTops[row] = cursor
    cursor += rowHeights[row]
  }
  const height = cursor + padBottom

  const slots: Slot[] = drafts.map((draft) => {
    const rng = makeRng(hashString(draft.key) ^ 0x51ed270b)
    const jitterY = (rng() - 0.5) * rowHeights[draft.row] * (compact ? 0.05 : 0.11)

    // Keep the card (including its 1.32x hover enlargement) inside the arena
    const hoverHalfW = draft.w * HOVER_SPREAD
    const hoverHalfH = Math.min(draft.h * HOVER_SPREAD, height / 2 - 4)
    let x = draft.xBase + draft.jitterX
    let y = rowTops[draft.row] + rowHeights[draft.row] / 2 + jitterY
    x = Math.min(Math.max(x, hoverHalfW + 6), width - hoverHalfW - 6)
    y = Math.min(Math.max(y, hoverHalfH + 6), height - hoverHalfH - 6)

    return {
      key: draft.key,
      x,
      y,
      w: draft.w,
      h: draft.h,
      rot: draft.rot,
      depth: draft.depth,
      bobDur: draft.bobDur,
      bobDelay: draft.bobDelay,
    }
  })

  return { slots, height }
}

export default function DriftArena({ items, meta, latestLiferKey, onOpen }: DriftArenaProps) {
  const arenaRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hoveredKey, setHoveredKey] = useState<string | null>(null)

  useEffect(() => {
    const el = arenaRef.current
    if (!el) return

    const measure = () => setWidth(Math.round(el.getBoundingClientRect().width))
    measure()

    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const layout = useMemo(() => computeLayout(items, width), [items, width])
  const slotByKey = useMemo(() => {
    const map = new Map<string, { slot: Slot; index: number }>()
    layout.slots.forEach((slot, index) => map.set(slot.key, { slot, index }))
    return map
  }, [layout])

  // Ignore stale hover state left behind when the collection changes
  const activeKey = hoveredKey && slotByKey.has(hoveredKey) ? hoveredKey : null

  return (
    <div
      ref={arenaRef}
      className="drift-arena"
      data-hovering={activeKey ? 'true' : 'false'}
      style={{ height: width > 0 ? layout.height : 420 }}
      aria-label={`${meta.label} photos`}
    >
      {width > 0 &&
        items.map((item) => {
          const entry = slotByKey.get(item.key)
          if (!entry) return null
          const { slot, index } = entry
          const active = activeKey === item.key
          const isLatestLifer = latestLiferKey === item.key
          const cover = item.latestPhoto
          const airline = cover.airline

          const slotStyle: CSSProperties = {
            width: slot.w,
            height: slot.h,
            transform: `translate3d(${slot.x - slot.w / 2}px, ${slot.y - slot.h / 2}px, 0)`,
            zIndex: active ? 50 : Math.round(slot.depth * 10),
          }

          const floatStyle: CSSProperties = {
            ['--depth' as string]: slot.depth,
          }

          const bobStyle: CSSProperties = {
            ['--bob-dur' as string]: `${slot.bobDur}s`,
            ['--bob-delay' as string]: `${slot.bobDelay}s`,
          }

          const cardStyle: CSSProperties = {
            ['--rot' as string]: `${slot.rot}deg`,
            ['--enter-delay' as string]: Math.min(index, 11) * 55,
          }

          return (
            <div key={item.key} className="drift-slot" style={slotStyle}>
              <div className="drift-float" style={floatStyle}>
                <div className="drift-bob" style={bobStyle}>
                  <button
                    type="button"
                    className={`drift-card ${active ? 'is-active' : ''}`}
                    style={cardStyle}
                    aria-label={`Open ${item.species}${item.scientificName ? `, ${item.scientificName}` : ''}${airline ? `, ${airline}` : ''} — first seen ${formatMonthYear(item.dateFirstCaptured)}${cover.location ? ` in ${cover.location}` : ''}, ${item.photoCount} ${item.photoCount === 1 ? 'photo' : 'photos'}`}
                    onMouseEnter={() => setHoveredKey(item.key)}
                    onMouseLeave={() => setHoveredKey((prev) => (prev === item.key ? null : prev))}
                    onFocus={() => setHoveredKey(item.key)}
                    onBlur={() => setHoveredKey((prev) => (prev === item.key ? null : prev))}
                    onClick={() => onOpen(item, item.latestPhoto)}
                  >
                    <PhotoImage
                      photo={item.latestPhoto}
                      alt={item.species}
                      sizes="(min-width: 1024px) 280px, (min-width: 640px) 30vw, 45vw"
                      loading={index < 4 ? 'eager' : 'lazy'}
                    />

                    {isLatestLifer && (
                      <span className="absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-[rgb(var(--accent-rgb)/0.5)] bg-black/55 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.18em] text-[color:var(--accent)] backdrop-blur-md">
                        <span className="h-1.5 w-1.5 rounded-full bg-[color:var(--accent)] shadow-[0_0_8px_var(--accent)]" />
                        {meta.newestLabel}
                      </span>
                    )}

                    {item.photoCount > 1 && (
                      <span className="absolute right-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/50 px-2.5 py-1 font-mono text-[10px] text-white/85 backdrop-blur-md">
                        <FramesIcon className="h-3 w-3" />
                        {item.photoCount}
                      </span>
                    )}

                    <span className="drift-caption absolute inset-x-0 bottom-0 z-10 block p-4 sm:p-5">
                      <span className="line-clamp-2 block font-display text-[15px] leading-[1.12] text-cream sm:text-[17px]">
                        {item.species}
                      </span>
                      <span
                        className={
                          meta.identifierItalic
                            ? 'mt-1 block truncate font-display text-[11px] italic text-white/65 sm:text-xs'
                            : 'mt-1 block truncate font-mono text-[10px] uppercase tracking-[0.16em] text-[color:var(--accent)]'
                        }
                      >
                        {item.scientificName}
                        {!meta.identifierItalic && airline ? (
                          <span className="text-white/55"> · {airline}</span>
                        ) : null}
                      </span>
                      <span className="mt-2 flex items-center gap-1.5 whitespace-nowrap font-mono text-[8px] uppercase tracking-[0.14em] text-white/55 sm:text-[9px]">
                        <span>First seen</span>
                        <span className="text-white/30">·</span>
                        <span>{formatMonthYear(item.dateFirstCaptured)}</span>
                      </span>
                      {cover.location && (
                        <span className="mt-1 flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.14em] text-white/50 sm:text-[9px]">
                          <MapPinIcon className="h-2.5 w-2.5 shrink-0 text-[color:var(--accent)]" />
                          <span className="truncate">{cover.location}</span>
                        </span>
                      )}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )
        })}
    </div>
  )
}
