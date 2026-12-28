import { Router } from 'express'
import { requireAuth } from '@/middlewares/guards/auth.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import {
  aiAssistantLimiter,
  generalApiLimiter,
} from '@/middlewares/rate-limit.middleware'
import * as assistantController from './assistant.controller'
import {
  askAssistantBodySchema,
  recommendationsQuerySchema,
} from './assistant.schema'

export const assistantRouter = Router()

assistantRouter.use(generalApiLimiter)

assistantRouter.get(
  '/recommendations',
  validateRequest({ query: recommendationsQuerySchema }),
  assistantController.recommendations,
)

assistantRouter.get('/session', requireAuth, assistantController.getSession)

assistantRouter.post(
  '/ask',
  requireAuth,
  aiAssistantLimiter,
  validateRequest({ body: askAssistantBodySchema }),
  assistantController.ask,
)