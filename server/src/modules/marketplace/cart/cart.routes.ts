import { Router } from 'express'
import { optionalAuth, requireAuth } from '@/middlewares/guards/auth.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter } from '@/middlewares/rate-limit.middleware'
import * as cartController from './cart.controller'
import {
  addCartItemBodySchema,
  cartItemKeySchema,
  updateCartItemBodySchema,
} from './cart.schema'

export const cartRouter = Router()

cartRouter.use(generalApiLimiter)

// Gộp giỏ Guest -> User (bắt buộc đăng nhập)
cartRouter.post('/merge', requireAuth, cartController.mergeCart)

// Các thao tác giỏ hàng hỗ trợ cả Guest (x-session-id) và User (optionalAuth)
cartRouter.get('/', optionalAuth, cartController.getCart)
cartRouter.post(
  '/items',
  optionalAuth,
  validateRequest({ body: addCartItemBodySchema }),
  cartController.addItem,
)
cartRouter.patch(
  '/items',
  optionalAuth,
  validateRequest({ body: updateCartItemBodySchema }),
  cartController.updateItem,
)
cartRouter.delete(
  '/items',
  optionalAuth,
  validateRequest({ body: cartItemKeySchema }),
  cartController.removeItem,
)
cartRouter.delete('/', optionalAuth, cartController.clearCart)
