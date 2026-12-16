import { Router } from 'express'
import { optionalAuth, requireAuth } from '@/middlewares/guards/auth.guard'
import { requireAdmin } from '@/middlewares/guards/role.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter } from '@/middlewares/rate-limit.middleware'
import * as categoryController from './category.controller'
import {
  categoryParamsSchema,
  createCategoryBodySchema,
  getCategoriesQuerySchema,
  updateCategoryBodySchema,
} from './category.schema'

export const categoryRouter = Router()

categoryRouter.use(generalApiLimiter)

// Public routes (optionalAuth để ADMIN có thể xem danh mục ẩn khi truyền includeHidden=true)
categoryRouter.get(
  '/',
  optionalAuth,
  validateRequest({ query: getCategoriesQuerySchema }),
  categoryController.list,
)
categoryRouter.get(
  '/:categoryId',
  optionalAuth,
  validateRequest({ params: categoryParamsSchema }),
  categoryController.getById,
)

// Admin routes
categoryRouter.post(
  '/',
  requireAuth,
  requireAdmin,
  validateRequest({ body: createCategoryBodySchema }),
  categoryController.create,
)
categoryRouter.put(
  '/:categoryId',
  requireAuth,
  requireAdmin,
  validateRequest({ params: categoryParamsSchema, body: updateCategoryBodySchema }),
  categoryController.update,
)
categoryRouter.delete(
  '/:categoryId',
  requireAuth,
  requireAdmin,
  validateRequest({ params: categoryParamsSchema }),
  categoryController.remove,
)
