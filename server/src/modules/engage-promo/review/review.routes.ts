import { Router } from 'express'
import { optionalAuth, requireAuth } from '@/middlewares/guards/auth.guard'
import { requireAdmin, requirePartnerOrAdmin } from '@/middlewares/guards/role.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter } from '@/middlewares/rate-limit.middleware'
import * as reviewController from './review.controller'
import {
  createReviewBodySchema,
  listReviewsQuerySchema,
  replyReviewBodySchema,
  reviewIdParamsSchema,
  reviewSummaryQuerySchema,
  toggleReviewVisibilityBodySchema,
} from './review.schema'

export const reviewRouter = Router()

reviewRouter.use(generalApiLimiter)

// Public / optionalAuth routes (đặt /summary TRƯỚC /:reviewId)
reviewRouter.get(
  '/summary',
  validateRequest({ query: reviewSummaryQuerySchema }),
  reviewController.getSummary,
)
reviewRouter.get(
  '/',
  optionalAuth,
  validateRequest({ query: listReviewsQuerySchema }),
  reviewController.list,
)
reviewRouter.get(
  '/:reviewId',
  optionalAuth,
  validateRequest({ params: reviewIdParamsSchema }),
  reviewController.getById,
)

// Authenticated user: tạo đánh giá sau khi trải nghiệm sân / mua hàng
reviewRouter.post(
  '/',
  requireAuth,
  validateRequest({ body: createReviewBodySchema }),
  reviewController.create,
)

// Partner (chủ sân/chủ shop) & Admin: phản hồi đánh giá
reviewRouter.post(
  '/:reviewId/reply',
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ params: reviewIdParamsSchema, body: replyReviewBodySchema }),
  reviewController.reply,
)

// Admin: ẩn/hiện đánh giá vi phạm
reviewRouter.patch(
  '/:reviewId/visibility',
  requireAuth,
  requireAdmin,
  validateRequest({
    params: reviewIdParamsSchema,
    body: toggleReviewVisibilityBodySchema,
  }),
  reviewController.toggleVisibility,
)
