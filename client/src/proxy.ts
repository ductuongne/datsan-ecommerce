import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

type UserRole = 'USER' | 'PARTNER' | 'ADMIN'

interface DecodedTokenPayload {
  userId?: number
  role?: UserRole
  exp?: number
}

function decodeJwtPayload(token: string): DecodedTokenPayload | null {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null

    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
    const payload = JSON.parse(atob(padded)) as DecodedTokenPayload

    if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) {
      return null
    }
    return payload
  } catch {
    return null
  }
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  const token = request.cookies.get('access_token')?.value
  const hasRefreshCookie = Boolean(request.cookies.get('refresh_token')?.value)
  const payload = token ? decodeJwtPayload(token) : null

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

  return NextResponse.next()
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
