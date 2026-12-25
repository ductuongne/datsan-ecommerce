import { describe, expect, it, vi } from 'vitest'
import type { Request, Response } from 'express'
import { UserRole } from '@/generated/prisma/client'
import { ForbiddenError, UnauthorizedError } from '@/common/errors'
import { requireAdmin, requirePartnerOrAdmin } from './role.guard'

describe('role.guard', () => {
  const res = {} as Response

  it('ném UnauthorizedError khi chưa xác thực và ForbiddenError khi sai vai trò', () => {
    const next = vi.fn()
    expect(() => requireAdmin({} as Request, res, next)).toThrow(UnauthorizedError)
    expect(() =>
      requireAdmin({ user: { userId: 2, role: UserRole.USER } } as Request, res, next),
    ).toThrow(ForbiddenError)
    expect(() =>
      requirePartnerOrAdmin({ user: { userId: 3, role: UserRole.PARTNER } } as Request, res, next),
    ).not.toThrow()
    expect(next).toHaveBeenCalledTimes(1)
  })
})
