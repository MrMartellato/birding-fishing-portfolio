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

type RowCard = {
  key: string
  w: number
  h: number
  rot: number
  depth: number
  bobDur: number
  bobDelay: number
}

// Hover scale in globals.css is 1.32, so a hovered card extends 0.16*w beyond
// its resting left/right edge (and 0.66*w from its centre).
const HOVER_EXTRA = 0.16

/**
 * Rows of floating cards are justified: every row is centred across the arena
 * with equal gaps between cards and equal outer margins. If a row of wide
 * cards plus hover clearance doesn't fit, the whole row shrinks slightly so
 * spacing stays even instead of crowding one side.
 */
function computeLayout(items: GroupedPhoto[], width: number): Layout {
  if (width <= 0 || items.length === 0) return { slots: [], height: 0 }

  const compact = width < 640
  const maxCols = compact ? 2 : width < 900 ? 3 : 4
  const cols = Math.min(maxCols, Math.max(1, items.length))
  const padX = compact ? 14 : 30
  const padTop = compact ? 36 : 58
  const padBottom = compact ? 40 : 64
  const rowGap = compact ? 46 : 78
  const minGap = compact ? 12 : 28
  const edgeMin = compact ? 2 : 6

  const fullRowW = width - padX * 2
  const cellW = fullRowW / cols
  const baseW =
    cols === 1
      ? Math.min(fullRowW, compact ? 300 : 340)
      : Math.max(compact ? 104 : 136, Math.min(268, cellW * 0.72))

  const rows = Math.ceil(items.length / cols)
  const slots: Slot[] = []
  let cursor = padTop

  for (let row = 0; row < rows; row++) {
    const rowItems = items.slice(row * cols, row * cols + cols)
    const n = rowItems.length

    // 1. Natural size of each card
    const cards: RowCard[] = rowItems.map((item, i) => {
      const index = row * cols + i
      const rng = makeRng(hashString(item.key) ^ 0x9e3779b9)
      const photo = item.latestPhoto
      const aspect =
        photo && photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 0.8
      // Width grows with aspect ratio (area stays roughly constant relative to
      // a 4:5 portrait) so landscape photos don't look smaller than verticals.
      const widthFactor = Math.sqrt(Math.min(aspect, 2.2) / 0.75)
      const featured = index === 0 && cols > 1 && items.length > 1
      let scale = featured ? 1.1 : 0.9 + rng() * 0.18
      if (aspect > 2.1 || aspect < 0.58) scale = Math.min(scale, 0.95)
      const w = baseW * widthFactor * scale
      return {
        key: item.key,
        w,
        h: w / aspect,
        rot: (rng() - 0.5) * (compact ? 5 : 9),
        depth: 0.45 + rng() * 0.85,
        bobDur: 6.5 + rng() * 5.5,
        bobDelay: -rng() * 8,
      }
    })

    // 2. Row width: complete rows fill the arena; a partial last row is
    //    proportionally narrower and centred.
    const blockW = n === cols ? fullRowW : fullRowW * (n / cols)
    const blockLeft = padX + (fullRowW - blockW) / 2

    // 3. Shrink the row uniformly if cards + minimum gaps + edge clearance for
    //    the 1.32x hover enlargement don't fit in the block.
    const sumBefore = cards.reduce((sum, card) => sum + card.w, 0)
    const edgeBefore = HOVER_EXTRA * (cards[0].w + cards[n - 1].w)
    const needed = sumBefore + edgeBefore + edgeMin * 2 + minGap * Math.max(0, n - 1)
    if (needed > blockW) {
      const factor = blockW / needed
      for (const card of cards) {
        card.w *= factor
        card.h *= factor
      }
    }

    // 4. Distribute the leftover space evenly: equal outer margins + equal gaps
    //    when possible; otherwise give the outer edges their hover clearance
    //    first and divide the rest evenly between the cards.
    const sumW = cards.reduce((sum, card) => sum + card.w, 0)
    const leftover = Math.max(0, blockW - sumW)
    const leftReq = HOVER_EXTRA * cards[0].w + edgeMin
    const rightReq = HOVER_EXTRA * cards[n - 1].w + edgeMin

    let leftMargin = leftover / 2
    let rightMargin = leftover / 2
    let gap = 0
    if (n > 1) {
      const evenGap = leftover / (n + 1)
      if (evenGap >= Math.max(leftReq, rightReq)) {
        leftMargin = evenGap
        rightMargin = evenGap
        gap = evenGap
      } else {
        leftMargin = leftReq
        rightMargin = rightReq
        gap = Math.max(0, (leftover - leftMargin - rightMargin) / (n - 1))
      }
    } else if (leftMargin < leftReq) {
      // Single card: centre it, shrinking a touch if its hovered size is wider
      // than the arena.
      const fit = blockW / (cards[0].w + leftReq * 2)
      cards[0].w *= fit
      cards[0].h *= fit
      leftMargin = rightMargin = (blockW - cards[0].w) / 2
    }

    // 5. Place the row
    const rowMaxH = Math.max(...cards.map((card) => card.h))
    const rowH = rowMaxH + rowGap
    let x = blockLeft + leftMargin

    cards.forEach((card, i) => {
      const rng = makeRng(hashString(card.key) ^ 0x51ed270b)
      const jitterX = (rng() - 0.5) * (compact ? 3 : 5)
      const jitterY = (rng() - 0.5) * rowH * (compact ? 0.05 : 0.1)
      const hoverHalfW = (0.5 + HOVER_EXTRA) * card.w

      let cx = x + card.w / 2 + jitterX
      cx = Math.min(Math.max(cx, hoverHalfW + edgeMin), width - hoverHalfW - edgeMin)
      const cy = cursor + rowH / 2 + jitterY

      slots.push({
        key: card.key,
        x: cx,
        y: cy,
        w: card.w,
        h: card.h,
        rot: card.rot,
        depth: card.depth,
        bobDur: card.bobDur,
        bobDelay: card.bobDelay,
      })

      if (i < n - 1) x += card.w + gap
    })

    cursor += rowH
  }

  return { slots, height: cursor + padBottom }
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
