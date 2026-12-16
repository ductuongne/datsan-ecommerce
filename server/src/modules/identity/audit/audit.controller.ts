import { Request, Response } from 'express'
import { sendPaginated } from '@/middlewares/interceptors/transform.interceptor'
import * as auditService from './audit.service'
import type { ListAuditLogsQuery } from './audit.schema'

export async function listAuditLogs(req: Request, res: Response) {
  const result = await auditService.listAuditLogs(
    req.query as unknown as ListAuditLogsQuery,
  )
  return sendPaginated(res, result.items, {
    page: result.page,
    limit: result.limit,
    totalItems: result.totalItems,
  })
}
