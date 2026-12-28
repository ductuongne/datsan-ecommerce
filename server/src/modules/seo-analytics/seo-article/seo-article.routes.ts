import { Router } from 'express'
import { optionalAuth, requireAuth } from '@/middlewares/guards/auth.guard'
import { requireAdmin } from '@/middlewares/guards/role.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import {
  analyticsEventLimiter,
  generalApiLimiter,
} from '@/middlewares/rate-limit.middleware'
import * as seoArticleController from './seo-article.controller'
import {
  articleIdParamsSchema,
  articleSlugParamsSchema,
  createArticleBodySchema,
  listArticlesQuerySchema,
  seoLandingQuerySchema,
  updateArticleBodySchema,
  updateArticleStatusBodySchema,
} from './seo-article.schema'

export const seoArticleRouter = Router()

seoArticleRouter.use(generalApiLimiter)

// Public routes (đặt /sitemap và /slug/:slug TRƯỚC /:articleId)
seoArticleRouter.get('/sitemap', seoArticleController.sitemap)
seoArticleRouter.get('/sitemap/full', seoArticleController.sitemapFull)
seoArticleRouter.get(
  '/landing',
  validateRequest({ query: seoLandingQuerySchema }),
  seoArticleController.landing,
)
seoArticleRouter.get(
  '/',
  optionalAuth,
  validateRequest({ query: listArticlesQuerySchema }),
  seoArticleController.list,
)
seoArticleRouter.get(
  '/slug/:slug',
  optionalAuth,
  validateRequest({ params: articleSlugParamsSchema }),
  seoArticleController.getBySlug,
)
seoArticleRouter.post(
  '/slug/:slug/view',
  analyticsEventLimiter,
  optionalAuth,
  validateRequest({ params: articleSlugParamsSchema }),
  seoArticleController.recordView,
)
seoArticleRouter.get(
  '/:articleId',
  optionalAuth,
  validateRequest({ params: articleIdParamsSchema }),
  seoArticleController.getById,
)

// Admin routes
seoArticleRouter.post(
  '/',
  requireAuth,
  requireAdmin,
  validateRequest({ body: createArticleBodySchema }),
  seoArticleController.create,
)
seoArticleRouter.put(
  '/:articleId',
  requireAuth,
  requireAdmin,
  validateRequest({ params: articleIdParamsSchema, body: updateArticleBodySchema }),
  seoArticleController.update,
)
seoArticleRouter.patch(
  '/:articleId/status',
  requireAuth,
  requireAdmin,
  validateRequest({ params: articleIdParamsSchema, body: updateArticleStatusBodySchema }),
  seoArticleController.updateStatus,
)
seoArticleRouter.delete(
  '/:articleId',
  requireAuth,
  requireAdmin,
  validateRequest({ params: articleIdParamsSchema }),
  seoArticleController.remove,
)
