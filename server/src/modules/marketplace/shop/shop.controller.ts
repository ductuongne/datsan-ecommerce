import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import {
  sendPaginated,
  sendSuccess,
} from '@/middlewares/interceptors/transform.interceptor'
import * as shopService from './shop.service'
import type {
  CreateShopBodyInput,
  ListShopsQueryInput,
  NearbyShopsQueryInput,
  UpdateShopBodyInput,
  UpdateShopCommissionBodyInput,
  UpdateShopStatusBodyInput,
} from './shop.schema'

export async function list(req: Request, res: Response) {
  const actor = req.user ? { userId: req.user.userId, role: req.user.role } : undefined
  const result = await shopService.listShops(
    req.query as unknown as ListShopsQueryInput,
    actor,
  )
  return sendPaginated(res, result.items, result.pagination)
}

export async function nearby(req: Request, res: Response) {
  const result = await shopService.findNearbyShops(
    req.query as unknown as NearbyShopsQueryInput,
  )
  return sendPaginated(res, result.items, result.pagination)
}

export async function getMyShop(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await shopService.getMyShop(req.user.userId)
  return sendSuccess(res, data)
}

export async function getBySlug(req: Request, res: Response) {
  const actor = req.user ? { userId: req.user.userId, role: req.user.role } : undefined
  const data = await shopService.getShopBySlug(String(req.params.slug), actor)
  return sendSuccess(res, data)
}

export async function getById(req: Request, res: Response) {
  const actor = req.user ? { userId: req.user.userId, role: req.user.role } : undefined
  const data = await shopService.getShopById(Number(req.params.shopId), actor)
  return sendSuccess(res, data)
}

export async function create(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await shopService.createShop(req.body as CreateShopBodyInput, {
    userId: req.user.userId,
    role: req.user.role,
  })
  return sendSuccess(res, data, 201)
}

export async function update(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await shopService.updateShop(
    Number(req.params.shopId),
    req.body as UpdateShopBodyInput,
    { userId: req.user.userId, role: req.user.role },
  )
  return sendSuccess(res, data)
}

export async function updateStatus(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await shopService.updateShopStatus(
    Number(req.params.shopId),
    req.body as UpdateShopStatusBodyInput,
    req.user.userId,
    req,
  )
  return sendSuccess(res, data)
}

export async function updateCommission(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const body = req.body as UpdateShopCommissionBodyInput
  const data = await shopService.updateShopCommission(
    Number(req.params.shopId),
    body.commissionRate,
    req.user.userId,
    req,
  )
  return sendSuccess(res, data)
}
