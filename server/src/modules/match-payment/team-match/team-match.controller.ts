import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import {
  sendPaginated,
  sendSuccess,
} from '@/middlewares/interceptors/transform.interceptor'
import * as teamMatchService from './team-match.service'
import type {
  ApplyShareVoucherBodyInput,
  AttachBookingBodyInput,
  CreateTeamMatchBodyInput,
  JoinMatchBodyInput,
  ListMyMatchesQueryInput,
  ListPublicMatchesQueryInput,
} from './team-match.schema'

export async function create(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await teamMatchService.createTeamMatch(
    req.user.userId,
    req.body as CreateTeamMatchBodyInput,
  )
  return sendSuccess(res, data, 201)
}

export async function listPublic(req: Request, res: Response) {
  const result = await teamMatchService.listPublicMatches(
    req.query as unknown as ListPublicMatchesQueryInput,
  )
  return sendPaginated(res, result.items, result.pagination)
}

export async function listMine(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const result = await teamMatchService.listMyMatches(
    req.user.userId,
    req.query as unknown as ListMyMatchesQueryInput,
  )
  return sendPaginated(res, result.items, result.pagination)
}

export async function getByInviteCode(req: Request, res: Response) {
  const actor = req.user
    ? { userId: req.user.userId, role: req.user.role }
    : undefined
  const data = await teamMatchService.getMatchByInviteCode(
    String(req.params.inviteCode),
    actor,
  )
  return sendSuccess(res, data)
}

export async function join(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await teamMatchService.joinMatch(
    String(req.params.inviteCode),
    req.user.userId,
    req.body as JoinMatchBodyInput,
  )
  return sendSuccess(res, data)
}

export async function leave(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await teamMatchService.leaveMatch(
    Number(req.params.id),
    req.user.userId,
  )
  return sendSuccess(res, data)
}

export async function cancel(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await teamMatchService.cancelMatch(
    Number(req.params.id),
    req.user.userId,
  )
  return sendSuccess(res, data)
}

export async function attachBooking(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await teamMatchService.attachBookingToMatch(
    Number(req.params.id),
    req.user.userId,
    req.body as AttachBookingBodyInput,
    req,
  )
  return sendSuccess(res, data, 201)
}

export async function detachBooking(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await teamMatchService.detachMatchBookingByHost(
    Number(req.params.id),
    req.user.userId,
    req,
  )
  return sendSuccess(res, data)
}

export async function applyShareVoucher(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await teamMatchService.applyVoucherToMyShare(
    Number(req.params.id),
    req.user.userId,
    req.body as ApplyShareVoucherBodyInput,
    req,
  )
  return sendSuccess(res, data)
}
