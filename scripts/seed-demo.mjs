#!/usr/bin/env node
/**
 * Seed the gallery with demo photos so the site can be previewed without real
 * photos. Renders the placeholder artwork below into JPEGs, uploads originals
 * to the private R2 bucket and responsive derivatives to the public bucket,
 * and inserts rows into Postgres (Neon).
 *
 *   npm run seed:demo
 *
 * Demo rows are flagged with is_demo = true and regenerated on every run.
 * Real photos uploaded through the admin are never touched.
 */
import crypto from 'node:crypto'
import sharp from 'sharp'
import { DeleteObjectsCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { neon } from '@neondatabase/serverless'

// ---------------------------------------------------------------------------
// Placeholder artwork generators (1200x900 scene, cropped by preserveAspectRatio)
// ---------------------------------------------------------------------------

const DOC = (w, h, inner) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1200 900" preserveAspectRatio="xMidYMid slice">${inner}</svg>`

function vignetteDefs() {
  return `<radialGradient id="vig" cx=".5" cy=".45" r=".78"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient>`
}

function hills(palette) {
  const [a, b, c] = palette
  return `
    <path d="M0 610 C 170 545, 330 585, 520 612 C 720 640, 900 560, 1200 600 L1200 900 L0 900 Z" fill="${a}" opacity=".55"/>
    <path d="M0 700 C 220 650, 410 712, 640 688 C 860 664, 1040 706, 1200 674 L1200 900 L0 900 Z" fill="${b}" opacity=".8"/>
    <path d="M0 792 C 260 758, 520 812, 780 788 C 980 770, 1100 792, 1200 782 L1200 900 L0 900 Z" fill="${c}"/>
  `
}

function songbird(p) {
  const { color, dark, highlight, ink, belly = null, crest = false, beakScale = 1, x, y, s, rot } = p
  return `
  <g transform="translate(${x} ${y}) rotate(${rot || 0}) scale(${s})">
    <path d="M -270 108 C -140 82, 40 76, 300 100" stroke="${ink}" stroke-width="11" stroke-linecap="round" fill="none" opacity=".9"/>
    <path d="M 150 92 C 190 70, 220 58, 262 46" stroke="${ink}" stroke-width="7" stroke-linecap="round" fill="none" opacity=".85"/>
    <path d="M 58 22 L 196 94 L 176 120 L 32 54 Z" fill="${dark}"/>
    <ellipse cx="0" cy="0" rx="88" ry="62" transform="rotate(-16)" fill="${color}"/>
    ${belly ? `<ellipse cx="-26" cy="20" rx="46" ry="31" transform="rotate(-12)" fill="${belly}" opacity=".9"/>` : ''}
    <circle cx="-74" cy="-56" r="43" fill="${color}"/>
    ${crest ? `<path d="M -96 -82 C -92 -128, -56 -140, -32 -116 C -54 -110, -68 -90, -72 -70 Z" fill="${color}"/>` : ''}
    <path d="M -112 -60 L ${-112 - 48 * beakScale} -48 L -112 -36 Z" fill="${ink}"/>
    <path d="M -8 -12 C 20 2, 40 22, 54 46" stroke="${highlight}" stroke-width="7" stroke-linecap="round" fill="none" opacity=".45"/>
    <path d="M 14 -20 C 44 -2, 64 20, 80 46" stroke="${dark}" stroke-width="11" stroke-linecap="round" fill="none" opacity=".6"/>
    <circle cx="-86" cy="-62" r="6.5" fill="#0b0d16"/>
    <circle cx="-88" cy="-64" r="2.2" fill="#fff" opacity=".85"/>
  </g>`
}

function heron(p) {
  const { color, dark, highlight, ink, x, y, s, rot } = p
  return `
  <g transform="translate(${x} ${y}) rotate(${rot || 0}) scale(${s})" fill="none">
    <path d="M -14 52 L -22 250" stroke="${ink}" stroke-width="9" stroke-linecap="round"/>
    <path d="M 26 58 L 40 250" stroke="${ink}" stroke-width="9" stroke-linecap="round"/>
    <path d="M -22 250 L -58 262" stroke="${ink}" stroke-width="7" stroke-linecap="round"/>
    <path d="M 40 250 L 70 264" stroke="${ink}" stroke-width="7" stroke-linecap="round"/>
    <path d="M 58 16 L 214 82 L 188 116 L 26 56 Z" fill="${dark}"/>
    <ellipse cx="0" cy="0" rx="122" ry="76" transform="rotate(-8)" fill="${color}"/>
    <path d="M -58 -18 C -116 -72, -44 -112, -90 -174" stroke="${color}" stroke-width="36" stroke-linecap="round"/>
    <circle cx="-96" cy="-186" r="27" fill="${color}"/>
    <path d="M -116 -194 L -218 -170 L -116 -172 Z" fill="${ink}"/>
    <path d="M -74 -28 C -22 2, 30 32, 84 50" stroke="${highlight}" stroke-width="8" stroke-linecap="round" opacity=".4"/>
    <path d="M -50 -52 C 0 -34, 40 0, 74 26" stroke="${dark}" stroke-width="14" stroke-linecap="round" opacity=".55"/>
    <circle cx="-106" cy="-192" r="5" fill="#0b0d16"/>
  </g>`
}

function reeds(color) {
  const stalks = [
    [70, 900, 96, 640, 10],
    [130, 900, 150, 700, 7],
    [1160, 900, 1120, 620, 10],
    [1090, 900, 1070, 720, 7],
    [1010, 900, 1030, 760, 6],
  ]
  return `<g stroke="${color}" stroke-linecap="round" opacity=".8">
    ${stalks
      .map(
        ([x1, y1, x2, y2, w]) =>
          `<path d="M ${x1} ${y1} Q ${(x1 + x2) / 2 + 18} ${(y1 + y2) / 2} ${x2} ${y2}" stroke-width="${w}" fill="none"/>`
      )
      .join('')}
  </g>`
}

function birdScene(o) {
  const { sky, sun, sunColor, birds, hillPalette, reedsColor = null, w = 1200, h = 900, grain = true } = o
  return DOC(
    w,
    h,
    `
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${sky[0]}"/><stop offset=".55" stop-color="${sky[1]}"/><stop offset="1" stop-color="${sky[2]}"/>
      </linearGradient>
      <radialGradient id="sunGlow">
        <stop offset="0" stop-color="${sunColor}" stop-opacity=".85"/>
        <stop offset="1" stop-color="${sunColor}" stop-opacity="0"/>
      </radialGradient>
      ${vignetteDefs()}
    </defs>
    <rect width="1200" height="900" fill="url(#sky)"/>
    <circle cx="${sun.x}" cy="${sun.y}" r="${sun.r * 2.7}" fill="url(#sunGlow)"/>
    <circle cx="${sun.x}" cy="${sun.y}" r="${sun.r}" fill="${sunColor}" opacity=".92"/>
    <g opacity=".5" fill="#fff">
      <ellipse cx="230" cy="190" rx="150" ry="10" opacity=".16"/>
      <ellipse cx="920" cy="250" rx="180" ry="12" opacity=".13"/>
      <ellipse cx="700" cy="130" rx="120" ry="7" opacity=".12"/>
    </g>
    ${hills(hillPalette)}
    ${reedsColor ? reeds(reedsColor) : ''}
    ${birds}
    ${grain ? '<rect width="1200" height="900" fill="url(#vig)"/>' : ''}
    `
  )
}

function fishScene(o) {
  const { water, fish, w = 1200, h = 900, seabed = '#031015' } = o
  const { color, dark, highlight, stripe, x, y, s, flip = false } = fish
  const bubbles = [
    [310, 220, 12],
    [350, 150, 7],
    [860, 300, 10],
    [900, 210, 6],
    [790, 520, 8],
    [240, 430, 6],
    [930, 560, 12],
    [180, 640, 5],
  ]
  const fishGroup = (opts) => `
  <g transform="translate(${opts.x} ${opts.y}) rotate(${opts.rot || 0}) scale(${opts.s})" opacity="${opts.opacity ?? 1}">
    <path d="M -6 0 L 82 -60 L 66 0 L 82 60 Z" fill="${opts.dark}"/>
    <path d="M -88 -46 L -30 -118 L 26 -50 Z" fill="${opts.dark}"/>
    <path d="M -74 42 L -14 88 L 20 46 Z" fill="${opts.dark}"/>
    <path d="M 0 0 C -34 -70, -176 -64, -238 0 C -176 64, -34 70, 0 0 Z" fill="${opts.color}"/>
    <path d="M -4 52 C -58 44, -120 26, -162 -4 C -120 12, -58 22, -8 26 Z" fill="${opts.dark}" opacity=".55"/>
    ${opts.stripe ? `<path d="M -226 -4 C -160 -20, -70 -18, -6 -4" stroke="${opts.stripe}" stroke-width="14" stroke-linecap="round" fill="none" opacity=".6"/>` : ''}
    <path d="M -170 -38 C -146 -16, -146 18, -170 38" stroke="${opts.dark}" stroke-width="6" fill="none" opacity=".5"/>
    <path d="M -240 2 C -220 8, -200 10, -182 4" stroke="${opts.dark}" stroke-width="5" fill="none" opacity=".7"/>
    <path d="M -90 -14 C -40 -8, 0 6, 44 26" stroke="${highlight}" stroke-width="6" stroke-linecap="round" fill="none" opacity=".4"/>
    <circle cx="-190" cy="-14" r="10" fill="#f4f1e8"/>
    <circle cx="-192" cy="-14" r="5" fill="#07101a"/>
  </g>`

  return DOC(
    w,
    h,
    `
    <defs>
      <linearGradient id="water" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${water[0]}"/><stop offset=".5" stop-color="${water[1]}"/><stop offset="1" stop-color="${water[2]}"/>
      </linearGradient>
      <radialGradient id="topGlow">
        <stop offset="0" stop-color="${water[0]}" stop-opacity=".0"/>
        <stop offset="1" stop-color="#bff7ff" stop-opacity=".22"/>
      </radialGradient>
      ${vignetteDefs()}
    </defs>
    <rect width="1200" height="900" fill="url(#water)"/>
    <g opacity=".14" fill="#d8fbff">
      <polygon points="260,0 390,0 150,900 10,900"/>
      <polygon points="560,0 640,0 470,900 360,900"/>
      <polygon points="860,0 960,0 830,900 700,900"/>
    </g>
    <rect width="1200" height="900" fill="url(#topGlow)"/>
    <g fill="none" stroke="#d9fbff">
      ${bubbles.map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}" stroke-width="2" opacity="${0.2 + (r % 5) * 0.05}"/>`).join('')}
    </g>
    ${fishGroup({ x: x + 250, y: y - 210, s: s * 0.42, color: dark, dark, highlight, stripe: null, opacity: 0.22 })}
    ${fishGroup({ x: x + 70, y: y + 40, s: s * 0.5, color: dark, dark, highlight, stripe: null, opacity: 0.25 })}
    <g transform="${flip ? `translate(1200 0) scale(-1 1)` : ''}">${fishGroup({ x, y, s, color, dark, highlight, stripe, rot: -6 })}</g>
    <path d="M0 780 C 200 740, 420 800, 650 770 C 860 742, 1040 790, 1200 756 L1200 900 L0 900 Z" fill="${seabed}" opacity=".85"/>
    <g stroke="${seabed}" stroke-width="9" stroke-linecap="round" fill="none" opacity=".9">
      <path d="M 120 900 C 100 840, 140 800, 118 760"/>
      <path d="M 170 900 C 176 850, 150 820, 178 786"/>
      <path d="M 1060 900 C 1080 840, 1040 800, 1066 766"/>
      <path d="M 1010 900 C 1000 856, 1030 826, 1004 800"/>
    </g>
    <rect width="1200" height="900" fill="url(#vig)"/>
    `
  )
}

function planeScene(o) {
  const { sky, sunColor, ink, accent, x, y, s, rot, w = 1200, h = 900, contrail = true, horizon = true } = o
  return DOC(
    w,
    h,
    `
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${sky[0]}"/><stop offset=".58" stop-color="${sky[1]}"/><stop offset="1" stop-color="${sky[2]}"/>
      </linearGradient>
      <radialGradient id="sunGlow">
        <stop offset="0" stop-color="${sunColor}" stop-opacity=".85"/>
        <stop offset="1" stop-color="${sunColor}" stop-opacity="0"/>
      </radialGradient>
      ${vignetteDefs()}
    </defs>
    <rect width="1200" height="900" fill="url(#sky)"/>
    <g fill="#fff">
      <circle cx="140" cy="110" r="2" opacity=".7"/><circle cx="320" cy="70" r="1.6" opacity=".5"/>
      <circle cx="1040" cy="90" r="2.2" opacity=".7"/><circle cx="910" cy="190" r="1.5" opacity=".45"/>
      <circle cx="240" cy="250" r="1.4" opacity=".4"/><circle cx="760" cy="70" r="1.8" opacity=".5"/>
      <circle cx="500" cy="140" r="1.4" opacity=".45"/><circle cx="1120" cy="240" r="1.5" opacity=".4"/>
    </g>
    <circle cx="880" cy="700" r="240" fill="url(#sunGlow)"/>
    <circle cx="880" cy="700" r="92" fill="${sunColor}" opacity=".95"/>
    <g opacity=".24" fill="#fff">
      <ellipse cx="300" cy="640" rx="240" ry="16"/>
      <ellipse cx="760" cy="590" rx="180" ry="12"/>
      <ellipse cx="1020" cy="650" rx="220" ry="14"/>
    </g>
    ${
      horizon
        ? `
      <rect x="0" y="756" width="1200" height="144" fill="${ink}" opacity=".92"/>
      <g fill="${accent}" opacity=".85">
        <circle cx="120" cy="790" r="3"/><circle cx="210" cy="790" r="3"/><circle cx="300" cy="790" r="3"/>
        <circle cx="390" cy="790" r="3"/><circle cx="480" cy="790" r="3"/><circle cx="570" cy="790" r="3"/>
        <circle cx="660" cy="790" r="3"/><circle cx="750" cy="790" r="3"/><circle cx="840" cy="790" r="3"/>
        <circle cx="930" cy="790" r="3"/><circle cx="1020" cy="790" r="3"/><circle cx="1110" cy="790" r="3"/>
      </g>
      <path d="M 70 900 L 560 756 L 640 756 L 150 900 Z" fill="#fff" opacity=".06"/>
      <path d="M 1130 900 L 640 756 L 560 756 L 1050 900 Z" fill="#fff" opacity=".06"/>
      <g transform="translate(1004 640)" fill="${ink}">
        <rect x="-12" y="0" width="24" height="118"/>
        <rect x="-34" y="18" width="68" height="22" rx="4"/>
        <rect x="-22" y="-10" width="44" height="16" rx="4"/>
        <circle cx="0" cy="-16" r="5" fill="#ffd9a0"/>
      </g>`
        : ''
    }
    <g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">
      ${
        contrail
          ? `<path d="M -236 -6 L -900 26" stroke="#ffffff" stroke-width="26" stroke-linecap="round" opacity=".14"/>
             <path d="M -236 -2 L -900 10" stroke="#ffffff" stroke-width="10" stroke-linecap="round" opacity=".22"/>`
          : ''
      }
      <path d="M 0 0 C -40 -24, -120 -30, -214 -24 L -214 24 C -120 30, -40 24, 0 0 Z" fill="${ink}"/>
      <path d="M -180 -14 L -240 -84 L -196 -84 L -132 -20 Z" fill="${ink}"/>
      <path d="M -182 14 L -244 58 L -206 58 L -132 18 Z" fill="${ink}"/>
      <path d="M -46 -18 L 26 -152 L 84 -152 L 50 -14 Z" fill="${ink}"/>
      <path d="M -46 18 L 26 152 L 84 152 L 50 14 Z" fill="${ink}"/>
      <rect x="-8" y="-116" width="56" height="22" rx="11" fill="${ink}"/>
      <rect x="-8" y="94" width="56" height="22" rx="11" fill="${ink}"/>
      <path d="M 0 0 C 60 -18, 120 -22, 192 -10 C 226 -4, 250 6, 262 16 C 220 24, 160 30, 100 26 C 60 24, 22 14, 0 0 Z" fill="${ink}"/>
      <path d="M 254 14 C 266 16, 272 18, 262 20 C 250 18, 246 16, 254 14 Z" fill="${accent}" opacity=".9"/>
      <g fill="${accent}" opacity=".55">
        <circle cx="196" cy="6" r="3"/><circle cx="176" cy="4" r="3"/><circle cx="156" cy="2" r="3"/>
        <circle cx="136" cy="0" r="3"/><circle cx="116" cy="-1" r="3"/><circle cx="96" cy="-2" r="3"/>
        <circle cx="76" cy="-2" r="3"/>
      </g>
      <path d="M -212 -2 L -118 -2" stroke="${accent}" stroke-width="5" stroke-linecap="round" opacity=".75"/>
    </g>
    <rect width="1200" height="900" fill="url(#vig)"/>
    `
  )
}

// ---------------------------------------------------------------------------
// Demo catalogue
// ---------------------------------------------------------------------------

const SONG = {
  ink: '#0d0c17',
  cardinal: { color: '#d63a3f', dark: '#8f1f2b', highlight: '#ffb199', ink: '#160b12', belly: '#e86a52', crest: true, beakScale: 1.15 },
  bluejay: { color: '#3f74dd', dark: '#1f3d8f', highlight: '#b9d6ff', ink: '#0c1224', belly: '#e9edf5', crest: true, beakScale: 1.25 },
  chickadee: { color: '#3b3f4c', dark: '#1a1c24', highlight: '#d8d2c4', ink: '#0b0c12', belly: '#e8dcc6', beakScale: 0.8 },
  waxwing: { color: '#b97f5c', dark: '#7a4a36', highlight: '#ffe3a8', ink: '#1a1012', belly: '#e8c98f', crest: true, beakScale: 0.75 },
  kingfisher: { color: '#2a9d9a', dark: '#135b66', highlight: '#c6f3ef', ink: '#0a1114', belly: '#e9e4d8', crest: true, beakScale: 1.7 },
}

const images = [
  // ------------------------------- BIRDING --------------------------------
  {
    filename: 'demo-northern-cardinal-1.svg',
    svg: birdScene({
      sky: ['#241029', '#7a2748', '#f09a63'],
      sun: { x: 820, y: 520, r: 120 },
      sunColor: '#ffd9a3',
      hillPalette: ['#3a1730', '#241026', '#150a1b'],
      birds: songbird({ ...SONG.cardinal, x: 540, y: 440, s: 1.55, rot: -5 }),
      w: 1000,
      h: 1250,
    }),
  },
  {
    filename: 'demo-northern-cardinal-2.svg',
    svg: birdScene({
      sky: ['#1c2140', '#6b3f63', '#f2b27c'],
      sun: { x: 360, y: 470, r: 104 },
      sunColor: '#ffe3ba',
      hillPalette: ['#2c2442', '#1c1a33', '#101021'],
      birds: songbird({ ...SONG.cardinal, x: 720, y: 420, s: 1.75, rot: 4 }),
      reedsColor: '#0f0d1c',
      w: 1350,
      h: 1000,
    }),
  },
  {
    filename: 'demo-blue-jay-1.svg',
    svg: birdScene({
      sky: ['#0d2138', '#2e5e8c', '#a9d0e8'],
      sun: { x: 860, y: 430, r: 96 },
      sunColor: '#eef6ff',
      hillPalette: ['#1b3a56', '#12283e', '#0a1828'],
      birds: songbird({ ...SONG.bluejay, x: 500, y: 450, s: 1.6, rot: -4 }),
      reedsColor: '#081422',
      w: 1000,
      h: 1250,
    }),
  },
  {
    filename: 'demo-great-blue-heron-1.svg',
    svg: birdScene({
      sky: ['#0e2029', '#36615f', '#d8c7a0'],
      sun: { x: 300, y: 380, r: 110 },
      sunColor: '#fff0cd',
      hillPalette: ['#274b4d', '#183337', '#0d1f24'],
      birds: heron({ color: '#7d8fa8', dark: '#3d4f66', highlight: '#d9e4f0', ink: '#0c141c', x: 700, y: 520, s: 1.45, rot: 0 }),
      reedsColor: '#0b1a1e',
      w: 1200,
      h: 1200,
    }),
  },
  {
    filename: 'demo-great-blue-heron-2.svg',
    svg: birdScene({
      sky: ['#172a3a', '#557a86', '#e8c9a0'],
      sun: { x: 900, y: 360, r: 88 },
      sunColor: '#ffe9c4',
      hillPalette: ['#335566', '#1f3a4a', '#10222c'],
      birds: heron({ color: '#93a4ba', dark: '#4a5d75', highlight: '#eef3f8', ink: '#0c141c', x: 470, y: 490, s: 1.55, rot: 0 }),
      reedsColor: '#0c1c24',
      w: 1350,
      h: 1000,
    }),
  },
  {
    filename: 'demo-belted-kingfisher-1.svg',
    svg: birdScene({
      sky: ['#082228', '#196269', '#f0b17a'],
      sun: { x: 840, y: 560, r: 98 },
      sunColor: '#ffe0b8',
      hillPalette: ['#134448', '#0c2c31', '#071a1d'],
      birds: songbird({ ...SONG.kingfisher, x: 500, y: 430, s: 1.65, rot: -7 }),
      reedsColor: '#061519',
      w: 1000,
      h: 1250,
    }),
  },
  {
    filename: 'demo-black-capped-chickadee-1.svg',
    svg: birdScene({
      sky: ['#141c32', '#4f6390', '#e9d8c6'],
      sun: { x: 320, y: 360, r: 92 },
      sunColor: '#fff4e6',
      hillPalette: ['#334468', '#222f4d', '#131c30'],
      birds: songbird({ ...SONG.chickadee, x: 720, y: 460, s: 1.85, rot: 6 }),
      w: 1000,
      h: 1250,
    }),
  },
  {
    filename: 'demo-cedar-waxwing-1.svg',
    svg: birdScene({
      sky: ['#2b1a28', '#8f4f45', '#f2c47c'],
      sun: { x: 280, y: 420, r: 110 },
      sunColor: '#ffe9b8',
      hillPalette: ['#59303a', '#3a1f2a', '#22121b'],
      birds: songbird({ ...SONG.waxwing, x: 720, y: 440, s: 1.7, rot: -3 }),
      reedsColor: '#170d13',
      w: 1350,
      h: 1000,
    }),
  },

  // ------------------------------- FISHING --------------------------------
  {
    filename: 'demo-largemouth-bass-1.svg',
    svg: fishScene({
      water: ['#0c4a3e', '#0a3a34', '#04191d'],
      fish: { color: '#7f9a4e', dark: '#41552c', highlight: '#d7e7a8', stripe: '#2e3b1c', x: 560, y: 430, s: 1.75 },
      w: 1000,
      h: 1250,
    }),
  },
  {
    filename: 'demo-largemouth-bass-2.svg',
    svg: fishScene({
      water: ['#1b5a48', '#0d3d3a', '#05181f'],
      fish: { color: '#8aa35a', dark: '#485b2f', highlight: '#e2edbb', stripe: '#2c3a1d', x: 610, y: 400, s: 1.6, flip: true },
      w: 1350,
      h: 1000,
    }),
  },
  {
    filename: 'demo-rainbow-trout-1.svg',
    svg: fishScene({
      water: ['#0d5b78', '#083f5e', '#04182e'],
      fish: { color: '#b6cdd6', dark: '#5b7f92', highlight: '#ffffff', stripe: '#e9849d', x: 590, y: 440, s: 1.7 },
      w: 1000,
      h: 1250,
    }),
  },
  {
    filename: 'demo-northern-pike-1.svg',
    svg: fishScene({
      water: ['#1f5a35', '#123a26', '#06170f'],
      fish: { color: '#6c9548', dark: '#355229', highlight: '#d6eaa9', stripe: '#c9d47a', x: 600, y: 430, s: 1.6 },
      w: 1350,
      h: 1000,
    }),
  },
  {
    filename: 'demo-bluegill-1.svg',
    svg: fishScene({
      water: ['#1f7f9c', '#0c4f6b', '#041e2d'],
      fish: { color: '#5c9fb5', dark: '#2c5b73', highlight: '#ffe8a3', stripe: '#203c4c', x: 600, y: 450, s: 1.75 },
      w: 1200,
      h: 1200,
    }),
  },
  {
    filename: 'demo-smallmouth-bass-1.svg',
    svg: fishScene({
      water: ['#5a4a2a', '#3a2e1a', '#171008'],
      fish: { color: '#a8814a', dark: '#5c4525', highlight: '#f0d6a3', stripe: '#4a351b', x: 570, y: 430, s: 1.7 },
      w: 1000,
      h: 1250,
    }),
  },

  // ----------------------------- PLANESPOTTING ----------------------------
  {
    filename: 'demo-boeing-737-800-1.svg',
    svg: planeScene({
      sky: ['#0e1230', '#3f3d7a', '#f08f70'],
      sunColor: '#ffd2a6',
      ink: '#0b0e1d',
      accent: '#ffd08a',
      x: 560,
      y: 360,
      s: 1.45,
      rot: -12,
      w: 1350,
      h: 1000,
    }),
  },
  {
    filename: 'demo-boeing-737-800-2.svg',
    svg: planeScene({
      sky: ['#0a1030', '#24306a', '#7f8ee0'],
      sunColor: '#c7d5ff',
      ink: '#070a18',
      accent: '#a7c4ff',
      x: 620,
      y: 340,
      s: 1.6,
      rot: 10,
      w: 1000,
      h: 1250,
    }),
  },
  {
    filename: 'demo-airbus-a220-300-1.svg',
    svg: planeScene({
      sky: ['#050817', '#141f4a', '#4a68c4'],
      sunColor: '#8fb0ff',
      ink: '#04060f',
      accent: '#9fb8ff',
      x: 600,
      y: 380,
      s: 1.5,
      rot: -18,
      w: 1200,
      h: 1200,
    }),
  },
  {
    filename: 'demo-airbus-a321neo-1.svg',
    svg: planeScene({
      sky: ['#2a1a2e', '#8a4a5e', '#f7b267'],
      sunColor: '#ffe0a3',
      ink: '#1a0f18',
      accent: '#ffd28a',
      x: 540,
      y: 390,
      s: 1.55,
      rot: 8,
      w: 1350,
      h: 1000,
    }),
  },
  {
    filename: 'demo-dash-8-400-1.svg',
    svg: planeScene({
      sky: ['#10122e', '#3d2f6b', '#c59bd6'],
      sunColor: '#f0d4ff',
      ink: '#0a0b1c',
      accent: '#e2b8ff',
      x: 640,
      y: 360,
      s: 1.4,
      rot: -9,
      w: 1000,
      h: 1250,
    }),
  },
  {
    filename: 'demo-dash-8-400-2.svg',
    svg: planeScene({
      sky: ['#1a1838', '#5a3f78', '#f0a78f'],
      sunColor: '#ffd7c4',
      ink: '#0d0b1e',
      accent: '#ffc0d8',
      x: 520,
      y: 400,
      s: 1.65,
      rot: 14,
      w: 1350,
      h: 1000,
    }),
  },
]

const artByFilename = new Map(images.map((image) => [image.filename, image.svg]))

const camera = {
  a1: { make: 'Sony', model: 'α1', lens: 'FE 600mm F4 GM OSS' },
  a1tele: { make: 'Sony', model: 'α1', lens: 'FE 200-600mm F5.6-6.3 G OSS' },
  a7iv: { make: 'Sony', model: 'α7 IV', lens: 'FE 24-70mm F2.8 GM II' },
  a7rv: { make: 'Sony', model: 'α7R V', lens: 'FE 100-400mm F4.5-5.6 GM OSS' },
}

const photos = [
  // Birding — 6 species, 8 frames
  {
    id: 'demo-northern-cardinal-1',
    category: 'birding',
    species: 'Northern Cardinal',
    scientificName: 'Cardinalis cardinalis',
    dateCaptured: '2024-05-12',
    uploadedAt: '2026-11-02T14:10:00.000Z',
    filename: 'demo-northern-cardinal-1.svg',
    camera: { ...camera.a1, focalLength: '600mm', aperture: 'f/4.0', shutterSpeed: '1/2000s', iso: 640 },
  },
  {
    id: 'demo-northern-cardinal-2',
    category: 'birding',
    species: 'Northern Cardinal',
    scientificName: 'Cardinalis cardinalis',
    dateCaptured: '2025-03-02',
    uploadedAt: '2026-11-02T14:12:00.000Z',
    filename: 'demo-northern-cardinal-2.svg',
    camera: { ...camera.a1tele, focalLength: '600mm', aperture: 'f/6.3', shutterSpeed: '1/1600s', iso: 1250 },
  },
  {
    id: 'demo-blue-jay-1',
    category: 'birding',
    species: 'Blue Jay',
    scientificName: 'Cyanocitta cristata',
    dateCaptured: '2024-06-08',
    uploadedAt: '2026-11-03T12:00:00.000Z',
    filename: 'demo-blue-jay-1.svg',
    camera: { ...camera.a1tele, focalLength: '486mm', aperture: 'f/6.3', shutterSpeed: '1/1250s', iso: 800 },
  },
  {
    id: 'demo-great-blue-heron-1',
    category: 'birding',
    species: 'Great Blue Heron',
    scientificName: 'Ardea herodias',
    dateCaptured: '2024-08-19',
    uploadedAt: '2026-11-04T10:30:00.000Z',
    filename: 'demo-great-blue-heron-1.svg',
    camera: { ...camera.a1tele, focalLength: '400mm', aperture: 'f/5.6', shutterSpeed: '1/800s', iso: 400 },
  },
  {
    id: 'demo-great-blue-heron-2',
    category: 'birding',
    species: 'Great Blue Heron',
    scientificName: 'Ardea herodias',
    dateCaptured: '2025-06-21',
    uploadedAt: '2026-11-04T10:32:00.000Z',
    filename: 'demo-great-blue-heron-2.svg',
    camera: { ...camera.a1, focalLength: '600mm', aperture: 'f/4.5', shutterSpeed: '1/1600s', iso: 500 },
  },
  {
    id: 'demo-belted-kingfisher-1',
    category: 'birding',
    species: 'Belted Kingfisher',
    scientificName: 'Megaceryle alcyon',
    dateCaptured: '2025-09-14',
    uploadedAt: '2026-11-05T16:45:00.000Z',
    filename: 'demo-belted-kingfisher-1.svg',
    camera: { ...camera.a1, focalLength: '600mm', aperture: 'f/4.0', shutterSpeed: '1/2500s', iso: 1000 },
  },
  {
    id: 'demo-cedar-waxwing-1',
    category: 'birding',
    species: 'Cedar Waxwing',
    scientificName: 'Bombycilla cedrorum',
    dateCaptured: '2025-10-05',
    uploadedAt: '2026-11-06T13:20:00.000Z',
    filename: 'demo-cedar-waxwing-1.svg',
    camera: { ...camera.a1tele, focalLength: '600mm', aperture: 'f/6.3', shutterSpeed: '1/1000s', iso: 640 },
  },
  {
    id: 'demo-black-capped-chickadee-1',
    category: 'birding',
    species: 'Black-capped Chickadee',
    scientificName: 'Poecile atricapillus',
    dateCaptured: '2026-01-17',
    uploadedAt: '2026-11-07T09:05:00.000Z',
    filename: 'demo-black-capped-chickadee-1.svg',
    camera: { ...camera.a1tele, focalLength: '600mm', aperture: 'f/6.3', shutterSpeed: '1/1600s', iso: 1600 },
  },

  // Fishing — 5 species, 6 frames
  {
    id: 'demo-largemouth-bass-1',
    category: 'fishing',
    species: 'Largemouth Bass',
    scientificName: 'Micropterus salmoides',
    dateCaptured: '2024-07-04',
    uploadedAt: '2026-11-08T11:00:00.000Z',
    filename: 'demo-largemouth-bass-1.svg',
    camera: { ...camera.a7iv, focalLength: '35mm', aperture: 'f/4.0', shutterSpeed: '1/500s', iso: 200 },
  },
  {
    id: 'demo-largemouth-bass-2',
    category: 'fishing',
    species: 'Largemouth Bass',
    scientificName: 'Micropterus salmoides',
    dateCaptured: '2025-08-30',
    uploadedAt: '2026-11-08T11:05:00.000Z',
    filename: 'demo-largemouth-bass-2.svg',
    camera: { ...camera.a7iv, focalLength: '48mm', aperture: 'f/5.6', shutterSpeed: '1/640s', iso: 400 },
  },
  {
    id: 'demo-rainbow-trout-1',
    category: 'fishing',
    species: 'Rainbow Trout',
    scientificName: 'Oncorhynchus mykiss',
    dateCaptured: '2025-05-18',
    uploadedAt: '2026-11-09T15:30:00.000Z',
    filename: 'demo-rainbow-trout-1.svg',
    camera: { ...camera.a7iv, focalLength: '50mm', aperture: 'f/5.6', shutterSpeed: '1/800s', iso: 320 },
  },
  {
    id: 'demo-northern-pike-1',
    category: 'fishing',
    species: 'Northern Pike',
    scientificName: 'Esox lucius',
    dateCaptured: '2025-06-29',
    uploadedAt: '2026-11-10T08:40:00.000Z',
    filename: 'demo-northern-pike-1.svg',
    camera: { ...camera.a7iv, focalLength: '28mm', aperture: 'f/4.5', shutterSpeed: '1/500s', iso: 250 },
  },
  {
    id: 'demo-bluegill-1',
    category: 'fishing',
    species: 'Bluegill',
    scientificName: 'Lepomis macrochirus',
    dateCaptured: '2024-08-11',
    uploadedAt: '2026-11-10T09:00:00.000Z',
    filename: 'demo-bluegill-1.svg',
    camera: { ...camera.a7iv, focalLength: '70mm', aperture: 'f/4.0', shutterSpeed: '1/400s', iso: 200 },
  },
  {
    id: 'demo-smallmouth-bass-1',
    category: 'fishing',
    species: 'Smallmouth Bass',
    scientificName: 'Micropterus dolomieu',
    dateCaptured: '2026-06-14',
    uploadedAt: '2026-11-11T18:15:00.000Z',
    filename: 'demo-smallmouth-bass-1.svg',
    camera: { ...camera.a7iv, focalLength: '42mm', aperture: 'f/5.0', shutterSpeed: '1/640s', iso: 400 },
  },

  // Planespotting — 4 species, 6 frames
  {
    id: 'demo-boeing-737-800-1',
    category: 'planespotting',
    species: 'Boeing 737-800',
    scientificName: 'C-GKWL',
    dateCaptured: '2025-11-08',
    uploadedAt: '2026-11-12T20:00:00.000Z',
    filename: 'demo-boeing-737-800-1.svg',
    camera: { ...camera.a7rv, focalLength: '400mm', aperture: 'f/5.6', shutterSpeed: '1/1600s', iso: 800 },
  },
  {
    id: 'demo-boeing-737-800-2',
    category: 'planespotting',
    species: 'Boeing 737-800',
    scientificName: 'C-GKWL',
    dateCaptured: '2026-02-21',
    uploadedAt: '2026-11-12T20:05:00.000Z',
    filename: 'demo-boeing-737-800-2.svg',
    camera: { ...camera.a7rv, focalLength: '320mm', aperture: 'f/5.6', shutterSpeed: '1/1250s', iso: 1000 },
  },
  {
    id: 'demo-airbus-a220-300-1',
    category: 'planespotting',
    species: 'Airbus A220-300',
    scientificName: 'C-FRQN',
    dateCaptured: '2025-07-19',
    uploadedAt: '2026-11-13T21:10:00.000Z',
    filename: 'demo-airbus-a220-300-1.svg',
    camera: { ...camera.a7rv, focalLength: '280mm', aperture: 'f/5.0', shutterSpeed: '1/1000s', iso: 1600 },
  },
  {
    id: 'demo-airbus-a321neo-1',
    category: 'planespotting',
    species: 'Airbus A321neo',
    scientificName: 'C-GJWO',
    dateCaptured: '2026-04-26',
    uploadedAt: '2026-11-14T19:30:00.000Z',
    filename: 'demo-airbus-a321neo-1.svg',
    camera: { ...camera.a7rv, focalLength: '400mm', aperture: 'f/6.3', shutterSpeed: '1/1600s', iso: 500 },
  },
  {
    id: 'demo-dash-8-400-1',
    category: 'planespotting',
    species: 'De Havilland Dash 8-400',
    scientificName: 'C-GKQA',
    dateCaptured: '2026-08-22',
    uploadedAt: '2026-11-15T17:45:00.000Z',
    filename: 'demo-dash-8-400-1.svg',
    camera: { ...camera.a7rv, focalLength: '360mm', aperture: 'f/5.6', shutterSpeed: '1/1250s', iso: 640 },
  },
  {
    id: 'demo-dash-8-400-2',
    category: 'planespotting',
    species: 'De Havilland Dash 8-400',
    scientificName: 'C-GKQA',
    dateCaptured: '2026-11-15',
    uploadedAt: '2026-11-15T18:00:00.000Z',
    filename: 'demo-dash-8-400-2.svg',
    camera: { ...camera.a7rv, focalLength: '400mm', aperture: 'f/5.6', shutterSpeed: '1/1600s', iso: 500 },
  },
]

// General locations (and airlines for planespotting) for the demo plates
const demoLocations = {
  'demo-northern-cardinal-1': 'High Park, Toronto',
  'demo-northern-cardinal-2': 'High Park, Toronto',
  'demo-blue-jay-1': 'Tommy Thompson Park, Toronto',
  'demo-great-blue-heron-1': 'Humber Bay, Toronto',
  'demo-great-blue-heron-2': 'Tommy Thompson Park, Toronto',
  'demo-belted-kingfisher-1': 'Rouge National Urban Park, Toronto',
  'demo-cedar-waxwing-1': 'Lynde Shores, Whitby',
  'demo-black-capped-chickadee-1': 'Cootes Paradise, Hamilton',
  'demo-largemouth-bass-1': 'Lake Simcoe, ON',
  'demo-largemouth-bass-2': 'Rice Lake, ON',
  'demo-rainbow-trout-1': 'Grand River, ON',
  'demo-northern-pike-1': 'Lake Scugog, ON',
  'demo-bluegill-1': 'Lake St. Clair, ON',
  'demo-smallmouth-bass-1': 'Kawartha Lakes, ON',
  'demo-boeing-737-800-1': 'Toronto Pearson (YYZ)',
  'demo-boeing-737-800-2': 'Toronto Pearson (YYZ)',
  'demo-airbus-a220-300-1': 'Toronto Pearson (YYZ)',
  'demo-airbus-a321neo-1': 'Toronto Pearson (YYZ)',
  'demo-dash-8-400-1': 'Billy Bishop (YTZ)',
  'demo-dash-8-400-2': 'Billy Bishop (YTZ)',
}

const demoAirlines = {
  'demo-boeing-737-800-1': 'WestJet',
  'demo-boeing-737-800-2': 'WestJet',
  'demo-airbus-a220-300-1': 'Air Canada',
  'demo-airbus-a321neo-1': 'Air Canada',
  'demo-dash-8-400-1': 'Porter Airlines',
  'demo-dash-8-400-2': 'Porter Airlines',
}

for (const photo of photos) {
  if (demoLocations[photo.id]) photo.location = demoLocations[photo.id]
  if (demoAirlines[photo.id]) photo.airline = demoAirlines[photo.id]
}

// ---------------------------------------------------------------------------
// Publish demo photos to R2 + Neon
// ---------------------------------------------------------------------------

const requiredEnv = [
  'DATABASE_URL',
  'R2_ACCOUNT_ID',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_PUBLIC_BUCKET',
  'R2_PRIVATE_BUCKET',
  'R2_PUBLIC_URL',
]
const missing = requiredEnv.filter((name) => !process.env[name])
if (missing.length > 0) {
  console.error(`Missing environment variables: ${missing.join(', ')}`)
  console.error('Add them to .env.local and run `npm run seed:demo` again.')
  process.exit(1)
}

const sql = neon(process.env.DATABASE_URL)
const s3 = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
})
const PUBLIC_BUCKET = process.env.R2_PUBLIC_BUCKET
const PRIVATE_BUCKET = process.env.R2_PRIVATE_BUCKET

const DERIVATIVE_WIDTHS = [400, 800, 1600, 2400]

async function deleteKeys(bucket, keys) {
  for (let i = 0; i < keys.length; i += 1000) {
    const batch = keys.slice(i, i + 1000)
    if (batch.length === 0) continue
    await s3.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
      })
    )
  }
}

// 1. Remove previously seeded demo photos (objects + rows)
const oldRows = await sql.query(
  `SELECT id::text AS id, original_key, image_key, sizes FROM photos WHERE is_demo = true`
)
if (oldRows.length > 0) {
  const originalKeys = []
  const publicKeys = []
  for (const row of oldRows) {
    originalKeys.push(row.original_key)
    const sizes = Array.isArray(row.sizes) ? row.sizes : JSON.parse(row.sizes || '[]')
    for (const size of sizes) {
      publicKeys.push(`${row.image_key}/${size}.avif`, `${row.image_key}/${size}.webp`)
    }
  }
  await deleteKeys(PRIVATE_BUCKET, originalKeys)
  await deleteKeys(PUBLIC_BUCKET, publicKeys)
  await sql.query(`DELETE FROM photos WHERE is_demo = true`)
  console.log(`Removed ${oldRows.length} previously seeded demo photo(s).`)
}

// 2. Render each scene, upload original + derivatives, insert the row
let done = 0
for (const entry of photos) {
  const svg = artByFilename.get(entry.filename)
  if (!svg) continue

  const jpeg = await sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer()
  const meta = await sharp(jpeg).metadata()
  const width = meta.width
  const height = meta.height
  const photoId = crypto.randomUUID()
  const originalKey = `originals/${photoId}.jpg`

  await s3.send(
    new PutObjectCommand({
      Bucket: PRIVATE_BUCKET,
      Key: originalKey,
      Body: jpeg,
      ContentType: 'image/jpeg',
    })
  )

  const maxWidth = Math.min(width, 2400)
  const sizes = Array.from(
    new Set([...DERIVATIVE_WIDTHS.filter((w) => w < maxWidth), maxWidth])
  ).sort((a, b) => a - b)
  const imageKey = `photos/${photoId}`

  for (const size of sizes) {
    const resized = sharp(jpeg).resize({ width: size, withoutEnlargement: true })
    const avif = await resized.clone().avif({ quality: 52, effort: 4 }).toBuffer()
    await s3.send(
      new PutObjectCommand({
        Bucket: PUBLIC_BUCKET,
        Key: `${imageKey}/${size}.avif`,
        Body: avif,
        ContentType: 'image/avif',
        CacheControl: 'public, max-age=31536000, immutable',
      })
    )
    const webp = await resized.clone().webp({ quality: 82, effort: 4 }).toBuffer()
    await s3.send(
      new PutObjectCommand({
        Bucket: PUBLIC_BUCKET,
        Key: `${imageKey}/${size}.webp`,
        Body: webp,
        ContentType: 'image/webp',
        CacheControl: 'public, max-age=31536000, immutable',
      })
    )
  }

  await sql.query(
    `INSERT INTO photos
       (id, category, species, scientific_name, date_captured, location, airline, camera,
        original_key, image_key, width, height, sizes, is_demo, uploaded_at)
     VALUES ($1::uuid, $2, $3, $4, $5::date, $6, $7, $8::jsonb, $9, $10, $11, $12, $13::jsonb, true, $14::timestamptz)`,
    [
      photoId,
      entry.category,
      entry.species,
      entry.scientificName,
      entry.dateCaptured,
      entry.location || null,
      entry.airline || null,
      entry.camera ? JSON.stringify(entry.camera) : null,
      originalKey,
      imageKey,
      width,
      height,
      JSON.stringify(sizes),
      entry.uploadedAt,
    ]
  )

  done += 1
  console.log(`  [${done}/${photos.length}] ${entry.category}: ${entry.species} (${width}x${height})`)
}

const demoSpecies = new Set(photos.map((p) => `${p.category}|${p.species}|${p.scientificName}`)).size
console.log(`Seeded ${demoSpecies} demo species (${photos.length} photos) into Neon + R2.`)
console.log(`Public image base: ${process.env.R2_PUBLIC_URL}`)
