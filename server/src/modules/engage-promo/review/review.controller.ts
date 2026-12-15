import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import {
  sendPaginated,
  sendSuccess,
} from '@/middlewares/interceptors/transform.interceptor'
import * as reviewService from './review.service'
import type {
  CreateReviewBodyInput,
  ListReviewsQueryInput,
  ReplyReviewBodyInput,
  ReviewSummaryQueryInput,
  ToggleReviewVisibilityBodyInput,
} from './review.schema'

export async function list(req: Request, res: Response) {
  const actor = req.user ? { userId: req.user.userId, role: req.user.role } : undefined
  const result = await reviewService.listReviews(
    req.query as unknown as ListReviewsQueryInput,
    actor,
  )
  return sendPaginated(res, result.items, result.pagination)
}

export async function getSummary(req: Request, res: Response) {
  const data = await reviewService.getRatingSummary(
    req.query as unknown as ReviewSummaryQueryInput,
  )
  return sendSuccess(res, data)
}

export async function getById(req: Request, res: Response) {
  const actor = req.user ? { userId: req.user.userId, role: req.user.role } : undefined
  const data = await reviewService.getReviewById(Number(req.params.reviewId), actor)
  return sendSuccess(res, data)
}

export async function create(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await reviewService.createReview(
    req.user.userId,
    req.body as CreateReviewBodyInput,
    req,
  )
  return sendSuccess(res, data, 201)
}

export async function reply(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await reviewService.replyToReview(
    Number(req.params.reviewId),
    req.body as ReplyReviewBodyInput,
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function toggleVisibility(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await reviewService.toggleReviewVisibility(
    Number(req.params.reviewId),
    req.body as ToggleReviewVisibilityBodyInput,
    req.user.userId,
    req,
  )
  return sendSuccess(res, data)
}
