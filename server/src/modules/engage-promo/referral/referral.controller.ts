import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import { sendSuccess } from '@/middlewares/interceptors/transform.interceptor'
import * as referralService from './referral.service'
import type { GetMyReferralsQueryInput } from './referral.schema'

export async function getMyReferral(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await referralService.getMyReferralOverview(
    req.user.userId,
    req.query as unknown as GetMyReferralsQueryInput,
  )
  return sendSuccess(res, data)
}

export async function trackClick(req: Request, res: Response) {
  const result = await referralService.trackReferralClick(String(req.params.code), req)
  return sendSuccess(res, result)
}

export async function getAdminOverview(_req: Request, res: Response) {
  const data = await referralService.getAdminReferralOverview()
  return sendSuccess(res, data)
}
