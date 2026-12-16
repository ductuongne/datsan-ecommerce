import { Router } from 'express'
import { analyticsRouter } from './analytics/analytics.routes'

export const seoAnalyticsRouter = Router()

seoAnalyticsRouter.use('/analytics', analyticsRouter)
