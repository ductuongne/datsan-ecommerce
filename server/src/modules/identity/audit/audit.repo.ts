import {
  Prisma,
  SecurityActionType,
  SeverityLevel,
  UserRole,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'

export const AUDIT_LOG_SELECT = {
  id: true,
  userId: true,
  actionType: true,
  ipAddress: true,
  userAgent: true,
  targetEntity: true,
  targetId: true,
  details: true,
  severity: true,
  createdAt: true,
  user: {
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
    },
  },
} as const satisfies Prisma.SecurityAuditLogSelect

type AuditLogRow = Prisma.SecurityAuditLogGetPayload<{
  select: typeof AUDIT_LOG_SELECT
}>

export interface AuditLogActor {
  id: number
  fullName: string
  email: string
  role: UserRole
}

export interface SecurityAuditLogItem {
  id: string
  userId: number | null
  actionType: SecurityActionType
  ipAddress: string
  userAgent: string
  targetEntity: string
  targetId: number | null
  details: string
  severity: SeverityLevel
  createdAt: Date
  user: AuditLogActor | null
}

function toSecurityAuditLogItem(row: AuditLogRow): SecurityAuditLogItem {
  return {
    id: row.id.toString(),
    userId: row.userId,
    actionType: row.actionType,
    ipAddress: row.ipAddress,
    userAgent: row.userAgent,
    targetEntity: row.targetEntity,
    targetId: row.targetId,
    details: row.details,
    severity: row.severity,
    createdAt: row.createdAt,
    user: row.user,
  }
}

export async function findAuditLogsPaginated(params: {
  where: Prisma.SecurityAuditLogWhereInput
  skip: number
  take: number
}): Promise<{ items: SecurityAuditLogItem[]; totalItems: number }> {
  const [rows, totalItems] = await Promise.all([
    prisma.securityAuditLog.findMany({
      where: params.where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: params.skip,
      take: params.take,
      select: AUDIT_LOG_SELECT,
    }),
    prisma.securityAuditLog.count({ where: params.where }),
  ])

  return {
    items: rows.map(toSecurityAuditLogItem),
    totalItems,
  }
}
