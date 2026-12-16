import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import {
  sendPaginated,
  sendSuccess,
} from '@/middlewares/interceptors/transform.interceptor'
import * as venueProductService from './venue-product.service'
import type {
  AssignVenueProductBodyInput,
  ListVenueProductsQueryInput,
  UpdateVenueProductBodyInput,
} from './venue-product.schema'

export async function listByVenue(req: Request, res: Response) {
  const actor = req.user ? { userId: req.user.userId, role: req.user.role } : undefined
  const result = await venueProductService.listVenueProducts(
    Number(req.params.venueId),
    req.query as unknown as ListVenueProductsQueryInput,
    actor,
  )
  return sendPaginated(res, result.items, result.pagination)
}

export async function assign(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await venueProductService.assignProductToVenue(
    req.body as AssignVenueProductBodyInput,
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data, 201)
}

export async function update(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await venueProductService.updateVenueProduct(
    Number(req.params.venueProductId),
    req.body as UpdateVenueProductBodyInput,
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function remove(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const result = await venueProductService.removeVenueProduct(
    Number(req.params.venueProductId),
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, result)
}
