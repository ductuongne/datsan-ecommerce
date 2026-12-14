import { Router } from 'express'
import { seoArticleRouter } from './seo-article/seo-article.routes'

export const seoAnalyticsRouter = Router()

seoAnalyticsRouter.use('/articles', seoArticleRouter)
