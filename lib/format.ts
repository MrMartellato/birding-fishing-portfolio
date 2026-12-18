/** Parse a YYYY-MM-DD date without timezone surprises. */
function parseDateOnly(value: string): Date | null {
  if (!value) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatLongDate(value: string): string {
  const date = parseDateOnly(value)
  if (!date) return '—'
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

export function formatShortDate(value: string): string {
  const date = parseDateOnly(value)
  if (!date) return '—'
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function formatMonthYear(value: string): string {
  const date = parseDateOnly(value)
  if (!date) return '—'
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short' })
}

export function formatYear(value: string): string {
  const date = parseDateOnly(value)
  return date ? String(date.getFullYear()) : '—'
}

export function formatCount(n: number): string {
  return n.toLocaleString('en-US')
}
