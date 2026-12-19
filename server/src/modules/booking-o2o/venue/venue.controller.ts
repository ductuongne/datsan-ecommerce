import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import {
  sendPaginated,
  sendSuccess,
} from '@/middlewares/interceptors/transform.interceptor'
import * as venueService from './venue.service'
import type {
  AdminVenueStatusBodyInput,
  CreateVenueBodyInput,
  ListMyVenuesQueryInput,
  ListVenuesQueryInput,
  MapClustersQueryInput,
  MapMetaQueryInput,
  MapPinsQueryInput,
  MapVenueDetailQueryInput,
  UpdateVenueBodyInput,
} from './venue.schema'

export async function list(req: Request, res: Response) {
  const actor = req.user
    ? { userId: req.user.userId, role: req.user.role }
    : undefined
  const result = await venueService.listPublicVenues(
    req.query as unknown as ListVenuesQueryInput,
    actor,
  )
  return sendPaginated(res, result.items, result.pagination)
}

export async function listMine(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const result = await venueService.listMyVenues(
    req.user.userId,
    req.query as unknown as ListMyVenuesQueryInput,
  )
  return sendPaginated(res, result.items, result.pagination)
}

export async function getBySlug(req: Request, res: Response) {
  const actor = req.user
    ? { userId: req.user.userId, role: req.user.role }
    : undefined
  const data = await venueService.getVenueBySlug(String(req.params.slug), actor)
  return sendSuccess(res, data)
}

export async function create(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await venueService.createVenue(req.body as CreateVenueBodyInput, {
    userId: req.user.userId,
    role: req.user.role,
  })
  return sendSuccess(res, data, 201)
}

export async function update(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await venueService.updateVenue(
    Number(req.params.id),
    req.body as UpdateVenueBodyInput,
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function updateStatus(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await venueService.updateVenueStatusByAdmin(
    Number(req.params.id),
    req.body as AdminVenueStatusBodyInput,
    req.user.userId,
    req,
  )
  return sendSuccess(res, data)
}

export async function getMapMeta(req: Request, res: Response) {
  const data = await venueService.getMapMeta(
    req.query as unknown as MapMetaQueryInput,
  )
  return sendSuccess(res, data)
}

export async function listMapPins(req: Request, res: Response) {
  const data = await venueService.listMapVenuePins(
    req.query as unknown as MapPinsQueryInput,
  )
  return sendSuccess(res, data)
}

export async function getMapDetail(req: Request, res: Response) {
  const data = await venueService.getMapVenueDetail(
    Number(req.params.id),
    req.query as unknown as MapVenueDetailQueryInput,
  )
  return sendSuccess(res, data)
}

export async function listMapClusters(req: Request, res: Response) {
  const data = await venueService.getMapVenueClusters(
    req.query as unknown as MapClustersQueryInput,
  )
  return sendSuccess(res, data)
}

export async function getIpLocation(req: Request, res: Response) {
  const data = await venueService.estimateLocationByIp(req)
  return sendSuccess(res, data)
}
