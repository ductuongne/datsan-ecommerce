import { Router } from 'express'
import { requireAuth } from '@/middlewares/guards/auth.guard'
import { requireOwnership } from '@/middlewares/guards/abac.guard'
import { requirePartnerOrAdmin } from '@/middlewares/guards/role.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter } from '@/middlewares/rate-limit.middleware'
import { idempotencyMiddleware } from '@/middlewares/idempotency.middleware'
import * as orderController from './order.controller'
import {
  cancelOrderBodySchema,
  createOrderBodySchema,
  listOrdersQuerySchema,
  orderIdParamsSchema,
  updateOrderStatusBodySchema,
} from './order.schema'

export const orderRouter = Router()

orderRouter.use(generalApiLimiter, requireAuth)

orderRouter.get(
  '/',
  validateRequest({ query: listOrdersQuerySchema }),
  orderController.list,
)
orderRouter.post(
  '/',
  validateRequest({ body: createOrderBodySchema }),
  idempotencyMiddleware,
  orderController.create,
)
orderRouter.get(
  '/:orderId/invoice/pdf',
  validateRequest({ params: orderIdParamsSchema }),
  orderController.downloadInvoicePdf,
)
orderRouter.get(
  '/:orderId',
  validateRequest({ params: orderIdParamsSchema }),
  orderController.getById,
)
orderRouter.post(
  '/:orderId/cancel',
  validateRequest({ params: orderIdParamsSchema, body: cancelOrderBodySchema }),
  orderController.cancel,
)
orderRouter.post(
  '/:orderId/confirm-received',
  validateRequest({ params: orderIdParamsSchema }),
  idempotencyMiddleware,
  orderController.confirmReceived,
)

// Chỉ chủ Shop của đơn hàng hoặc ADMIN được cập nhật trạng thái xử lý đơn
orderRouter.patch(
  '/:orderId/status',
  requirePartnerOrAdmin,
  validateRequest({ params: orderIdParamsSchema, body: updateOrderStatusBodySchema }),
  requireOwnership('Order', 'orderId'),
  orderController.updateStatus,
)
