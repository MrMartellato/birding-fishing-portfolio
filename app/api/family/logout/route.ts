import { NextResponse } from 'next/server'
import { FAMILY_SESSION_COOKIE, sessionCookieOptions } from '@/lib/auth'

export async function POST() {
  const response = NextResponse.json({ authenticated: false })
  response.cookies.set({
    ...sessionCookieOptions,
    name: FAMILY_SESSION_COOKIE,
    value: '',
    maxAge: 0,
  })
  return response
}
