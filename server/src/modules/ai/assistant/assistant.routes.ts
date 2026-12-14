import { Router } from 'express'
import { requireAuth } from '@/middlewares/guards/auth.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter } from '@/middlewares/rate-limit.middleware'
import * as assistantController from './assistant.controller'
import {
  askAssistantBodySchema,
  recommendationsQuerySchema,
} from './assistant.schema'

export const assistantRouter = Router()

assistantRouter.use(generalApiLimiter)

// Public: Gợi ý nhanh sân & dụng cụ nổi bật theo bộ lọc
assistantRouter.get(
  '/recommendations',
  validateRequest({ query: recommendationsQuerySchema }),
  assistantController.recommendations,
)

// Authenticated: Lấy phiên chat AI hiện tại & gửi câu hỏi tư vấn
assistantRouter.get('/session', requireAuth, assistantController.getSession)
assistantRouter.post(
  '/ask',
  requireAuth,
  validateRequest({ body: askAssistantBodySchema }),
  assistantController.ask,
)
