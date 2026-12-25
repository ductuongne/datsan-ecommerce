import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextFunction, Request, Response } from 'express'
import { UserRole, UserStatus } from '@/generated/prisma/client'
import { ForbiddenError, UnauthorizedError } from '@/common/errors'

const mockFindUser = vi.fn()
const mockVerifyAccessJwt = vi.fn()
const mockIsSessionRevoked = vi.fn()

vi.mock('@/database/prisma', () => ({
  prisma: { user: { findUnique: (...args: unknown[]) => mockFindUser(...args) } },
}))
vi.mock('@/modules/identity/auth/helpers/token', () => ({
  verifyAccessJwt: (...args: unknown[]) => mockVerifyAccessJwt(...args),
  isSessionRevoked: (...args: unknown[]) => mockIsSessionRevoked(...args),
}))

import { optionalAuth, requireAuth } from './auth.guard'

describe('auth.guard', () => {
  const res = {} as Response
  let next: NextFunction

  beforeEach(() => {
    vi.clearAllMocks()
    next = vi.fn()
  })

  it('requireAuth từ chối khi thiếu token, tài khoản BANNED, lệch tokenVersion hoặc phiên bị thu hồi', async () => {
    const noTokReq = { cookies: {}, headers: {} } as unknown as Request
    await expect(requireAuth(noTokReq, res, next)).rejects.toThrow(UnauthorizedError)

    mockVerifyAccessJwt.mockReturnValueOnce({ userId: 1, role: UserRole.USER, tokenVersion: 1 })
    mockFindUser.mockResolvedValueOnce({
      id: 1,
      role: UserRole.USER,
      email: 'a@b.com',
      tokenVersion: 1,
      status: UserStatus.BANNED,
    })
    await expect(
      requireAuth({ cookies: { access_token: 'tok' }, headers: {} } as unknown as Request, res, next),
    ).rejects.toThrow(ForbiddenError)

    mockVerifyAccessJwt.mockReturnValueOnce({ userId: 1, role: UserRole.USER, tokenVersion: 1, sid: 's1' })
    mockFindUser.mockResolvedValueOnce({
      id: 1,
      role: UserRole.USER,
      email: 'a@b.com',
      tokenVersion: 1,
      status: UserStatus.ACTIVE,
    })
    mockIsSessionRevoked.mockResolvedValueOnce(true)
    await expect(
      requireAuth({ cookies: {}, headers: { authorization: 'Bearer tok' } } as unknown as Request, res, next),
    ).rejects.toThrow(UnauthorizedError)
  })

  it('requireAuth gán req.user khi hợp lệ và optionalAuth bỏ qua êm khi token lỗi', async () => {
    mockVerifyAccessJwt.mockReturnValueOnce({ userId: 5, role: UserRole.PARTNER, tokenVersion: 2, sid: 's2' })
    mockFindUser.mockResolvedValueOnce({
      id: 5,
      role: UserRole.PARTNER,
      email: 'p@b.com',
      tokenVersion: 2,
      status: UserStatus.ACTIVE,
    })
    mockIsSessionRevoked.mockResolvedValueOnce(false)

    const req = { cookies: { access_token: 'ok' }, headers: {} } as unknown as Request
    await requireAuth(req, res, next)
    expect(req.user).toEqual({ userId: 5, role: UserRole.PARTNER, tokenVersion: 2, email: 'p@b.com' })
    expect(next).toHaveBeenCalledTimes(1)

    mockVerifyAccessJwt.mockImplementationOnce(() => {
      throw new Error('expired')
    })
    const optReq = { cookies: { access_token: 'bad' }, headers: {} } as unknown as Request
    await optionalAuth(optReq, res, next)
    expect(optReq.user).toBeUndefined()
    expect(next).toHaveBeenCalledTimes(2)
  })
})
