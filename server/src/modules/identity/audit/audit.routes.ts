import { Router } from 'express'
import { requireAuth } from '@/middlewares/guards/auth.guard'
import { requireAdmin } from '@/middlewares/guards/role.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter } from '@/middlewares/rate-limit.middleware'
import * as auditController from './audit.controller'
import { listAuditLogsQuerySchema } from './audit.schema'

export const auditRouter = Router()

auditRouter.get(
  '/',
  generalApiLimiter,
  requireAuth,
  requireAdmin,
  validateRequest({ query: listAuditLogsQuerySchema }),
  auditController.listAuditLogs,
)
