import { Router } from 'express'
import { requireAuth } from '@/middlewares/guards/auth.guard'
import { requireOwnership } from '@/middlewares/guards/abac.guard'
import { requireAdmin, requirePartnerOrAdmin } from '@/middlewares/guards/role.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter } from '@/middlewares/rate-limit.middleware'
import { idempotencyMiddleware } from '@/middlewares/idempotency.middleware'
import * as bookingController from './booking.controller'
import {
  bookingIdParamSchema,
  cancelBookingBodySchema,
  checkinBodySchema,
  createBookingBodySchema,
  forceCancelBookingBodySchema,
  listAdminBookingsQuerySchema,
  listMyBookingsQuerySchema,
  listVenueBookingsQuerySchema,
  venueIdParamSchema,
} from './booking.schema'

export const bookingRouter = Router()

bookingRouter.get(
  '/',
  generalApiLimiter,
  requireAuth,
  requireAdmin,
  validateRequest({ query: listAdminBookingsQuerySchema }),
  bookingController.listAllForAdmin,
)

bookingRouter.post(
  '/',
  generalApiLimiter,
  requireAuth,
  validateRequest({ body: createBookingBodySchema }),
  idempotencyMiddleware,
  bookingController.create,
)

// Đặt /mine và /check-in TRƯỚC /:id
bookingRouter.get(
  '/mine',
  generalApiLimiter,
  requireAuth,
  validateRequest({ query: listMyBookingsQuerySchema }),
  bookingController.listMine,
)

bookingRouter.post(
  '/check-in',
  generalApiLimiter,
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ body: checkinBodySchema }),
  bookingController.checkIn,
)

bookingRouter.get(
  '/:id/ticket/pdf',
  generalApiLimiter,
  requireAuth,
  validateRequest({ params: bookingIdParamSchema }),
  bookingController.downloadTicketPdf,
)

bookingRouter.get(
  '/:id',
  generalApiLimiter,
  requireAuth,
  validateRequest({ params: bookingIdParamSchema }),
  bookingController.getDetail,
)

bookingRouter.patch(
  '/:id/cancel',
  generalApiLimiter,
  requireAuth,
  validateRequest({ params: bookingIdParamSchema, body: cancelBookingBodySchema }),
  bookingController.cancel,
)

bookingRouter.patch(
  '/:id/force-cancel',
  generalApiLimiter,
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ params: bookingIdParamSchema, body: forceCancelBookingBodySchema }),
  bookingController.forceCancel,
)

bookingRouter.patch(
  '/:id/complete',
  generalApiLimiter,
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ params: bookingIdParamSchema }),
  bookingController.complete,
)

export const venueBookingRouter = Router()

venueBookingRouter.get(
  '/:venueId/bookings',
  generalApiLimiter,
  requireAuth,
  requirePartnerOrAdmin,
  validateRequest({ params: venueIdParamSchema, query: listVenueBookingsQuerySchema }),
  requireOwnership('Venue', 'venueId'),
  bookingController.listByVenue,
)
