import { Request, Response, NextFunction } from 'express'
import { prisma } from '@/database/prisma'
import {
  SecurityActionType,
  SeverityLevel,
  UserRole,
} from '@/generated/prisma/client'
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '@/common/errors'
import { extractClientIp } from '@/common/helpers'

type OwnedResource = 'Venue' | 'Shop' | 'Product' | 'Order'

export const requireOwnership = (resource: OwnedResource, paramName: string) => {
  return async (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      throw new UnauthorizedError('Chưa xác thực người dùng')
    }

    // ADMIN vượt qua kiểm tra sở hữu
    if (req.user.role === UserRole.ADMIN) {
      return next()
    }

    const resourceId = Number(req.params[paramName])
    if (!Number.isInteger(resourceId) || resourceId <= 0) {
      throw new BadRequestError(`Tham số ${paramName} không hợp lệ`)
    }

    let ownerId: number | null = null

    if (resource === 'Venue') {
      const venue = await prisma.venue.findUnique({
        where: { id: resourceId },
        select: { ownerId: true },
      })
      ownerId = venue?.ownerId ?? null
    } else if (resource === 'Shop') {
      const shop = await prisma.shop.findUnique({
        where: { id: resourceId },
        select: { ownerId: true },
      })
      ownerId = shop?.ownerId ?? null
    } else if (resource === 'Product') {
      const product = await prisma.product.findUnique({
        where: { id: resourceId },
        select: { shop: { select: { ownerId: true } } },
      })
      ownerId = product?.shop.ownerId ?? null
    } else if (resource === 'Order') {
      const order = await prisma.order.findUnique({
        where: { id: resourceId },
        select: { shop: { select: { ownerId: true } } },
      })
      ownerId = order?.shop.ownerId ?? null
    }

    if (ownerId === null) {
      throw new NotFoundError(`${resource} #${resourceId} không tồn tại`)
    }

    if (ownerId !== req.user.userId) {
      // Ghi nhận nỗ lực vượt quyền vào bảng SecurityAuditLog
      await prisma.securityAuditLog
        .create({
          data: {
            userId: req.user.userId,
            actionType: SecurityActionType.ABAC_DENIED,
            ipAddress: extractClientIp(req.headers['x-forwarded-for'], req.ip),
            userAgent: String(req.headers['user-agent'] || 'unknown'),
            targetEntity: resource,
            targetId: resourceId,
            details: `User #${req.user.userId} attempted unauthorized ${req.method} on ${resource} #${resourceId} owned by User #${ownerId}`,
            severity: SeverityLevel.WARNING,
          },
        })
        .catch(() => {})

      throw new ForbiddenError(`Bạn không sở hữu ${resource} này nên không thể thao tác`)
    }

    next()
  }
}