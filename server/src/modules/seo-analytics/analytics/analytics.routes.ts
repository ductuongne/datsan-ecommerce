import { Router } from 'express'
import { optionalAuth, requireAuth } from '@/middlewares/guards/auth.guard'
import { requireAdmin, requirePartnerOrAdmin } from '@/middlewares/guards/role.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import {
  analyticsEventLimiter,
  generalApiLimiter,
} from '@/middlewares/rate-limit.middleware'
import * as analyticsController from './analytics.controller'
import {
  dashboardFilterQuerySchema,
  funnelQuerySchema,
  heatmapQuerySchema,
  recentEventsQuerySchema,
  revenueBreakdownQuerySchema,
  safetyFilterQuerySchema,
  trackEventBodySchema,
  trafficDailyQuerySchema,
} from './analytics.schema'

export const analyticsRouter = Router()

// Public / optionalAuth: Ghi nhận sự kiện hành vi người dùng (Page View, View Venue, Add to Cart...)
analyticsRouter.post(
  '/events',
  analyticsEventLimiter,
  optionalAuth,
  validateRequest({ body: trackEventBodySchema }),
  analyticsController.trackEvent,
)

// Dashboard BI Routes (Partner xem dữ liệu sân/shop của mình, Admin xem toàn sàn)
analyticsRouter.get(
  '/overview',
  generalApiLimiter,
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ query: dashboardFilterQuerySchema }),
  analyticsController.overview,
)
analyticsRouter.get(
  '/revenue-breakdown',
  generalApiLimiter,
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ query: revenueBreakdownQuerySchema }),
  analyticsController.revenueBreakdown,
)
analyticsRouter.get(
  '/heatmap',
  generalApiLimiter,
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ query: heatmapQuerySchema }),
  analyticsController.heatmap,
)
analyticsRouter.get(
  '/districts',
  generalApiLimiter,
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ query: dashboardFilterQuerySchema }),
  analyticsController.districts,
)
analyticsRouter.get(
  '/utm-attribution',
  generalApiLimiter,
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ query: dashboardFilterQuerySchema }),
  analyticsController.utmAttribution,
)

// Admin-only BI & Operational Safety Monitoring
analyticsRouter.get(
  '/funnel',
  generalApiLimiter,
  requireAuth,
  requireAdmin,
  validateRequest({ query: funnelQuerySchema }),
  analyticsController.funnel,
)
analyticsRouter.get(
  '/operational-safety',
  generalApiLimiter,
  requireAuth,
  requireAdmin,
  validateRequest({ query: safetyFilterQuerySchema }),
  analyticsController.operationalSafety,
)
analyticsRouter.get(
  '/seo-performance',
  generalApiLimiter,
  requireAuth,
  requireAdmin,
  validateRequest({ query: safetyFilterQuerySchema }),
  analyticsController.seoPerformance,
)
analyticsRouter.get(
  '/traffic-daily',
  generalApiLimiter,
  requireAuth,
  requireAdmin,
  validateRequest({ query: trafficDailyQuerySchema }),
  analyticsController.trafficDaily,
)
analyticsRouter.get(
  '/customers',
  generalApiLimiter,
  requireAuth,
  requireAdmin,
  validateRequest({ query: safetyFilterQuerySchema }),
  analyticsController.customers,
)
analyticsRouter.get(
  '/recent-events',
  generalApiLimiter,
  requireAuth,
  requireAdmin,
  validateRequest({ query: recentEventsQuerySchema }),
  analyticsController.recentEvents,
)
