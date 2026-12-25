import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import { sendSuccess } from '@/middlewares/interceptors/transform.interceptor'
import * as uploadService from './upload.service'
import type { UploadBodyInput } from './upload.schema'

export async function uploadFile(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const result = await uploadService.uploadMediaFile(
    req.body as UploadBodyInput,
    {
      userId: req.user.userId,
      role: req.user.role,
    },
  )
  return sendSuccess(res, result, 200)
}
