import { Router } from 'express'
import { optionalAuth, requireAuth } from '@/middlewares/guards/auth.guard'
import { requirePartnerOrAdmin } from '@/middlewares/guards/role.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter } from '@/middlewares/rate-limit.middleware'
import * as voucherController from './voucher.controller'
import {
  createVoucherBodySchema,
  listEligibleVouchersQuerySchema,
  listVouchersQuerySchema,
  updateVoucherBodySchema,
  validateVoucherBodySchema,
  voucherParamsSchema,
} from './voucher.schema'

export const voucherRouter = Router()

voucherRouter.use(generalApiLimiter)

// Public / optionalAuth: xem danh sách voucher công khai (Admin/Partner truyền includeAll=true để xem quản trị)
voucherRouter.get(
  '/',
  optionalAuth,
  validateRequest({ query: listVouchersQuerySchema }),
  voucherController.list,
)

// Authenticated user: xem voucher cá nhân (thưởng giới thiệu...) và kiểm tra/tính giảm giá trước checkout
voucherRouter.get('/my', requireAuth, voucherController.listMyVouchers)
voucherRouter.get(
  '/eligible',
  optionalAuth,
  validateRequest({ query: listEligibleVouchersQuerySchema }),
  voucherController.listEligible,
)
voucherRouter.post(
  '/validate',
  requireAuth,
  validateRequest({ body: validateVoucherBodySchema }),
  voucherController.validate,
)

voucherRouter.get(
  '/:voucherId',
  optionalAuth,
  validateRequest({ params: voucherParamsSchema }),
  voucherController.getById,
)

// Partner (Shop của mình) & Admin
voucherRouter.post(
  '/',
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ body: createVoucherBodySchema }),
  voucherController.create,
)

voucherRouter.put(
  '/:voucherId',
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ params: voucherParamsSchema, body: updateVoucherBodySchema }),
  voucherController.update,
)

voucherRouter.delete(
  '/:voucherId',
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ params: voucherParamsSchema }),
  voucherController.remove,
)
