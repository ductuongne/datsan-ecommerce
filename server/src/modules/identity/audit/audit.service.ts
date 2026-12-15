import { Prisma } from '@/generated/prisma/client'
import { BadRequestError } from '@/common/errors'
import * as auditRepo from './audit.repo'
import type { SecurityAuditLogItem } from './audit.repo'
import type { ListAuditLogsQuery } from './audit.schema'

export function buildAuditLogWhere(
  query: Pick<
    ListAuditLogsQuery,
    'userId' | 'actionType' | 'severity' | 'from' | 'to'
  >,
): Prisma.SecurityAuditLogWhereInput {
  if (query.from && query.to && query.from > query.to) {
    throw new BadRequestError(
      'Khoảng thời gian lọc không hợp lệ: from phải nhỏ hơn hoặc bằng to',
    )
  }

  const where: Prisma.SecurityAuditLogWhereInput = {}
  if (query.userId !== undefined) {
    where.userId = query.userId
  }
  if (query.actionType !== undefined) {
    where.actionType = query.actionType
  }
  if (query.severity !== undefined) {
    where.severity = query.severity
  }
  if (query.from !== undefined || query.to !== undefined) {
    where.createdAt = {
      ...(query.from !== undefined ? { gte: query.from } : {}),
      ...(query.to !== undefined ? { lte: query.to } : {}),
    }
  }

  return where
}

export async function listAuditLogs(query: ListAuditLogsQuery): Promise<{
  items: SecurityAuditLogItem[]
  totalItems: number
  page: number
  limit: number
}> {
  const where = buildAuditLogWhere(query)
  const { items, totalItems } = await auditRepo.findAuditLogsPaginated({
    where,
    skip: (query.page - 1) * query.limit,
    take: query.limit,
  })

  return {
    items,
    totalItems,
    page: query.page,
    limit: query.limit,
  }
}
