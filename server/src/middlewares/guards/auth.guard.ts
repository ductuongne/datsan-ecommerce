import { Request, Response, NextFunction } from 'express'
import { prisma } from '@/database/prisma'
import { UnauthorizedError, ForbiddenError } from '@/common/errors'
import {
  isSessionRevoked,
  verifyAccessJwt,
} from '@/modules/identity/auth/helpers/token'
import type { AccessTokenPayload } from '@/types/express'

export const ACCESS_TOKEN_COOKIE = 'access_token'
export const REFRESH_TOKEN_COOKIE = 'refresh_token'

const extractAccessToken = (req: Request): string | null => {
  const cookies = req.cookies as Record<string, unknown> | undefined
  if (typeof cookies?.[ACCESS_TOKEN_COOKIE] === 'string' && cookies[ACCESS_TOKEN_COOKIE]) {
    return cookies[ACCESS_TOKEN_COOKIE]
  }
  const authHeader = req.headers.authorization
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.slice(7).trim()
  }
  return null
}

async function resolveAuthenticatedUser(token: string) {
  let payload: AccessTokenPayload
  try {
    payload = verifyAccessJwt(token)
  } catch {
    throw new UnauthorizedError('Access token không hợp lệ hoặc đã hết hạn')
  }

  if (typeof payload.userId !== 'number' || typeof payload.tokenVersion !== 'number') {
    throw new UnauthorizedError('Access token không đúng định dạng')
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: { id: true, role: true, email: true, tokenVersion: true, status: true },
  })

  if (!user) {
    throw new UnauthorizedError('Tài khoản không tồn tại')
  }
  if (user.status !== 'ACTIVE') {
    throw new ForbiddenError('Tài khoản của bạn đang bị tạm khóa hoặc vô hiệu hóa')
  }
  if (user.tokenVersion !== payload.tokenVersion) {
    throw new UnauthorizedError('Phiên đăng nhập đã bị thu hồi. Vui lòng đăng nhập lại')
  }
  if (typeof payload.sid === 'string' && payload.sid && (await isSessionRevoked(payload.sid))) {
    throw new UnauthorizedError('Phiên đăng nhập đã bị thu hồi. Vui lòng đăng nhập lại')
  }

  return {
    userId: user.id,
    role: user.role,
    tokenVersion: user.tokenVersion,
    email: user.email,
  }
}

export const requireAuth = async (req: Request, _res: Response, next: NextFunction) => {
  const token = extractAccessToken(req)
  if (!token) {
    throw new UnauthorizedError('Vui lòng đăng nhập để thực hiện thao tác này')
  }
  req.user = await resolveAuthenticatedUser(token)
  next()
}

export const authGuard = requireAuth

export const optionalAuth = async (req: Request, _res: Response, next: NextFunction) => {
  const token = extractAccessToken(req)
  if (!token) {
    return next()
  }
  try {
    req.user = await resolveAuthenticatedUser(token)
  } catch {
    // Guest request - continue without auth context
  }
  next()
}
