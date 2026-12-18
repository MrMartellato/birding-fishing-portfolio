import crypto from 'crypto'
import jwt from 'jsonwebtoken'
import type { NextRequest } from 'next/server'

export const SESSION_COOKIE = 'admin_session'
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7 // 7 days
export const FAMILY_SESSION_COOKIE = 'family_session'
export const FAMILY_SESSION_MAX_AGE = 60 * 60 * 24 * 30 // 30 days

// Secrets are read lazily and never fall back to a default — a missing
// environment variable should fail closed rather than open the door.
function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET
  if (!secret) throw new Error('JWT_SECRET is not configured')
  return secret
}

function getAdminPassword(): string {
  const password = process.env.ADMIN_PASSWORD
  if (!password) throw new Error('ADMIN_PASSWORD is not configured')
  return password
}

function getFamilyPassword(): string {
  const password = process.env.FAMILY_PASSWORD
  if (!password) throw new Error('FAMILY_PASSWORD is not configured')
  return password
}

function safeEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest()
  const hashB = crypto.createHash('sha256').update(b).digest()
  return crypto.timingSafeEqual(hashA, hashB)
}

export async function verifyPassword(password: string): Promise<boolean> {
  return safeEqual(password, getAdminPassword())
}

export async function verifyFamilyPassword(password: string): Promise<boolean> {
  return safeEqual(password, getFamilyPassword())
}

export function generateToken(): string {
  return jwt.sign({ admin: true }, getJwtSecret(), { expiresIn: '7d' })
}

export function generateFamilyToken(): string {
  return jwt.sign({ family: true }, getJwtSecret(), { expiresIn: '30d' })
}

export function verifyToken(token: string): boolean {
  try {
    const payload = jwt.verify(token, getJwtSecret())
    return typeof payload === 'object' && payload !== null && (payload as { admin?: boolean }).admin === true
  } catch {
    return false
  }
}

export function verifyFamilyToken(token: string): boolean {
  try {
    const payload = jwt.verify(token, getJwtSecret())
    return typeof payload === 'object' && payload !== null && (payload as { family?: boolean }).family === true
  } catch {
    return false
  }
}

/** True when the request carries a valid httpOnly admin session cookie. */
export function isAuthenticated(request: NextRequest): boolean {
  const token = request.cookies.get(SESSION_COOKIE)?.value
  return Boolean(token) && verifyToken(token as string)
}

/** True when the request carries a valid httpOnly family session cookie. */
export function isFamilyAuthenticated(request: NextRequest): boolean {
  const token = request.cookies.get(FAMILY_SESSION_COOKIE)?.value
  return Boolean(token) && verifyFamilyToken(token as string)
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
}
