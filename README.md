# Birding & Fishing Life List Portfolio

A photo portfolio for showcasing birding, fishing and planespotting life lists.

- Floating "drift" gallery with hover/parallax (plus a sortable index view)
- Admin-only photo upload with direct-to-R2 uploads and automatic image processing
- Metadata: species/aircraft type, scientific name/registration, date captured, general location, airline (planespotting) and camera settings (read from EXIF)
- Responsive AVIF/WebP images served from Cloudflare R2; full-resolution originals kept in a private R2 bucket

## Stack

- Next.js 16 (App Router) on Vercel
- Neon Postgres (`@neondatabase/serverless`) for photo metadata
- Cloudflare R2 for photo storage (`@aws-sdk/client-s3` + presigned uploads)
- `sharp` for resizing / format conversion at upload time

## How photos are stored

| Where | What |
| --- | --- |
| Neon `photos` table | species, scientific name, date, location, airline, camera JSON, R2 keys, dimensions |
| R2 private bucket (`life-list-originals`) | original uploads (JPEG/PNG/WebP/AVIF) keyed `originals/<uuid>.<ext>` |
| R2 public bucket (`life-list-photos`) | resized AVIF + WebP derivatives keyed `photos/<uuid>/<width>.<ext>` (400/800/1600/2400px) |

The browser uploads the original directly to R2 with a presigned URL, then an API route downloads it, generates the derivatives (stripping EXIF/GPS from the public files), reads camera metadata and writes the row.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create `.env.local` (see `.env.example`):
   - `DATABASE_URL` from Neon
   - `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` from an R2 API token with Object Read & Write
   - `R2_PUBLIC_BUCKET`, `R2_PRIVATE_BUCKET`, `R2_PUBLIC_URL`
   - `ADMIN_PASSWORD` and a random `JWT_SECRET`

3. Create the database table:
   ```bash
   npm run db:migrate
   ```

4. (Optional) Seed demo photos into Neon + R2:
   ```bash
   npm run seed:demo
   ```

5. Run the development server:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Admin access

Go to `/admin` and log in with `ADMIN_PASSWORD`. The session is kept in an httpOnly cookie.

## Family sharing (`/family`)

- `/family` is a separate, password-protected gallery (`FAMILY_PASSWORD`, 30-day httpOnly cookie) where family members can select photos and download **full-size** versions — a single photo downloads directly; multiple photos are bundled into a zip in the browser.
- Downloads use a sanitized full-resolution JPEG (`full/<photoId>.jpg` in the private R2 bucket): original pixel dimensions, auto-oriented, EXIF/GPS and other metadata stripped. The raw camera originals are never exposed.
- The variant is generated during upload; `npm run backfill:full` creates it for older photos, and `/api/family/download-urls` regenerates it lazily if missing. Clients receive short-lived presigned R2 URLs (10 min) after the family session is verified, so file bytes go straight from R2 to the browser (the private bucket's CORS allows `GET` from the site origin).
- The page is `noindex`, uses a session cookie separate from the admin login, and its password is rate-limited like the admin login.

Browser uploads send a `PUT` request straight to the private R2 bucket, so that bucket needs a CORS policy allowing `PUT` with the `Content-Type` header from your site origin (and `http://localhost:3000` for local development).

## Species / type autocomplete

The admin forms suggest names as you type and fill in the matching scientific name (birds & fish), aircraft type (planespotting) or airline. The catalogs are static JSON files in `public/catalog/`:

| File | Entries | Source |
| --- | --- | --- |
| `birding.json` | ~11,200 bird species (common + scientific name) | eBird/Clements taxonomy (Cornell Lab of Ornithology) |
| `fishing.json` | ~1,000 fish species observed in Ontario & Canada (common + scientific name + aliases) | [iNaturalist](https://www.inaturalist.org/) API — ray-finned fishes observed in Ontario and Canada — plus curated angler aliases and aliases carried over from [FishRadar fishing-species-catalog](https://github.com/linkanlabs-ctrl/fishing-species-catalog) (CC BY 4.0) |
| `aircraft.json` | ~260 aircraft types + codes/aliases | [OpenFlights](https://openflights.org/data.php) `planes.dat` (ODbL) plus curated types |
| `airlines.json` | ~1,250 active airlines + codes/country | [OpenFlights](https://openflights.org/data.php) `airlines.dat` (ODbL) plus a few Canadian carriers |
| `locations.json` | ~67 starter places (Ontario / Canada cities, parks, lakes, airports) | Curated in `scripts/build-catalog.mjs` |

Rebuild them with `npm run build:catalog` (needs network access; commit the resulting JSON). Typing something that isn't in a catalog still works — the fields remain free text.

Notes on the species sources:
- **Fish** use iNaturalist's current taxonomy and common names for species observed in Ontario (411) and Canada (1,015; Ontario is a subset). Scientific names follow iNaturalist (e.g. Largemouth Bass = *Micropterus nigricans*). The build fetches from the public iNaturalist API (no key, ~1 request/second), and if the FishRadar alias source is unreachable it falls back to the curated aliases only.
- **Birds** intentionally stay on eBird/Clements rather than iNaturalist: it is the taxonomy birders and eBird checklists use, covers all ~11,200 species worldwide, and uses birder-standard English names (iNaturalist differs on spelling/splits for some species, e.g. "Grey" vs "Gray", "Willet" vs "Saltmarsh Willet").

### Location autocomplete + EXIF prefill

- The photo field is the first step of the upload form. When a photo is chosen, EXIF is read **in the browser** (via `exifr`): `DateTimeOriginal` fills the capture date and GPS coordinates are reverse-geocoded through `/api/geocode` (Photon / OpenStreetMap first, BigDataCloud as fallback) into a general place name like `Toronto, ON`.
- The Location field autocompletes from places already used in the photo library (`GET /api/locations`) merged with `locations.json`, plus live place suggestions from **Photon** (`photon.komoot.io`, OpenStreetMap data — free, no API key) via `/api/places`. Results are filtered to general places (cities, parks, lakes/rivers, airports) — no businesses or street addresses. Suggestions grow as you add photos.
- Map search and reverse geocoding use Photon (© OpenStreetMap contributors). The public Photon instance is best-effort; if it's unavailable the field falls back to the local suggestions and BigDataCloud.

## Scripts

- `npm run dev` — start the dev server
- `npm run build` / `npm run start` — production build / server
- `npm run lint` — ESLint
- `npm run db:migrate` — create/update the Postgres schema
- `npm run build:catalog` — regenerate the autocomplete JSON in `public/catalog/`
- `npm run seed:demo` — replace demo rows (`is_demo = true`) with freshly rendered demo photos; real photos are untouched
- `npm run import:legacy -- "<old-project-dir>" [--clear-demo]` — import photos + metadata from the old Gemini-era site (`data/photos.json` + `public/uploads`) into Neon + R2; idempotent and optionally removes demo rows
