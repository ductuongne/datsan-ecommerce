import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import { sendSuccess } from '@/middlewares/interceptors/transform.interceptor'
import * as assistantService from './assistant.service'
import type {
  AskAssistantBodyInput,
  RecommendationsQueryInput,
} from './assistant.schema'

export async function getSession(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await assistantService.getActiveAiSession(req.user.userId, req)
  return sendSuccess(res, data)
}

export async function ask(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await assistantService.askAssistant(
    req.user.userId,
    req.body as AskAssistantBodyInput,
    req,
  )
  return sendSuccess(res, data, 201)
}

export async function recommendations(req: Request, res: Response) {
  const data = await assistantService.getRecommendations(
    req.query as unknown as RecommendationsQueryInput,
  )
  return sendSuccess(res, data)
}
