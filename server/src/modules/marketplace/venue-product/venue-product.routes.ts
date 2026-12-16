import { Router } from 'express'
import { optionalAuth, requireAuth } from '@/middlewares/guards/auth.guard'
import { requirePartnerOrAdmin } from '@/middlewares/guards/role.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter } from '@/middlewares/rate-limit.middleware'
import * as venueProductController from './venue-product.controller'
import {
  assignVenueProductBodySchema,
  listVenueProductsQuerySchema,
  updateVenueProductBodySchema,
  venueIdParamsSchema,
  venueProductIdParamsSchema,
} from './venue-product.schema'

export const venueProductRouter = Router()

venueProductRouter.use(generalApiLimiter)

// Public / optionalAuth: trang chi tiết sân xem danh sách sản phẩm bán tại quầy & cho thuê
venueProductRouter.get(
  '/venues/:venueId',
  optionalAuth,
  validateRequest({ params: venueIdParamsSchema, query: listVenueProductsQuerySchema }),
  venueProductController.listByVenue,
)

// Partner (chủ cụm sân) & Admin routes
venueProductRouter.post(
  '/',
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ body: assignVenueProductBodySchema }),
  venueProductController.assign,
)
venueProductRouter.put(
  '/:venueProductId',
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ params: venueProductIdParamsSchema, body: updateVenueProductBodySchema }),
  venueProductController.update,
)
venueProductRouter.delete(
  '/:venueProductId',
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ params: venueProductIdParamsSchema }),
  venueProductController.remove,
)
