#!/usr/bin/env node
/**
 * Create / update the Postgres schema on Neon.
 *
 *   npm run db:migrate
 *
 * Safe to run repeatedly.
 */
import { neon } from '@neondatabase/serverless'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL is not set. Run with .env.local present (npm run db:migrate).')
  process.exit(1)
}

const sql = neon(url)

await sql.query(`
  CREATE TABLE IF NOT EXISTS photos (
    id uuid PRIMARY KEY,
    category text NOT NULL CHECK (category IN ('birding', 'fishing', 'planespotting')),
    species text NOT NULL,
    scientific_name text NOT NULL,
    date_captured date NOT NULL,
    location text,
    airline text,
    camera jsonb,
    original_key text NOT NULL,
    image_key text NOT NULL,
    width integer NOT NULL,
    height integer NOT NULL,
    sizes jsonb NOT NULL DEFAULT '[]'::jsonb,
    is_demo boolean NOT NULL DEFAULT false,
    uploaded_at timestamptz NOT NULL DEFAULT now()
  )
`)

await sql.query(`CREATE INDEX IF NOT EXISTS photos_category_idx ON photos (category)`)
await sql.query(`CREATE INDEX IF NOT EXISTS photos_uploaded_at_idx ON photos (uploaded_at)`)

const columns = await sql.query(
  `SELECT column_name FROM information_schema.columns WHERE table_name = 'photos' ORDER BY ordinal_position`
)
console.log('Schema is up to date. photos columns:', columns.map((c) => c.column_name).join(', '))
