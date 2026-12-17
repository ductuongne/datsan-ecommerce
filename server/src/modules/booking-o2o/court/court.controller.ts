import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import { sendSuccess } from '@/middlewares/interceptors/transform.interceptor'
import * as courtService from './court.service'
import type {
  AvailabilityQueryInput,
  CreateCourtBodyInput,
  ListVenueCourtsQueryInput,
  UpdateCourtBodyInput,
} from './court.schema'

export async function create(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await courtService.createCourt(
    req.body as CreateCourtBodyInput,
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data, 201)
}

export async function update(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await courtService.updateCourt(
    Number(req.params.id),
    req.body as UpdateCourtBodyInput,
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function listByVenue(req: Request, res: Response) {
  const actor = req.user
    ? { userId: req.user.userId, role: req.user.role }
    : undefined
  const data = await courtService.listCourtsOfVenue(
    Number(req.params.venueId),
    req.query as unknown as ListVenueCourtsQueryInput,
    actor,
  )
  return sendSuccess(res, data)
}

export async function getAvailability(req: Request, res: Response) {
  const data = await courtService.getVenueAvailability(
    Number(req.params.venueId),
    req.query as unknown as AvailabilityQueryInput,
  )
  return sendSuccess(res, data)
}
