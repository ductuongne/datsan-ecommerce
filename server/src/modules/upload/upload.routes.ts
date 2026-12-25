import { Router } from 'express'
import { requireAuth } from '@/middlewares/guards/auth.guard'
import { uploadLimiter } from '@/middlewares/rate-limit.middleware'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import * as uploadController from './upload.controller'
import { uploadBodySchema } from './upload.schema'

export const uploadRouter = Router()

uploadRouter.post(
  '/',
  uploadLimiter,
  requireAuth,
  validateRequest({ body: uploadBodySchema }),
  uploadController.uploadFile,
)
