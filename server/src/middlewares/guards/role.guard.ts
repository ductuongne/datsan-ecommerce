import { Request, Response, NextFunction } from 'express'
import { UserRole } from '@/generated/prisma/client'
import { ForbiddenError, UnauthorizedError } from '@/common/errors'

export const roleGuard = (...allowedRoles: UserRole[]) => {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      throw new UnauthorizedError('Chưa xác thực người dùng')
    }
    if (!allowedRoles.includes(req.user.role)) {
      throw new ForbiddenError('Bạn không có quyền truy cập chức năng này')
    }
    next()
  }
}

export const requireRole = roleGuard
export const requireAdmin = roleGuard(UserRole.ADMIN)
export const requirePartner = roleGuard(UserRole.PARTNER)
export const requirePartnerOrAdmin = roleGuard(UserRole.PARTNER, UserRole.ADMIN)