import { Router } from 'express'
import { optionalAuth, requireAuth } from '@/middlewares/guards/auth.guard'
import { requireOwnership } from '@/middlewares/guards/abac.guard'
import { requirePartnerOrAdmin } from '@/middlewares/guards/role.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter } from '@/middlewares/rate-limit.middleware'
import * as productController from './product.controller'
import {
  createProductBodySchema,
  listProductsQuerySchema,
  productIdParamsSchema,
  productSlugParamsSchema,
  updateProductBodySchema,
} from './product.schema'

export const productRouter = Router()

productRouter.use(generalApiLimiter)

// Public / optionalAuth routes (đặt /slug/:slug TRƯỚC /:productId)
productRouter.get(
  '/',
  optionalAuth,
  validateRequest({ query: listProductsQuerySchema }),
  productController.list,
)
productRouter.get(
  '/slug/:slug',
  optionalAuth,
  validateRequest({ params: productSlugParamsSchema }),
  productController.getBySlug,
)
productRouter.get(
  '/:productId',
  optionalAuth,
  validateRequest({ params: productIdParamsSchema }),
  productController.getById,
)

// Partner (Shop của mình) & Admin routes
productRouter.post(
  '/',
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ body: createProductBodySchema }),
  productController.create,
)
productRouter.put(
  '/:productId',
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ params: productIdParamsSchema, body: updateProductBodySchema }),
  requireOwnership('Product', 'productId'),
  productController.update,
)
productRouter.delete(
  '/:productId',
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ params: productIdParamsSchema }),
  requireOwnership('Product', 'productId'),
  productController.remove,
)
