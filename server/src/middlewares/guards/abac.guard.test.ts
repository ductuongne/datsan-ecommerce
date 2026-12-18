import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Request, Response, NextFunction } from 'express'
import { SecurityActionType, SeverityLevel, UserRole } from '@/generated/prisma/client'
import { ForbiddenError } from '@/common/errors'

const mockCreateAuditLog = vi.fn().mockResolvedValue({})
const mockFindVenue = vi.fn()

vi.mock('@/database/prisma', () => ({
  prisma: {
    venue: { findUnique: (...args: unknown[]) => mockFindVenue(...args) },
    securityAuditLog: { create: (...args: unknown[]) => mockCreateAuditLog(...args) },
  },
}))

import { requireOwnership } from './abac.guard'

describe('abac.guard - requireOwnership', () => {
  const res = {} as Response
  let next: NextFunction

  beforeEach(() => {
    vi.clearAllMocks()
    next = vi.fn()
  })

  it('cắt userAgent <= 500 và ipAddress <= 45 khi ghi SecurityAuditLog ABAC_DENIED', async () => {
    mockFindVenue.mockResolvedValueOnce({ ownerId: 99 })

    const req = {
      user: { userId: 10, role: UserRole.PARTNER },
      params: { id: '5' },
      method: 'PATCH',
      headers: {
        'user-agent': 'A'.repeat(700),
        'x-forwarded-for': '1234567890'.repeat(6),
      },
      ip: '127.0.0.1',
    } as unknown as Request

    await expect(requireOwnership('Venue', 'id')(req, res, next)).rejects.toThrow(
      ForbiddenError,
    )

    expect(mockCreateAuditLog).toHaveBeenCalledTimes(1)
    const callArg = mockCreateAuditLog.mock.calls[0][0] as {
      data: {
        userAgent: string
        ipAddress: string
        actionType: SecurityActionType
        severity: SeverityLevel
        targetEntity: string
        targetId: number
      }
    }
    expect(callArg.data.userAgent).toHaveLength(500)
    expect(callArg.data.ipAddress.length).toBeLessThanOrEqual(45)
    expect(callArg.data.actionType).toBe(SecurityActionType.ABAC_DENIED)
    expect(callArg.data.severity).toBe(SeverityLevel.WARNING)
    expect(callArg.data.targetEntity).toBe('Venue')
    expect(callArg.data.targetId).toBe(5)
    expect(next).not.toHaveBeenCalled()
  })

  it('cho phép chủ sở hữu và ADMIN đi qua next()', async () => {
    mockFindVenue.mockResolvedValueOnce({ ownerId: 10 })

    const ownerReq = {
      user: { userId: 10, role: UserRole.PARTNER },
      params: { id: '5' },
      headers: {},
    } as unknown as Request

    await requireOwnership('Venue', 'id')(ownerReq, res, next)
    expect(next).toHaveBeenCalledTimes(1)

    const adminReq = {
      user: { userId: 1, role: UserRole.ADMIN },
      params: { id: '5' },
      headers: {},
    } as unknown as Request

    await requireOwnership('Venue', 'id')(adminReq, res, next)
    expect(next).toHaveBeenCalledTimes(2)
    expect(mockCreateAuditLog).not.toHaveBeenCalled()
  })
})
