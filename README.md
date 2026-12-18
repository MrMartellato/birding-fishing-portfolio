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

Browser uploads send a `PUT` request straight to the private R2 bucket, so that bucket needs a CORS policy allowing `PUT` with the `Content-Type` header from your site origin (and `http://localhost:3000` for local development).

## Scripts

- `npm run dev` — start the dev server
- `npm run build` / `npm run start` — production build / server
- `npm run lint` — ESLint
- `npm run db:migrate` — create/update the Postgres schema
- `npm run seed:demo` — replace demo rows (`is_demo = true`) with freshly rendered demo photos; real photos are untouched
