import { Request, Response, NextFunction } from 'express'
import { SecurityActionType, SeverityLevel } from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { extractClientIp } from '@/common/helpers'
import { createLogger } from '@/common/logger'

const logger = createLogger('AuditLog')

export interface AuditLogInput {
  req: Request
  actionType: SecurityActionType
  targetEntity: string
  targetId?: number | null
  details: string
  severity?: SeverityLevel
  userId?: number | null
}

export async function recordSecurityAuditLog(input: AuditLogInput): Promise<void> {
  try {
    await prisma.securityAuditLog.create({
      data: {
        userId: input.userId !== undefined ? input.userId : (input.req.user?.userId ?? null),
        actionType: input.actionType,
        ipAddress: extractClientIp(input.req.headers['x-forwarded-for'], input.req.ip).slice(0, 45),
        userAgent: String(input.req.headers['user-agent'] || 'unknown').slice(0, 500),
        targetEntity: input.targetEntity.slice(0, 100),
        targetId: input.targetId ?? null,
        details: input.details,
        severity: input.severity ?? SeverityLevel.INFO,
      },
    })
  } catch (err) {
    logger.error({ err, actionType: input.actionType }, 'Failed to write SecurityAuditLog')
  }
}

export const auditAction = (
  actionType: SecurityActionType,
  targetEntity: string,
  severity: SeverityLevel = SeverityLevel.INFO,
  targetParamName = 'id',
) => {
  return (req: Request, res: Response, next: NextFunction) => {
    res.on('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        const rawTargetId = Number(req.params[targetParamName])
        const targetId = Number.isInteger(rawTargetId) && rawTargetId > 0 ? rawTargetId : null
        void recordSecurityAuditLog({
          req,
          actionType,
          targetEntity,
          targetId,
          details: `${req.method} ${req.originalUrl} succeeded with status ${res.statusCode}`,
          severity,
        })
      }
    })
    next()
  }
}
