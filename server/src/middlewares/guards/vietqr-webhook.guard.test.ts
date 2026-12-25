import { createHmac } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextFunction, Request, Response } from 'express'
import { SecurityActionType, SeverityLevel } from '@/generated/prisma/client'
import { BadRequestError, UnauthorizedError } from '@/common/errors'

const WEBHOOK_SECRET = 'test-sepay-webhook-secret-2026'

vi.mock('@/config/env.config', () => ({
  envConfig: {
    SEPAY_WEBHOOK_SECRET: 'test-sepay-webhook-secret-2026',
  },
}))
vi.mock('@/middlewares/interceptors/audit-log.interceptor', () => ({
  recordSecurityAuditLog: vi.fn().mockResolvedValue(undefined),
}))

import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import { vietQrWebhookGuard } from './vietqr-webhook.guard'

function makeReq(overrides: Partial<Request> = {}): Request {
  return {
    headers: {},
    body: Buffer.from(JSON.stringify({ id: 'TX1', transferType: 'in', transferAmount: 100000 })),
    ip: '127.0.0.1',
    ...overrides,
  } as unknown as Request
}

describe('vietqr-webhook.guard', () => {
  const res = {} as Response
  let next: NextFunction

  beforeEach(() => {
    vi.clearAllMocks()
    next = vi.fn()
  })

  it('chấp nhận Apikey khớp secret và parse Buffer rawBody sang JSON', async () => {
    const req = makeReq({ headers: { authorization: `Apikey ${WEBHOOK_SECRET}` } })
    await vietQrWebhookGuard(req, res, next)
    expect(next).toHaveBeenCalledTimes(1)
    expect(req.body).toEqual({ id: 'TX1', transferType: 'in', transferAmount: 100000 })
    expect(recordSecurityAuditLog).not.toHaveBeenCalled()
  })

  it('chấp nhận chữ ký HMAC-SHA256 hợp lệ qua header x-sepay-signature', async () => {
    const raw = Buffer.from(JSON.stringify({ id: 'TX2', transferType: 'in', transferAmount: 50000 }))
    const sig = createHmac('sha256', WEBHOOK_SECRET).update(raw).digest('hex')
    const req = makeReq({ body: raw, headers: { 'x-sepay-signature': sig } })

    await vietQrWebhookGuard(req, res, next)
    expect(next).toHaveBeenCalledTimes(1)
    expect(recordSecurityAuditLog).not.toHaveBeenCalled()
  })

  it('ném BadRequestError nếu rawBody không phải JSON hợp lệ', async () => {
    const req = makeReq({
      body: Buffer.from('{bad-json'),
      headers: { authorization: `Apikey ${WEBHOOK_SECRET}` },
    })
    await expect(vietQrWebhookGuard(req, res, next)).rejects.toThrow(BadRequestError)
    expect(next).not.toHaveBeenCalled()
  })

  it('ghi SecurityAuditLog CRITICAL và ném UnauthorizedError khi sai Apikey, sai HMAC hoặc thiếu auth', async () => {
    await expect(
      vietQrWebhookGuard(makeReq({ headers: { authorization: 'Apikey wrong-key' } }), res, next),
    ).rejects.toThrow(UnauthorizedError)

    await expect(
      vietQrWebhookGuard(
        makeReq({ headers: { 'x-sepay-signature': '0'.repeat(64) } }),
        res,
        next,
      ),
    ).rejects.toThrow(UnauthorizedError)

    await expect(vietQrWebhookGuard(makeReq(), res, next)).rejects.toThrow(UnauthorizedError)

    expect(recordSecurityAuditLog).toHaveBeenCalledTimes(3)
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'PaymentWebhook',
        severity: SeverityLevel.CRITICAL,
      }),
    )
    expect(next).not.toHaveBeenCalled()
  })
})
