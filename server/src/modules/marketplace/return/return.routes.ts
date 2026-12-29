import { Router } from 'express'
import { requireAuth } from '@/middlewares/guards/auth.guard'
import { requirePartnerOrAdmin } from '@/middlewares/guards/role.guard'
import { idempotencyMiddleware } from '@/middlewares/idempotency.middleware'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter } from '@/middlewares/rate-limit.middleware'
import * as returnController from './return.controller'
import {
  approveReturnBodySchema,
  createReturnRequestBodySchema,
  listReturnRequestsQuerySchema,
  rejectReturnBodySchema,
  returnIdParamsSchema,
} from './return.schema'

export const returnRouter = Router()

returnRouter.use(generalApiLimiter, requireAuth)

returnRouter.get(
  '/',
  validateRequest({ query: listReturnRequestsQuerySchema }),
  returnController.list,
)
returnRouter.post(
  '/',
  validateRequest({ body: createReturnRequestBodySchema }),
  idempotencyMiddleware,
  returnController.create,
)
returnRouter.get(
  '/:returnId',
  validateRequest({ params: returnIdParamsSchema }),
  returnController.getById,
)
returnRouter.patch(
  '/:returnId/cancel',
  validateRequest({ params: returnIdParamsSchema }),
  returnController.cancel,
)
returnRouter.patch(
  '/:returnId/approve',
  requirePartnerOrAdmin,
  validateRequest({ params: returnIdParamsSchema, body: approveReturnBodySchema }),
  idempotencyMiddleware,
  returnController.approve,
)
returnRouter.patch(
  '/:returnId/reject',
  requirePartnerOrAdmin,
  validateRequest({ params: returnIdParamsSchema, body: rejectReturnBodySchema }),
  returnController.reject,
)
