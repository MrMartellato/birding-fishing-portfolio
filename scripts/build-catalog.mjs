#!/usr/bin/env node
/**
 * Build the admin autocomplete catalogs in public/catalog/:
 *
 *   npm run build:catalog
 *
 * Sources:
 *  - Birds: eBird/Clements taxonomy (eBird API, fallback to a v2025 mirror)
 *  - Fish:  FishRadar fishing-species-catalog (CC BY 4.0) + curated North American additions
 *  - Aircraft / airlines: OpenFlights planes.dat & airlines.dat (ODbL) + small curated additions
 *
 * The generated JSON is committed so builds and the site never depend on these
 * third-party endpoints at runtime.
 */
import fs from 'node:fs'
import path from 'node:path'

const OUT_DIR = path.join(process.cwd(), 'public', 'catalog')
fs.mkdirSync(OUT_DIR, { recursive: true })

const USER_AGENT = 'life-list-catalog-builder/1.0'

async function fetchText(url) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } })
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`)
  return res.text()
}

/** Minimal RFC-4180 CSV parser (handles quoted fields, escaped quotes, CRLF). */
function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      field = ''
      if (row.some((value) => value !== '')) rows.push(row)
      row = []
    } else {
      field += ch
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    if (row.some((value) => value !== '')) rows.push(row)
  }
  return rows
}

function writeJson(name, data) {
  const file = path.join(OUT_DIR, name)
  fs.writeFileSync(file, JSON.stringify(data))
  const kb = (fs.statSync(file).size / 1024).toFixed(1)
  console.log(`  wrote ${name}: ${data.length} entries (${kb} KB)`)
}

// ---------------------------------------------------------------------------
// 1. Birds — eBird/Clements taxonomy, species only
// ---------------------------------------------------------------------------
async function buildBirds() {
  let csv = null
  try {
    csv = await fetchText('https://api.ebird.org/v2/ref/taxonomy/ebird?fmt=csv&locale=en')
  } catch (error) {
    console.warn('eBird API unavailable, using mirror:', error.message)
  }
  if (!csv) {
    csv = await fetchText(
      'https://raw.githubusercontent.com/TheSEE-Lab/Avian-Ecology-Cons-1/main/eBird_taxonomy_v2025.csv'
    )
  }

  const rows = parseCsv(csv)
  const header = rows[0].map((h) => h.trim().toUpperCase())
  const sciIdx = header.indexOf('SCIENTIFIC_NAME')
  const comIdx = header.indexOf('COMMON_NAME')
  const catIdx = header.indexOf('CATEGORY')
  if (sciIdx < 0 || comIdx < 0 || catIdx < 0) throw new Error('Unexpected eBird CSV header')

  const seenSci = new Set()
  const birds = []
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i]
    if ((row[catIdx] || '').trim().toLowerCase() !== 'species') continue
    const common = (row[comIdx] || '').trim()
    const scientific = (row[sciIdx] || '').trim()
    if (!common || !scientific) continue
    const key = scientific.toLowerCase()
    if (seenSci.has(key)) continue
    seenSci.add(key)
    birds.push([common, scientific])
  }
  birds.sort((a, b) => a[0].localeCompare(b[0]))
  console.log(`Birds: ${birds.length} species`)
  writeJson('birding.json', birds)
  return birds
}

// ---------------------------------------------------------------------------
// 2. Fish — FishRadar catalog + curated common North American species
// ---------------------------------------------------------------------------
async function buildFish() {
  const raw = JSON.parse(
    await fetchText('https://raw.githubusercontent.com/linkanlabs-ctrl/fishing-species-catalog/main/data/species.json')
  )

  // Generic / duplicate entries from the source catalog we don't want to offer
  const DROP_ENGLISH = new Set([
    'Crappie',
    'Pacific Salmon',
    'Rockfish',
    'European Carp',
    'Pacific Blue Marlin',
    'Spotted Sea Trout',
    'Yellowtail Kingfish',
    'Steelhead',
    'Kokanee Salmon',
    'Atlantic Yellowfin Tuna',
    'Pacific Albacore',
  ])
  const RENAME = { 'Pike-perch': 'Zander' }

  const bySci = new Map()
  const cleanWord = (value) => value.trim().toLowerCase()

  const add = (common, scientific, aliases = []) => {
    const key = scientific.toLowerCase()
    let entry = bySci.get(key)
    if (!entry) {
      entry = { common, scientific, aliases: new Set() }
      bySci.set(key, entry)
    }
    for (const alias of aliases) {
      const value = String(alias || '').trim()
      if (!value) continue
      if (cleanWord(value) === cleanWord(entry.common)) continue
      if (cleanWord(value) === cleanWord(entry.scientific)) continue
      entry.aliases.add(value)
    }
  }

  for (const item of raw) {
    if (!item.english || !item.scientific) continue
    if (/ spp\.?$/i.test(item.scientific)) continue
    if (DROP_ENGLISH.has(item.english)) continue
    add(RENAME[item.english] || item.english, item.scientific, item.aliases || [])
  }

  // Curated North American game / freshwater fish missing from the source list
  const EXTRA = [
    ['Black Crappie', 'Pomoxis nigromaculatus', ['Crappie', 'Calico Bass']],
    ['White Crappie', 'Pomoxis annularis', ['Crappie']],
    ['Pumpkinseed', 'Lepomis gibbosus', ['Pumpkinseed Sunfish', 'Punky']],
    ['Green Sunfish', 'Lepomis cyanellus', []],
    ['Redear Sunfish', 'Lepomis microlophus', ['Shellcracker']],
    ['Redbreast Sunfish', 'Lepomis auritus', []],
    ['Rock Bass', 'Ambloplites rupestris', ['Rockbass', 'Goggle-eye']],
    ['Warmouth', 'Lepomis gulosus', []],
    ['Yellow Bullhead', 'Ameiurus natalis', []],
    ['Brown Bullhead', 'Ameiurus nebulosus', []],
    ['Black Bullhead', 'Ameiurus melas', []],
    ['Flathead Catfish', 'Pylodictis olivaris', ['Shovelhead Catfish']],
    ['Sauger', 'Sander canadensis', []],
    ['Burbot', 'Lota lota', ['Ling']],
    ['Lake Sturgeon', 'Acipenser fulvescens', []],
    ['Lake Whitefish', 'Coregonus clupeaformis', []],
    ['Cisco', 'Coregonus artedi', ['Lake Herring']],
    ['Dolly Varden', 'Salvelinus malma', []],
    ['Golden Trout', 'Oncorhynchus aguabonita', []],
    ['American Eel', 'Anguilla rostrata', []],
    ['American Shad', 'Alosa sapidissima', []],
    ['Alewife', 'Alosa pseudoharengus', []],
    ['Gizzard Shad', 'Dorosoma cepedianum', []],
    ['White Sucker', 'Catostomus commersonii', []],
    ['Longnose Sucker', 'Catostomus catostomus', []],
    ['Bowfin', 'Amia calva', ['Dogfish']],
    ['Longnose Gar', 'Lepisosteus osseus', []],
    ['Mooneye', 'Hiodon tergisus', []],
    ['Goldeye', 'Hiodon alosoides', []],
    ['Freshwater Drum', 'Aplodinotus grunniens', ['Sheepshead']],
    ['White Perch', 'Morone americana', []],
    ['Chain Pickerel', 'Esox niger', ['Eastern Chain Pickerel']],
  ]
  for (const [common, scientific, aliases] of EXTRA) add(common, scientific, aliases)

  // Useful aliases for existing entries
  const EXTRA_ALIASES = {
    'Oncorhynchus mykiss': ['Steelhead', 'Steelhead Trout'],
    'Oncorhynchus nerka': ['Kokanee', 'Kokanee Salmon'],
    'Cynoscion nebulosus': ['Spotted Sea Trout'],
    'Seriola lalandi': ['Yellowtail Kingfish'],
    'Cyprinus carpio': ['European Carp'],
    'Sander lucioperca': ['Pike-perch'],
    'Salvelinus fontinalis': ['Speckled Trout', 'Brookie'],
    'Sander vitreus': ['Pickerel', 'Yellow Pickerel'],
    'Perca flavescens': ['Yellow Perch', 'Perch'],
    'Esox masquinongy': ['Muskie'],
    'Micropterus salmoides': ['Bucketmouth'],
  }
  for (const [scientific, aliases] of Object.entries(EXTRA_ALIASES)) {
    add(bySci.get(scientific.toLowerCase())?.common || scientific, scientific, aliases)
  }

  const fish = [...bySci.values()]
    .map((entry) => [entry.common, entry.scientific, [...entry.aliases].join('|')])
    .sort((a, b) => a[0].localeCompare(b[0]))
  console.log(`Fish: ${fish.length} species`)
  writeJson('fishing.json', fish)
  return fish
}

// ---------------------------------------------------------------------------
// 3. Aircraft + airlines — OpenFlights data + curated additions
// ---------------------------------------------------------------------------
async function buildAircraft() {
  const text = await fetchText('https://raw.githubusercontent.com/jpatokal/openflights/master/data/planes.dat')
  const rows = parseCsv(text)

  const RENAME = {
    'Bombardier CS100': 'Airbus A220-100',
    'Bombardier CS300': 'Airbus A220-300',
    'De Havilland Canada DHC-8-100 Dash 8 / 8Q': 'De Havilland Dash 8-100',
    'De Havilland Canada DHC-8-200 Dash 8 / 8Q': 'De Havilland Dash 8-200',
    'De Havilland Canada DHC-8-300 Dash 8': 'De Havilland Dash 8-300',
    'De Havilland Canada DHC-8-400 Dash 8Q': 'De Havilland Dash 8-400',
    'Embraer 170': 'Embraer E170',
    'Embraer 175 (long wing)': 'Embraer E175',
    'Embraer 190': 'Embraer E190',
    'Embraer 195': 'Embraer E195',
  }
  const DROP = new Set(['Embraer 175 (short wing)', 'Aerospatiale (Sud Aviation) Se.210 Caravelle'])

  const EXTRA_ALIASES = {
    'Airbus A220-100': ['CS100', 'BCS1'],
    'Airbus A220-300': ['CS300', 'BCS3'],
    'De Havilland Dash 8-100': ['DHC-8-100', 'Dash 8-100'],
    'De Havilland Dash 8-200': ['DHC-8-200', 'Dash 8-200'],
    'De Havilland Dash 8-300': ['DHC-8-300', 'Dash 8-300'],
    'De Havilland Dash 8-400': ['DHC-8-400', 'Dash 8 Q400', 'Q400', 'DH8D'],
    'Boeing 737-800': ['737-800', 'B738'],
    'Boeing 737 MAX 8': ['737 MAX 8', 'B38M'],
    'Boeing 737 MAX 9': ['737 MAX 9', 'B39M'],
    'Boeing 767-300': ['767-300ER'],
    'Airbus A321neo': ['A321neo', 'A21N'],
    'Airbus A320neo': ['A320neo', 'A20N'],
    'Cessna 172': ['Skyhawk', 'C172'],
    'Cessna 182 Skylane': ['Skylane', 'C182'],
    'De Havilland Canada DHC-6 Twin Otter': ['Twin Otter', 'DHC-6'],
    'De Havilland Canada DHC-2 Beaver': ['Beaver', 'DHC-2'],
    'De Havilland Canada DHC-3 Otter': ['Otter', 'DHC-3'],
    'Pilatus PC-12': ['PC-12', 'PC12'],
    'Pilatus PC-6 Turbo Porter': ['PC-6', 'Porter'],
  }

  const aircraft = []
  const seen = new Set()
  for (const [rawName, iata, icao] of rows) {
    const original = (rawName || '').trim()
    if (!original || DROP.has(original)) continue
    const name = RENAME[original] || original
    if (seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    const aliases = new Set()
    if (name !== original) aliases.add(original)
    for (const alias of EXTRA_ALIASES[name] || []) aliases.add(alias)
    const codes = [iata, icao]
      .map((value) => (value || '').trim())
      .filter((value) => value && value !== '\\N' && value !== 'N/A')
      .join(' · ')
    aircraft.push([name, codes, [...aliases].join('|')])
  }

  // Common types missing from the OpenFlights list
  const EXTRA = [
    ['Boeing 737 MAX 10', '', '737 MAX 10'],
    ['Airbus A321XLR', '', 'A321XLR'],
    ['Cessna 150', 'C150', ''],
    ['Cessna 152', 'C152', ''],
    ['Cessna 206 Stationair', 'C206', 'Stationair'],
    ['Piper PA-28 Cherokee', 'P28A', 'Cherokee|Warrior|Archer'],
    ['Piper PA-34 Seneca', 'PA34', 'Seneca'],
    ['Piper PA-44 Seminole', 'PA44', 'Seminole'],
    ['Cirrus SR20', 'SR20', ''],
    ['Cirrus SR22', 'SR22', ''],
    ['Beechcraft Bonanza', 'BE36', 'Bonanza'],
    ['Beechcraft King Air 350', 'B350', 'King Air 350'],
    ['Diamond DA40 Star', 'DA40', 'DA40|Star'],
    ['Diamond DA42 Twin Star', 'DA42', 'DA42|Twin Star'],
    ['Robinson R22', 'R22', ''],
    ['Robinson R44', 'R44', ''],
    ['Bell 206 JetRanger', 'B06', 'Bell 206|JetRanger'],
    ['Airbus H145', '', 'H145|EC145'],
  ]
  for (const [name, codes, aliases] of EXTRA) {
    if (seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    aircraft.push([name, codes, aliases])
  }

  aircraft.sort((a, b) => a[0].localeCompare(b[0]))
  console.log(`Aircraft: ${aircraft.length} types`)
  writeJson('aircraft.json', aircraft)
  return aircraft
}

async function buildAirlines() {
  const text = await fetchText('https://raw.githubusercontent.com/jpatokal/openflights/master/data/airlines.dat')
  const rows = parseCsv(text)
  const clean = (value) => {
    const v = (value || '').trim()
    return !v || v === '\\N' || v === 'N/A' || v === '-' ? '' : v
  }

  const seen = new Set()
  const airlines = []
  for (const row of rows) {
    const [, rawName, alias, iata, icao, , country, active] = row
    if ((active || '').trim().toUpperCase() !== 'Y') continue
    const name = (rawName || '').trim()
    if (!name || /^(Unknown|Private flight|135 Airways)$/i.test(name)) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    const i = clean(iata)
    const c = clean(icao)
    const co = clean(country)
    const codeLabel = i && c ? `${i} / ${c}` : i || c
    const detail = [codeLabel, co].filter(Boolean).join(' · ')
    const keywords = [i, c, clean(alias)].filter(Boolean).join('|')
    airlines.push([name, detail, keywords])
  }

  // Canadian carriers that are missing or inactive in the OpenFlights data
  const EXTRA = [
    ['Flair Airlines', 'F8 / FLE · Canada', 'F8|FLE'],
    ['Sunwing Airlines', 'WG / SWG · Canada', 'WG|SWG'],
    ['Air Canada Rouge', 'RV / ROU · Canada', 'RV|ROU'],
  ]
  for (const [name, detail, keywords] of EXTRA) {
    if (seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    airlines.push([name, detail, keywords])
  }

  airlines.sort((a, b) => a[0].localeCompare(b[0]))
  console.log(`Airlines: ${airlines.length} entries`)
  writeJson('airlines.json', airlines)
  return airlines
}

// ---------------------------------------------------------------------------
// 4. Locations — starter list of general places (Ontario / Canada focused)
// ---------------------------------------------------------------------------
function buildLocations() {
  const locations = [
    // Cities / regions
    'Toronto, ON',
    'Mississauga, ON',
    'Brampton, ON',
    'Markham, ON',
    'Richmond Hill, ON',
    'Vaughan, ON',
    'Oakville, ON',
    'Burlington, ON',
    'Hamilton, ON',
    'Oshawa, ON',
    'Whitby, ON',
    'Pickering, ON',
    'Ajax, ON',
    'Barrie, ON',
    'Orillia, ON',
    'Peterborough, ON',
    'Kingston, ON',
    'Ottawa, ON',
    'London, ON',
    'Windsor, ON',
    'Guelph, ON',
    'Kitchener, ON',
    'St. Catharines, ON',
    'Niagara Falls, ON',
    'Sudbury, ON',
    'Thunder Bay, ON',
    'Muskoka, ON',
    // Birding spots and parks
    'High Park, Toronto',
    'Tommy Thompson Park, Toronto',
    'Humber Bay, Toronto',
    'Rouge National Urban Park, Toronto',
    'Lynde Shores, Whitby',
    'Cootes Paradise, Hamilton',
    'Point Pelee National Park, ON',
    'Algonquin Provincial Park, ON',
    "Presqu'ile Provincial Park, ON",
    'Long Point, ON',
    'Rondeau Provincial Park, ON',
    'Hillman Marsh, ON',
    'Pelee Island, ON',
    'Bruce Peninsula National Park, ON',
    'Killarney Provincial Park, ON',
    // Lakes and rivers
    'Lake Ontario',
    'Lake Erie',
    'Lake Huron',
    'Lake Simcoe, ON',
    'Lake Scugog, ON',
    'Rice Lake, ON',
    'Lake St. Clair, ON',
    'Kawartha Lakes, ON',
    'Lake Nipissing, ON',
    'Lake Muskoka, ON',
    'Lake Joseph, ON',
    'Lake Rosseau, ON',
    'Georgian Bay, ON',
    'Grand River, ON',
    'Ottawa River, ON',
    'St. Lawrence River, ON',
    // Airports
    'Toronto Pearson (YYZ)',
    'Billy Bishop (YTZ)',
    'John C. Munro Hamilton (YHM)',
    'Ottawa Macdonald-Cartier (YOW)',
    'Region of Waterloo (YKF)',
    'London (YXU)',
    'Montreal-Trudeau (YUL)',
    'Vancouver (YVR)',
    'Calgary (YYC)',
  ]
  const unique = [...new Set(locations)].sort((a, b) => a.localeCompare(b))
  console.log(`Locations: ${unique.length} starter suggestions`)
  writeJson('locations.json', unique)
  return unique
}

// ---------------------------------------------------------------------------
// Run + sanity checks against the current demo entries
// ---------------------------------------------------------------------------
const birds = await buildBirds()
const fish = await buildFish()
const aircraft = await buildAircraft()
const airlines = await buildAirlines()
buildLocations()

const checks = [
  ['birding', birds, 'Northern Cardinal', 'Cardinalis cardinalis'],
  ['birding', birds, 'Blue Jay', 'Cyanocitta cristata'],
  ['birding', birds, 'Great Blue Heron', 'Ardea herodias'],
  ['birding', birds, 'Belted Kingfisher', 'Megaceryle alcyon'],
  ['birding', birds, 'Cedar Waxwing', 'Bombycilla cedrorum'],
  ['birding', birds, 'Black-capped Chickadee', 'Poecile atricapillus'],
  ['fishing', fish, 'Largemouth Bass', 'Micropterus salmoides'],
  ['fishing', fish, 'Smallmouth Bass', 'Micropterus dolomieu'],
  ['fishing', fish, 'Rainbow Trout', 'Oncorhynchus mykiss'],
  ['fishing', fish, 'Northern Pike', 'Esox lucius'],
  ['fishing', fish, 'Bluegill', 'Lepomis macrochirus'],
  ['aircraft', aircraft, 'Boeing 737-800', 'B738'],
  ['aircraft', aircraft, 'Airbus A220-300', 'BCS3'],
  ['aircraft', aircraft, 'Airbus A321neo', 'A21N'],
  ['aircraft', aircraft, 'De Havilland Dash 8-400', 'DH8D'],
  ['airlines', airlines, 'WestJet', ''],
  ['airlines', airlines, 'Air Canada', ''],
  ['airlines', airlines, 'Porter Airlines', ''],
]
let missing = 0
for (const [kind, list, name, detailHint] of checks) {
  const match = list.find((entry) => entry[0].toLowerCase() === name.toLowerCase())
  const ok = Boolean(match) && (!detailHint || `${match[1]}|${match[2]}`.includes(detailHint))
  if (!ok) {
    missing++
    console.warn(`  MISSING/ODD ${kind}: ${name} (${detailHint})`)
  }
}
console.log(missing === 0 ? 'All demo species / types / airlines are covered.' : `${missing} check(s) failed.`)
