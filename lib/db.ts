import { neon } from '@neondatabase/serverless'

type NeonClient = ReturnType<typeof neon>

let cached: { url: string; sql: NeonClient } | null = null

/** Lazily create the Neon HTTP client so builds don't require DATABASE_URL. */
export function getSql(): NeonClient {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not configured')
  if (!cached || cached.url !== url) {
    cached = { url, sql: neon(url) }
  }
  return cached.sql
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  )
}
