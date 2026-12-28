import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

type UserRole = 'USER' | 'PARTNER' | 'ADMIN'

interface DecodedTokenPayload {
  userId?: number
  role?: UserRole
  exp?: number
}

const VALID_ROLES = new Set<UserRole>(['USER', 'PARTNER', 'ADMIN'])
let warnedMissingSecret = false

function base64UrlToUint8Array(input: string): Uint8Array<ArrayBuffer> {
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
  const binary = atob(padded)
  const buffer = new ArrayBuffer(binary.length)
  const bytes = new Uint8Array(buffer)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function parseBase64UrlJson<T>(segment: string): T | null {
  try {
    const bytes = base64UrlToUint8Array(segment)
    const text = new TextDecoder().decode(bytes)
    return JSON.parse(text) as T
  } catch {
    return null
  }
}

async function verifyJwtPayload(token: string): Promise<DecodedTokenPayload | null> {
  const secret = process.env.ACCESS_TOKEN_SECRET?.trim()
  if (!secret) {
    if (!warnedMissingSecret) {
      warnedMissingSecret = true
      console.error(
        '[proxy] ACCESS_TOKEN_SECRET chưa được cấu hình; từ chối xác thực access_token (fail-closed).',
      )
    }
    return null
  }

  const parts = token.split('.')
  if (parts.length !== 3) return null

  const header = parseBase64UrlJson<{ alg?: unknown; typ?: unknown }>(parts[0])
  if (!header || header.alg !== 'HS256') return null

  const payload = parseBase64UrlJson<DecodedTokenPayload>(parts[1])
  if (
    !payload ||
    typeof payload.userId !== 'number' ||
    !Number.isInteger(payload.userId) ||
    payload.userId <= 0 ||
    typeof payload.exp !== 'number' ||
    !Number.isFinite(payload.exp) ||
    payload.exp * 1000 <= Date.now() ||
    !payload.role ||
    !VALID_ROLES.has(payload.role)
  ) {
    return null
  }

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    )
    const signatureBytes = base64UrlToUint8Array(parts[2])
    const dataBytes = new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    const valid = await crypto.subtle.verify('HMAC', key, signatureBytes, dataBytes)
    return valid ? payload : null
  } catch {
    return null
  }
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  const token = request.cookies.get('access_token')?.value
  const hasRefreshCookie = Boolean(request.cookies.get('refresh_token')?.value)
  const payload = token ? await verifyJwtPayload(token) : null

  const isAuthPage = pathname === '/login' || pathname === '/register'
  const isUserRoute = pathname.startsWith('/tai-khoan') || pathname === '/shop/checkout'
  const isPartnerRoute = pathname.startsWith('/partner')
  const isAdminRoute = pathname.startsWith('/admin')

  // Allow protected routes to proceed when refresh_token is still present so client apiFetch can auto-refresh
  if ((isUserRoute || isPartnerRoute || isAdminRoute) && !payload && !hasRefreshCookie) {
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('next', `${pathname}${search}`)
    return NextResponse.redirect(loginUrl)
  }

  // UX role guard (authoritative JWT & ABAC verification still lives in server/)
  if (payload) {
    if (isPartnerRoute && payload.role !== 'PARTNER' && payload.role !== 'ADMIN') {
      return NextResponse.redirect(new URL('/', request.url))
    }

    if (isAdminRoute && payload.role !== 'ADMIN') {
      return NextResponse.redirect(new URL('/', request.url))
    }

    if (isAuthPage) {
      return NextResponse.redirect(new URL('/', request.url))
    }
  }

  const response = NextResponse.next()
  if (hasRefreshCookie && request.cookies.get('has_session')?.value !== '1') {
    response.cookies.set('has_session', '1', {
      httpOnly: false,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 7 * 24 * 60 * 60,
    })
  }
  return response
}

export const config = {
  matcher: [
    '/tai-khoan/:path*',
    '/partner/:path*',
    '/admin/:path*',
    '/shop/checkout',
    '/login',
    '/register',
  ],
}
