import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import { envConfig } from '@/config/env.config'
import { ForbiddenError } from '@/common/errors'

export const CSRF_COOKIE_NAME = 'csrf_token'
export const CSRF_HEADER_NAME = 'x-csrf-token'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const AUTH_COOKIE_NAMES = ['access_token', 'refresh_token'] as const

const EXEMPT_PATH_PREFIXES = [
  '/health',
  '/api/v1/match-payment/payments/webhook',
  '/api/v1/identity/auth/csrf-token',
  '/api/v1/identity/auth/login',
  '/api/v1/identity/auth/register',
  '/api/v1/identity/auth/register/verify',
  '/api/v1/identity/auth/forgot-password',
  '/api/v1/identity/auth/verify-otp',
  '/api/v1/identity/auth/reset-password',
  '/api/v1/seo-analytics/analytics/events',
] as const

function normalizeOrigin(urlStr: string): string | null {
  try {
    return new URL(urlStr).origin.toLowerCase()
  } catch {
    return null
  }
}

function constantTimeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length === 0 || bufA.length !== bufB.length) {
    return false
  }
  return timingSafeEqual(bufA, bufB)
}

const REFERRAL_CLICK_PATH_REGEX = /^\/api\/v1\/engage-promo\/referrals\/[^/]+\/click$/
const ARTICLE_VIEW_PATH_REGEX = /^\/api\/v1\/seo-analytics\/articles\/slug\/[^/]+\/view$/

function isExemptPath(reqPath: string): boolean {
  if (
    REFERRAL_CLICK_PATH_REGEX.test(reqPath) ||
    ARTICLE_VIEW_PATH_REGEX.test(reqPath)
  ) {
    return true
  }
  return EXEMPT_PATH_PREFIXES.some(
    (prefix) => reqPath === prefix || reqPath.startsWith(`${prefix}/`),
  )
}

function hasAuthCookie(req: Request): boolean {
  const cookies = (req.cookies ?? {}) as Record<string, unknown>
  return AUTH_COOKIE_NAMES.some(
    (name) => typeof cookies[name] === 'string' && cookies[name].length > 0,
  )
}

export function issueCsrfToken(_req: Request, res: Response): void {
  const token = randomBytes(32).toString('hex')
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    sameSite: 'lax',
    secure: envConfig.NODE_ENV === 'production',
    path: '/',
  })
  res.status(200).json({ data: { csrfToken: token } })
}

export function csrfGuard(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    next()
    return
  }

  const reqPath = req.originalUrl.split('?')[0] ?? req.path
  if (isExemptPath(reqPath)) {
    next()
    return
  }

  // Enforce CSRF whenever auth cookies exist, even if a Bearer header is also present
  // (prevents bypassing CSRF by sending a forged Authorization: Bearer header alongside victim cookies).
  const cookieAuthenticated = hasAuthCookie(req)
  if (!cookieAuthenticated) {
    next()
    return
  }

  const originHeader = req.headers.origin
  if (typeof originHeader === 'string' && originHeader.trim().length > 0) {
    const allowedOrigin = normalizeOrigin(envConfig.CLIENT_URL)
    const requestOrigin = normalizeOrigin(originHeader.trim())
    if (!allowedOrigin || !requestOrigin || requestOrigin !== allowedOrigin) {
      next(new ForbiddenError('Nguồn yêu cầu (Origin) không hợp lệ'))
      return
    }
  }

  const cookies = (req.cookies ?? {}) as Record<string, unknown>
  const cookieToken =
    typeof cookies[CSRF_COOKIE_NAME] === 'string' ? cookies[CSRF_COOKIE_NAME] : ''
  const headerRaw = req.headers[CSRF_HEADER_NAME]
  const headerToken = typeof headerRaw === 'string' ? headerRaw.trim() : ''

  if (!cookieToken || !headerToken || !constantTimeEqualStrings(cookieToken, headerToken)) {
    next(new ForbiddenError('Mã bảo vệ CSRF không hợp lệ hoặc bị thiếu'))
    return
  }

  next()
}
