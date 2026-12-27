import { describe, it, expect, vi } from 'vitest'
import type { NextFunction, Request, Response } from 'express'

vi.mock('@/config/env.config', () => ({
  envConfig: {
    NODE_ENV: 'test',
    CLIENT_URL: 'http://localhost:3000',
  },
}))

import { ForbiddenError } from '@/common/errors'
import {
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  csrfGuard,
  issueCsrfToken,
} from './csrf.guard'

function makeReq(overrides: Partial<Request> = {}): Request {
  return {
    method: 'POST',
    originalUrl: '/api/v1/booking-o2o/bookings',
    path: '/api/v1/booking-o2o/bookings',
    headers: {},
    cookies: {},
    ...overrides,
  } as unknown as Request
}

function makeNext() {
  const fn = vi.fn()
  return { fn, next: fn as unknown as NextFunction }
}

describe('csrfGuard', () => {
  it('cho phép safe method GET và các endpoint miễn trừ', () => {
    const { fn, next } = makeNext()
    csrfGuard(makeReq({ method: 'GET', cookies: { access_token: 'tok' } }), {} as Response, next)
    expect(fn).toHaveBeenCalledWith()

    const { fn: fnWebhook, next: nextWebhook } = makeNext()
    csrfGuard(
      makeReq({ originalUrl: '/api/v1/match-payment/payments/webhook', cookies: { access_token: 'tok' } }),
      {} as Response,
      nextWebhook,
    )
    expect(fnWebhook).toHaveBeenCalledWith()

    const { fn: fnRef, next: nextRef } = makeNext()
    csrfGuard(
      makeReq({
        originalUrl: '/api/v1/engage-promo/referrals/REF10ABC/click',
        cookies: { access_token: 'tok' },
      }),
      {} as Response,
      nextRef,
    )
    expect(fnRef).toHaveBeenCalledWith()
  })

  it('không miễn CSRF khi request có auth cookie kèm Authorization: Bearer giả', () => {
    const { fn, next } = makeNext()
    csrfGuard(
      makeReq({
        cookies: { access_token: 'victim-cookie' },
        headers: { authorization: 'Bearer forged-token' },
      }),
      {} as Response,
      next,
    )
    expect(fn).toHaveBeenCalledWith(expect.any(ForbiddenError))
  })

  it('từ chối khi Origin không khớp CLIENT_URL hoặc sai token double-submit', () => {
    const { fn: fnOrigin, next: nextOrigin } = makeNext()
    csrfGuard(
      makeReq({
        cookies: { access_token: 'tok', [CSRF_COOKIE_NAME]: 'abc' },
        headers: { origin: 'https://evil.example', [CSRF_HEADER_NAME]: 'abc' },
      }),
      {} as Response,
      nextOrigin,
    )
    expect(fnOrigin).toHaveBeenCalledWith(expect.any(ForbiddenError))

    const { fn: fnMismatch, next: nextMismatch } = makeNext()
    csrfGuard(
      makeReq({
        cookies: { access_token: 'tok', [CSRF_COOKIE_NAME]: 'abc' },
        headers: { origin: 'http://localhost:3000', [CSRF_HEADER_NAME]: 'xyz' },
      }),
      {} as Response,
      nextMismatch,
    )
    expect(fnMismatch).toHaveBeenCalledWith(expect.any(ForbiddenError))
  })

  it('cho phép khi Origin hợp lệ và cookie khớp header bằng timingSafeEqual', () => {
    const { fn, next } = makeNext()
    csrfGuard(
      makeReq({
        cookies: { access_token: 'tok', [CSRF_COOKIE_NAME]: 'secret-token-123' },
        headers: { origin: 'http://localhost:3000', [CSRF_HEADER_NAME]: 'secret-token-123' },
      }),
      {} as Response,
      next,
    )
    expect(fn).toHaveBeenCalledWith()
  })

  it('bắt buộc kiểm tra CSRF cho /logout và /refresh khi có auth cookie', () => {
    const { fn: fnLogoutBlocked, next: nextLogoutBlocked } = makeNext()
    csrfGuard(
      makeReq({
        originalUrl: '/api/v1/identity/auth/logout',
        cookies: { access_token: 'tok' },
      }),
      {} as Response,
      nextLogoutBlocked,
    )
    expect(fnLogoutBlocked).toHaveBeenCalledWith(expect.any(ForbiddenError))

    const { fn: fnRefreshBlocked, next: nextRefreshBlocked } = makeNext()
    csrfGuard(
      makeReq({
        originalUrl: '/api/v1/identity/auth/refresh',
        cookies: { refresh_token: 'ref-tok' },
      }),
      {} as Response,
      nextRefreshBlocked,
    )
    expect(fnRefreshBlocked).toHaveBeenCalledWith(expect.any(ForbiddenError))

    const { fn: fnLogoutOk, next: nextLogoutOk } = makeNext()
    csrfGuard(
      makeReq({
        originalUrl: '/api/v1/identity/auth/logout',
        cookies: { access_token: 'tok', [CSRF_COOKIE_NAME]: 'csrf-ok' },
        headers: { origin: 'http://localhost:3000', [CSRF_HEADER_NAME]: 'csrf-ok' },
      }),
      {} as Response,
      nextLogoutOk,
    )
    expect(fnLogoutOk).toHaveBeenCalledWith()

    const { fn: fnRefreshOk, next: nextRefreshOk } = makeNext()
    csrfGuard(
      makeReq({
        originalUrl: '/api/v1/identity/auth/refresh',
        cookies: { refresh_token: 'ref-tok', [CSRF_COOKIE_NAME]: 'csrf-ok' },
        headers: { origin: 'http://localhost:3000', [CSRF_HEADER_NAME]: 'csrf-ok' },
      }),
      {} as Response,
      nextRefreshOk,
    )
    expect(fnRefreshOk).toHaveBeenCalledWith()
  })

  it('issueCsrfToken đặt cookie csrf_token và trả JSON csrfToken', () => {
    const cookie = vi.fn()
    const json = vi.fn()
    const status = vi.fn(() => ({ json }))
    issueCsrfToken({} as Request, { cookie, status } as unknown as Response)

    expect(cookie).toHaveBeenCalledWith(
      CSRF_COOKIE_NAME,
      expect.stringMatching(/^[0-9a-f]{64}$/),
      expect.objectContaining({ httpOnly: false, sameSite: 'lax', path: '/' }),
    )
    expect(status).toHaveBeenCalledWith(200)
    expect(json).toHaveBeenCalledWith({
      data: { csrfToken: expect.stringMatching(/^[0-9a-f]{64}$/) },
    })
  })
})
