import { Router } from 'express'
import { optionalAuth, requireAuth } from '@/middlewares/guards/auth.guard'
import { requirePartnerOrAdmin } from '@/middlewares/guards/role.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter } from '@/middlewares/rate-limit.middleware'
import * as courtController from './court.controller'
import {
  availabilityQuerySchema,
  courtIdParamSchema,
  createCourtBodySchema,
  listVenueCourtsQuerySchema,
  updateCourtBodySchema,
  venueIdParamSchema,
} from './court.schema'

export const courtRouter = Router()

courtRouter.use(generalApiLimiter)

courtRouter.post(
  '/',
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ body: createCourtBodySchema }),
  courtController.create,
)

courtRouter.patch(
  '/:id',
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ params: courtIdParamSchema, body: updateCourtBodySchema }),
  courtController.update,
)

export const venueCourtRouter = Router()

venueCourtRouter.get(
  '/:venueId/courts',
  generalApiLimiter,
  optionalAuth,
  validateRequest({ params: venueIdParamSchema, query: listVenueCourtsQuerySchema }),
  courtController.listByVenue,
)

venueCourtRouter.get(
  '/:venueId/availability',
  generalApiLimiter,
  validateRequest({ params: venueIdParamSchema, query: availabilityQuerySchema }),
  courtController.getAvailability,
)
