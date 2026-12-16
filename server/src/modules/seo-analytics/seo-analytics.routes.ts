import { Router } from 'express'
import { seoArticleRouter } from './seo-article/seo-article.routes'
import { analyticsRouter } from './analytics/analytics.routes'

export const seoAnalyticsRouter = Router()

seoAnalyticsRouter.use('/articles', seoArticleRouter)
seoAnalyticsRouter.use('/analytics', analyticsRouter)
