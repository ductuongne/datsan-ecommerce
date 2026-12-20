import { Router } from 'express'
import { optionalAuth, requireAuth } from '@/middlewares/guards/auth.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter } from '@/middlewares/rate-limit.middleware'
import * as teamMatchController from './team-match.controller'
import {
  applyShareVoucherBodySchema,
  attachBookingBodySchema,
  createTeamMatchBodySchema,
  inviteCodeParamSchema,
  joinMatchBodySchema,
  listMyMatchesQuerySchema,
  listPublicMatchesQuerySchema,
  matchIdParamSchema,
} from './team-match.schema'

export const teamMatchRouter = Router()

teamMatchRouter.use(generalApiLimiter)

teamMatchRouter.post(
  '/',
  requireAuth,
  validateRequest({ body: createTeamMatchBodySchema }),
  teamMatchController.create,
)

teamMatchRouter.get(
  '/',
  validateRequest({ query: listPublicMatchesQuerySchema }),
  teamMatchController.listPublic,
)

teamMatchRouter.get(
  '/mine',
  requireAuth,
  validateRequest({ query: listMyMatchesQuerySchema }),
  teamMatchController.listMine,
)

teamMatchRouter.get(
  '/invite/:inviteCode',
  optionalAuth,
  validateRequest({ params: inviteCodeParamSchema }),
  teamMatchController.getByInviteCode,
)

teamMatchRouter.post(
  '/invite/:inviteCode/join',
  requireAuth,
  validateRequest({ params: inviteCodeParamSchema, body: joinMatchBodySchema }),
  teamMatchController.join,
)

teamMatchRouter.post(
  '/:id/leave',
  requireAuth,
  validateRequest({ params: matchIdParamSchema }),
  teamMatchController.leave,
)

teamMatchRouter.patch(
  '/:id/cancel',
  requireAuth,
  validateRequest({ params: matchIdParamSchema }),
  teamMatchController.cancel,
)

teamMatchRouter.post(
  '/:id/booking',
  requireAuth,
  validateRequest({ params: matchIdParamSchema, body: attachBookingBodySchema }),
  teamMatchController.attachBooking,
)

teamMatchRouter.delete(
  '/:id/booking',
  requireAuth,
  validateRequest({ params: matchIdParamSchema }),
  teamMatchController.detachBooking,
)

teamMatchRouter.post(
  '/:id/my-share/voucher',
  requireAuth,
  validateRequest({ params: matchIdParamSchema, body: applyShareVoucherBodySchema }),
  teamMatchController.applyShareVoucher,
)
