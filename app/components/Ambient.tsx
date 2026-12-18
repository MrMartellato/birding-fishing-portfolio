'use client'

import type { CSSProperties } from 'react'
import type { Category } from '@/lib/types'

/** Tiny deterministic pseudo-random generator so SSR and client agree. */
function makeRng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

type Particle = {
  left: number
  top: number
  size: number
  dur: number
  delay: number
  sway: number
  rise: number
  peak: number
}

function makeParticles(count: number, seed: number, opts: Partial<Particle> = {}): Particle[] {
  const rng = makeRng(seed)
  return Array.from({ length: count }, () => ({
    left: rng() * 100,
    top: rng() * 100,
    size: 2 + rng() * 3,
    dur: 14 + rng() * 14,
    delay: -rng() * 24,
    sway: (rng() - 0.5) * 80,
    rise: 420 + rng() * 380,
    peak: 0.25 + rng() * 0.4,
    ...opts,
  }))
}

const MOTES = makeParticles(16, 7)
const BUBBLES = makeParticles(14, 21)
const STARS = makeParticles(22, 42, { dur: 3, delay: 0 })

const CLOUDS = [
  { left: '-8%', top: '2%', w: 520, h: 300, dur: 78, delay: -10 },
  { left: '48%', top: '-6%', w: 560, h: 320, dur: 92, delay: -34 },
  { left: '2%', top: '46%', w: 460, h: 280, dur: 84, delay: -52 },
]

const RAYS = [
  { left: '8%', rot: 16, dur: 13, delay: -2 },
  { left: '34%', rot: 9, dur: 17, delay: -7 },
  { left: '66%', rot: 20, dur: 15, delay: -4 },
  { left: '86%', rot: 12, dur: 19, delay: -11 },
]

const FLOCK = [
  { x: 0, y: 10, s: 1 },
  { x: 22, y: 0, s: 0.8 },
  { x: 42, y: 14, s: 0.9 },
  { x: 62, y: 4, s: 0.65 },
  { x: 82, y: 20, s: 0.75 },
  { x: 104, y: 8, s: 0.55 },
]

export default function Ambient({ category }: { category: Category }) {
  return (
    <div className="ambient" aria-hidden="true">
      <div key={category} className="ambient-in">
        {category === 'birding' && (
          <>
            <div
              className="ambient-glow"
              style={{ right: '-12%', top: '-18%', width: 640, height: 520, background: 'rgb(var(--accent-rgb) / 0.32)' }}
            />
            <div
              className="ambient-glow"
              style={{ left: '-14%', top: '22%', width: 520, height: 480, background: 'rgb(var(--accent-2-rgb, 63 185 165) / 0.16)' }}
            />
            {CLOUDS.map((cloud, i) => (
              <div
                key={i}
                className="cloud"
                style={
                  {
                    left: cloud.left,
                    top: cloud.top,
                    width: cloud.w,
                    height: cloud.h,
                    '--dur': `${cloud.dur}s`,
                    '--delay': `${cloud.delay}s`,
                  } as CSSProperties
                }
              />
            ))}
            <svg
              className="flock"
              width="150"
              height="34"
              viewBox="0 0 120 30"
              fill="none"
              style={{ top: '16%', '--dur': '64s', '--delay': '-18s' } as CSSProperties}
            >
              {FLOCK.map((bird, i) => (
                <path
                  key={i}
                  d="M0 5 C2.5 1.8 5 1.8 7 5 C9 1.8 11.5 1.8 14 5"
                  stroke="rgba(232, 248, 234, 0.75)"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  transform={`translate(${bird.x} ${bird.y}) scale(${bird.s})`}
                />
              ))}
            </svg>
            {MOTES.map((m, i) => (
              <span
                key={i}
                className="mote"
                style={
                  {
                    left: `${m.left}%`,
                    top: `${35 + (m.top % 65)}%`,
                    width: m.size,
                    height: m.size,
                    '--dur': `${m.dur}s`,
                    '--delay': `${m.delay}s`,
                    '--sway': `${m.sway}px`,
                    '--rise': `${m.rise}px`,
                    '--peak': m.peak,
                  } as CSSProperties
                }
              />
            ))}
          </>
        )}

        {category === 'fishing' && (
          <>
            <div
              className="ambient-glow"
              style={{ left: '-10%', bottom: '-22%', width: 680, height: 560, background: 'rgb(var(--accent-rgb) / 0.26)' }}
            />
            <div
              className="ambient-glow"
              style={{ right: '-12%', top: '-14%', width: 560, height: 480, background: 'rgb(91 155 242 / 0.2)' }}
            />
            {RAYS.map((ray, i) => (
              <div
                key={i}
                className="ray"
                style={
                  {
                    left: ray.left,
                    '--rot': `${ray.rot}deg`,
                    '--dur': `${ray.dur}s`,
                    '--delay': `${ray.delay}s`,
                  } as CSSProperties
                }
              />
            ))}
            {BUBBLES.map((b, i) => {
              const size = 6 + (b.size - 2) * 4.5
              return (
                <span
                  key={i}
                  className="bubble"
                  style={
                    {
                      left: `${b.left}%`,
                      width: size,
                      height: size,
                      '--dur': `${12 + (b.dur % 10)}s`,
                      '--delay': `${b.delay % 20}s`,
                      '--sway': `${b.sway}px`,
                    } as CSSProperties
                  }
                />
              )
            })}
          </>
        )}

        {category === 'planespotting' && (
          <>
            <div
              className="ambient-glow"
              style={{ right: '-8%', top: '-20%', width: 620, height: 540, background: 'rgb(var(--accent-rgb) / 0.28)' }}
            />
            <div
              className="ambient-glow"
              style={{ left: '-12%', bottom: '-18%', width: 560, height: 500, background: 'rgb(255 143 190 / 0.14)' }}
            />
            <div className="radar" style={{ right: '4%', top: '-120px', width: 520, height: 520, opacity: 0.8 }}>
              <div className="radar-sweep" />
            </div>
            <div
              className="ping"
              style={{ right: 'calc(4% + 140px)', top: '20px', width: 240, height: 240, '--delay': '-1s' } as CSSProperties}
            />
            <div
              className="ping"
              style={{ right: 'calc(4% + 140px)', top: '20px', width: 240, height: 240, '--delay': '-4s' } as CSSProperties}
            />
            {STARS.map((s, i) => (
              <span
                key={i}
                className="star"
                style={
                  {
                    left: `${s.left}%`,
                    top: `${(s.top % 60)}%`,
                    '--dur': `${3 + (i % 5)}s`,
                    '--delay': `${-((i * 0.7) % 4)}s`,
                    opacity: 0.6,
                  } as CSSProperties
                }
              />
            ))}
            <div className="contrail" style={{ top: '22%', '--dur': '19s', '--delay': '-4s' } as CSSProperties} />
            <div className="contrail" style={{ top: '54%', '--dur': '26s', '--delay': '-15s', opacity: 0.7 } as CSSProperties} />
          </>
        )}
      </div>

      {/* Interactive spotlight that follows the pointer (vars set by Portfolio) */}
      <div className="ambient-spotlight" />
      {/* Film grain over everything */}
      <div className="grain absolute inset-0" />
    </div>
  )
}
