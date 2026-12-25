import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  SecurityActionType,
  SeverityLevel,
  UserRole,
} from '@/generated/prisma/client'
import { BadRequestError } from '@/common/errors'
import * as auditRepo from './audit.repo'
import { buildAuditLogWhere, listAuditLogs } from './audit.service'
import { listAuditLogsQuerySchema } from './audit.schema'

vi.mock('./audit.repo', () => ({
  findAuditLogsPaginated: vi.fn(),
}))

const makeAuditItem = (
  overrides: Partial<auditRepo.SecurityAuditLogItem> = {},
): auditRepo.SecurityAuditLogItem => ({
  id: '101',
  userId: 1,
  actionType: SecurityActionType.LOGIN_FAILED,
  ipAddress: '127.0.0.1',
  userAgent: 'vitest',
  targetEntity: 'User',
  targetId: 1,
  details: 'Failed login attempt',
  severity: SeverityLevel.WARNING,
  createdAt: new Date('2026-12-15T10:00:00.000Z'),
  user: {
    id: 1,
    fullName: 'Nguyen Van A',
    email: 'a@example.com',
    role: UserRole.USER,
  },
  ...overrides,
})

describe('audit.schema', () => {
  it('applies defaults and normalizes blank optional query params', () => {
    const parsed = listAuditLogsQuerySchema.parse({
      userId: '',
      actionType: '  ',
      severity: '',
      from: '',
      to: '',
    })

    expect(parsed).toEqual({
      page: 1,
      limit: 20,
      userId: undefined,
      actionType: undefined,
      severity: undefined,
      from: undefined,
      to: undefined,
    })
  })

  it('expands YYYY-MM-DD to Vietnam (+07:00) day boundaries and preserves ISO datetimes', () => {
    const parsed = listAuditLogsQuerySchema.parse({
      from: '2026-12-15',
      to: '2026-12-15',
    })
    expect(parsed.from?.toISOString()).toBe('2026-12-14T17:00:00.000Z')
    expect(parsed.to?.toISOString()).toBe('2026-12-15T16:59:59.999Z')

    const isoParsed = listAuditLogsQuerySchema.parse({
      from: '2026-12-15T08:30:00.000Z',
    })
    expect(isoParsed.from?.toISOString()).toBe('2026-12-15T08:30:00.000Z')
  })

  it('rejects invalid date ranges, calendar dates, severity, userId, and limit', () => {
    expect(
      listAuditLogsQuerySchema.safeParse({
        from: '2026-12-16',
        to: '2026-12-15',
      }).success,
    ).toBe(false)

    expect(
      listAuditLogsQuerySchema.safeParse({ from: '2026-02-31' }).success,
    ).toBe(false)

    expect(
      listAuditLogsQuerySchema.safeParse({ severity: 'UNKNOWN' }).success,
    ).toBe(false)

    expect(
      listAuditLogsQuerySchema.safeParse({ userId: '0' }).success,
    ).toBe(false)

    expect(
      listAuditLogsQuerySchema.safeParse({ limit: '101' }).success,
    ).toBe(false)
  })
})

describe('audit.service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('lists audit logs with default pagination and no filters', async () => {
    const items = [
      makeAuditItem({ id: '200' }),
      makeAuditItem({ id: '199', userId: null, user: null }),
    ]
    vi.mocked(auditRepo.findAuditLogsPaginated).mockResolvedValue({
      items,
      totalItems: 2,
    })

    const result = await listAuditLogs({ page: 1, limit: 20 })
    expect(auditRepo.findAuditLogsPaginated).toHaveBeenCalledWith({
      where: {},
      skip: 0,
      take: 20,
    })
    expect(result).toEqual({
      items,
      totalItems: 2,
      page: 1,
      limit: 20,
    })
  })

  it('builds combined Prisma where filter and pagination skip/take', async () => {
    const from = new Date('2026-12-01T00:00:00.000Z')
    const to = new Date('2026-12-15T23:59:59.999Z')
    vi.mocked(auditRepo.findAuditLogsPaginated).mockResolvedValue({
      items: [],
      totalItems: 0,
    })

    await listAuditLogs({
      page: 3,
      limit: 10,
      userId: 5,
      actionType: SecurityActionType.ACCOUNT_LOCKED,
      severity: SeverityLevel.CRITICAL,
      from,
      to,
    })

    expect(auditRepo.findAuditLogsPaginated).toHaveBeenCalledWith({
      where: {
        userId: 5,
        actionType: SecurityActionType.ACCOUNT_LOCKED,
        severity: SeverityLevel.CRITICAL,
        createdAt: { gte: from, lte: to },
      },
      skip: 20,
      take: 10,
    })
  })

  it('builds single-sided date filters and allows from === to', () => {
    const from = new Date('2026-12-15T00:00:00.000Z')
    const to = new Date('2026-12-15T23:59:59.999Z')

    expect(buildAuditLogWhere({ from })).toEqual({ createdAt: { gte: from } })
    expect(buildAuditLogWhere({ to })).toEqual({ createdAt: { lte: to } })
    expect(buildAuditLogWhere({ from, to: from })).toEqual({
      createdAt: { gte: from, lte: from },
    })
  })

  it('throws BadRequestError when from > to without calling repo', async () => {
    const from = new Date('2026-12-16T00:00:00.000Z')
    const to = new Date('2026-12-15T00:00:00.000Z')

    await expect(
      listAuditLogs({ page: 1, limit: 20, from, to }),
    ).rejects.toThrow(BadRequestError)
    expect(auditRepo.findAuditLogsPaginated).not.toHaveBeenCalled()
  })
})
