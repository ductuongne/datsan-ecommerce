import { Request, Response, NextFunction } from 'express'
import jwt from 'jsonwebtoken'
import { envConfig } from '@/config/env.config'
import { prisma } from '@/database/prisma'
import { UnauthorizedError, ForbiddenError } from '@/common/errors'
import type { AccessTokenPayload } from '@/types/express'

const extractBearerToken = (req: Request): string | null => {
  const authHeader = req.headers.authorization
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null
  }
  return authHeader.slice(7).trim()
}

export const requireAuth = async (req: Request, _res: Response, next: NextFunction) => {
  const token = extractBearerToken(req)
  if (!token) {
    throw new UnauthorizedError('Vui lòng đăng nhập để thực hiện thao tác này')
  }

  let payload: AccessTokenPayload
  try {
    payload = jwt.verify(token, envConfig.ACCESS_TOKEN_SECRET) as AccessTokenPayload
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

  req.user = {
    userId: user.id,
    role: user.role,
    tokenVersion: user.tokenVersion,
    email: user.email,
  }

  next()
}

export const authGuard = requireAuth

export const optionalAuth = async (req: Request, _res: Response, next: NextFunction) => {
  const token = extractBearerToken(req)
  if (!token) {
    return next()
  }

  try {
    const payload = jwt.verify(token, envConfig.ACCESS_TOKEN_SECRET) as AccessTokenPayload
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, role: true, email: true, tokenVersion: true, status: true },
    })

    if (user && user.status === 'ACTIVE' && user.tokenVersion === payload.tokenVersion) {
      req.user = {
        userId: user.id,
        role: user.role,
        tokenVersion: user.tokenVersion,
        email: user.email,
      }
    }
  } catch {
    // Khách vãng lai (Guest) — bỏ qua lỗi token để vẫn xem sân/giỏ hàng theo sessionId
  }

  next()
}