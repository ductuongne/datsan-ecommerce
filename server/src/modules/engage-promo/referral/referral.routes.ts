import { Router } from 'express'
import { requireAuth } from '@/middlewares/guards/auth.guard'
import { requireAdmin } from '@/middlewares/guards/role.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter } from '@/middlewares/rate-limit.middleware'
import * as referralController from './referral.controller'
import { getMyReferralsQuerySchema, referralCodeParamsSchema } from './referral.schema'

export const referralRouter = Router()

referralRouter.use(generalApiLimiter)

// Private: Xem link giới thiệu cá nhân & danh sách bạn bè đã mời
referralRouter.get(
  '/me',
  requireAuth,
  validateRequest({ query: getMyReferralsQuerySchema }),
  referralController.getMyReferral,
)

// Admin: Thống kê Referral toàn sàn (đặt TRƯỚC /:code/click)
referralRouter.get(
  '/admin/overview',
  requireAuth,
  requireAdmin,
  referralController.getAdminOverview,
)

// Public: Đếm lượt click link giới thiệu (?ref=...)
referralRouter.post(
  '/:code/click',
  validateRequest({ params: referralCodeParamsSchema }),
  referralController.trackClick,
)
