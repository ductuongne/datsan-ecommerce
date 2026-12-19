import { Router } from 'express'
import { optionalAuth, requireAuth } from '@/middlewares/guards/auth.guard'
import { requireOwnership } from '@/middlewares/guards/abac.guard'
import { requireAdmin, requirePartnerOrAdmin } from '@/middlewares/guards/role.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter } from '@/middlewares/rate-limit.middleware'
import * as venueController from './venue.controller'
import {
  adminVenueStatusBodySchema,
  createVenueBodySchema,
  listMyVenuesQuerySchema,
  listVenuesQuerySchema,
  mapClustersQuerySchema,
  mapMetaQuerySchema,
  mapPinsQuerySchema,
  mapVenueDetailQuerySchema,
  updateVenueBodySchema,
  venueIdParamSchema,
  venueSlugParamSchema,
} from './venue.schema'

export const venueRouter = Router()

venueRouter.get(
  '/',
  generalApiLimiter,
  optionalAuth,
  validateRequest({ query: listVenuesQuerySchema }),
  venueController.list,
)

// Đặt /mine TRƯỚC /:slug để không bị match nhầm thành slug = "mine"
venueRouter.get(
  '/mine',
  generalApiLimiter,
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ query: listMyVenuesQuerySchema }),
  venueController.listMine,
)

venueRouter.get(
  '/map/meta',
  generalApiLimiter,
  validateRequest({ query: mapMetaQuerySchema }),
  venueController.getMapMeta,
)
venueRouter.get(
  '/map/pins',
  generalApiLimiter,
  validateRequest({ query: mapPinsQuerySchema }),
  venueController.listMapPins,
)
venueRouter.get(
  '/map/clusters',
  generalApiLimiter,
  validateRequest({ query: mapClustersQuerySchema }),
  venueController.listMapClusters,
)
venueRouter.get(
  '/map/ip-location',
  generalApiLimiter,
  venueController.getIpLocation,
)
venueRouter.get(
  '/map/:id/detail',
  generalApiLimiter,
  validateRequest({
    params: venueIdParamSchema,
    query: mapVenueDetailQuerySchema,
  }),
  venueController.getMapDetail,
)

venueRouter.get(
  '/:slug',
  generalApiLimiter,
  optionalAuth,
  validateRequest({ params: venueSlugParamSchema }),
  venueController.getBySlug,
)

venueRouter.post(
  '/',
  generalApiLimiter,
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ body: createVenueBodySchema }),
  venueController.create,
)

venueRouter.patch(
  '/:id',
  generalApiLimiter,
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ params: venueIdParamSchema, body: updateVenueBodySchema }),
  requireOwnership('Venue', 'id'),
  venueController.update,
)

venueRouter.patch(
  '/:id/status',
  generalApiLimiter,
  requireAuth,
  requireAdmin,
  validateRequest({ params: venueIdParamSchema, body: adminVenueStatusBodySchema }),
  venueController.updateStatus,
)
