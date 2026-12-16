import { Router } from 'express'
import { SecurityActionType, SeverityLevel } from '@/generated/prisma/client'
import { optionalAuth, requireAuth } from '@/middlewares/guards/auth.guard'
import { requireOwnership } from '@/middlewares/guards/abac.guard'
import { requireAdmin, requirePartnerOrAdmin } from '@/middlewares/guards/role.guard'
import { auditAction } from '@/middlewares/interceptors/audit-log.interceptor'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter } from '@/middlewares/rate-limit.middleware'
import * as shopController from './shop.controller'
import {
  createShopBodySchema,
  listShopsQuerySchema,
  nearbyShopsQuerySchema,
  shopIdParamsSchema,
  shopSlugParamsSchema,
  updateShopBodySchema,
  updateShopCommissionBodySchema,
  updateShopStatusBodySchema,
} from './shop.schema'

export const shopRouter = Router()

shopRouter.use(generalApiLimiter)

// Public / optionalAuth routes (đặt /nearby, /me, /slug/:slug TRƯỚC /:shopId)
shopRouter.get(
  '/',
  optionalAuth,
  validateRequest({ query: listShopsQuerySchema }),
  shopController.list,
)
shopRouter.get(
  '/nearby',
  validateRequest({ query: nearbyShopsQuerySchema }),
  shopController.nearby,
)
shopRouter.get('/me', requireAuth, requirePartnerOrAdmin, shopController.getMyShop)
shopRouter.get(
  '/slug/:slug',
  optionalAuth,
  validateRequest({ params: shopSlugParamsSchema }),
  shopController.getBySlug,
)
shopRouter.get(
  '/:shopId',
  optionalAuth,
  validateRequest({ params: shopIdParamsSchema }),
  shopController.getById,
)

// Partner & Admin routes
shopRouter.post(
  '/',
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ body: createShopBodySchema }),
  shopController.create,
)
shopRouter.put(
  '/:shopId',
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ params: shopIdParamsSchema, body: updateShopBodySchema }),
  requireOwnership('Shop', 'shopId'),
  shopController.update,
)

// Admin governance routes
shopRouter.patch(
  '/:shopId/status',
  requireAuth,
  requireAdmin,
  validateRequest({ params: shopIdParamsSchema, body: updateShopStatusBodySchema }),
  shopController.updateStatus,
)
shopRouter.patch(
  '/:shopId/commission',
  requireAuth,
  requireAdmin,
  validateRequest({ params: shopIdParamsSchema, body: updateShopCommissionBodySchema }),
  auditAction(SecurityActionType.UPDATE_COMMISSION, 'Shop', SeverityLevel.WARNING, 'shopId'),
  shopController.updateCommission,
)
