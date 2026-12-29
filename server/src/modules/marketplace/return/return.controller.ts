import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import {
  sendPaginated,
  sendSuccess,
} from '@/middlewares/interceptors/transform.interceptor'
import * as returnService from './return.service'
import type {
  ApproveReturnBodyInput,
  CreateReturnRequestBodyInput,
  ListReturnRequestsQueryInput,
  RejectReturnBodyInput,
} from './return.schema'

export async function create(req: Request, res: Response) {
  if (!req.user) throw new UnauthorizedError()
  const data = await returnService.createReturnRequest(
    req.user.userId,
    req.body as CreateReturnRequestBodyInput,
    req,
  )
  return sendSuccess(res, data, 201)
}

export async function list(req: Request, res: Response) {
  if (!req.user) throw new UnauthorizedError()
  const result = await returnService.listReturnRequests(
    req.query as unknown as ListReturnRequestsQueryInput,
    { userId: req.user.userId, role: req.user.role },
  )
  return sendPaginated(res, result.items, result.pagination)
}

export async function getById(req: Request, res: Response) {
  if (!req.user) throw new UnauthorizedError()
  const data = await returnService.getReturnRequestById(
    Number(req.params.returnId),
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function cancel(req: Request, res: Response) {
  if (!req.user) throw new UnauthorizedError()
  const data = await returnService.cancelReturnRequestByCustomer(
    Number(req.params.returnId),
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function approve(req: Request, res: Response) {
  if (!req.user) throw new UnauthorizedError()
  const data = await returnService.approveReturnRequest(
    Number(req.params.returnId),
    { userId: req.user.userId, role: req.user.role },
    req.body as ApproveReturnBodyInput,
    req,
  )
  return sendSuccess(res, data)
}

export async function reject(req: Request, res: Response) {
  if (!req.user) throw new UnauthorizedError()
  const data = await returnService.rejectReturnRequest(
    Number(req.params.returnId),
    { userId: req.user.userId, role: req.user.role },
    req.body as RejectReturnBodyInput,
    req,
  )
  return sendSuccess(res, data)
}
