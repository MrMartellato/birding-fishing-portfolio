import { NextRequest, NextResponse } from 'next/server'
import { isFamilyAuthenticated } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    if (!isFamilyAuthenticated(request)) {
      return NextResponse.json({ authenticated: false }, { status: 401 })
    }
    return NextResponse.json({ authenticated: true })
  } catch (error) {
    console.error('Family verify error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
