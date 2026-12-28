import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import {
  sendPaginated,
  sendSuccess,
} from '@/middlewares/interceptors/transform.interceptor'
import * as voucherService from './voucher.service'
import type {
  CreateVoucherBodyInput,
  ListEligibleVouchersQueryInput,
  ListVouchersQueryInput,
  UpdateVoucherBodyInput,
  ValidateVoucherBodyInput,
} from './voucher.schema'

export async function list(req: Request, res: Response) {
  const actor = req.user ? { userId: req.user.userId, role: req.user.role } : undefined
  const result = await voucherService.listVouchers(
    req.query as unknown as ListVouchersQueryInput,
    actor,
  )
  return sendPaginated(res, result.items, result.pagination)
}

export async function listMyVouchers(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await voucherService.listMyPersonalVouchers(req.user.userId)
  return sendSuccess(res, data)
}

export async function listEligible(req: Request, res: Response) {
  const data = await voucherService.listEligibleVouchers(
    req.query as unknown as ListEligibleVouchersQueryInput,
    req.user?.userId,
  )
  return sendSuccess(res, data)
}

export async function getById(req: Request, res: Response) {
  const actor = req.user ? { userId: req.user.userId, role: req.user.role } : undefined
  const data = await voucherService.getVoucherById(Number(req.params.voucherId), actor)
  return sendSuccess(res, data)
}

export async function validate(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await voucherService.validateAndPreviewVoucher(
    req.user.userId,
    req.body as ValidateVoucherBodyInput,
    req,
  )
  return sendSuccess(res, data)
}

export async function create(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await voucherService.createVoucher(req.body as CreateVoucherBodyInput, {
    userId: req.user.userId,
    role: req.user.role,
  })
  return sendSuccess(res, data, 201)
}

export async function update(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await voucherService.updateVoucher(
    Number(req.params.voucherId),
    req.body as UpdateVoucherBodyInput,
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function remove(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const result = await voucherService.deleteVoucher(
    Number(req.params.voucherId),
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, result)
}
