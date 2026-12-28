import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextFunction, Request, Response } from 'express'
import { BadRequestError, ConflictError } from '@/common/errors'

vi.mock('@/common/logger', () => ({
  createLogger: () => ({ warn: vi.fn(), info: vi.fn(), error: vi.fn() }),
}))
vi.mock('@/database/redis', () => ({
  setNxWithTtl: vi.fn(),
  getJson: vi.fn(),
  setJsonWithTtl: vi.fn().mockResolvedValue(undefined),
  releaseLockIfMatch: vi.fn().mockResolvedValue(true),
}))

import {
  getJson,
  releaseLockIfMatch,
  setJsonWithTtl,
  setNxWithTtl,
} from '@/database/redis'
import { idempotencyMiddleware } from './idempotency.middleware'

const flushAsync = () => new Promise<void>((resolve) => setImmediate(resolve))

function makeReq(overrides: Partial<Request> = {}): Request {
  return {
    method: 'POST',
    baseUrl: '/api/v1/marketplace/orders',
    path: '/',
    headers: {},
    body: { shopId: 5, items: [{ productId: 10, quantity: 1 }] },
    user: { userId: 20, role: 'USER', tokenVersion: 1 },
    ...overrides,
  } as unknown as Request
}

function makeRes() {
  const listeners = new Map<string, () => void>()
  const jsonImpl = vi.fn(function (this: unknown) {
    return this
  })
  const setHeader = vi.fn()
  const on = vi.fn((event: string, cb: () => void) => {
    listeners.set(event, cb)
  })
  const res = {
    statusCode: 201,
    writableEnded: false,
    destroyed: false,
    status: vi.fn(function (this: { statusCode: number }, code: number) {
      this.statusCode = code
      return this
    }),
    json: jsonImpl,
    setHeader,
    on,
  } as unknown as Response
  return { res, jsonImpl, setHeader, on, listeners }
}

describe('idempotencyMiddleware', () => {
  let next: NextFunction
  beforeEach(() => {
    vi.clearAllMocks()
    next = vi.fn()
  })

  it('cho qua khi không có header Idempotency-Key và chặn key sai định dạng', async () => {
    const { res } = makeRes()
    await idempotencyMiddleware(makeReq(), res, next)
    expect(next).toHaveBeenCalledTimes(1)
    expect(setNxWithTtl).not.toHaveBeenCalled()

    await expect(
      idempotencyMiddleware(
        makeReq({ headers: { 'idempotency-key': 'bad key!' } }),
        res,
        next,
      ),
    ).rejects.toThrow(BadRequestError)
  })

  it('chờ lưu cache 10 phút xong mới gửi response 2xx và giải phóng khóa bằng releaseLockIfMatch khi 4xx/5xx', async () => {
    vi.mocked(setNxWithTtl).mockResolvedValue(true)
    const { res, jsonImpl } = makeRes()
    await idempotencyMiddleware(
      makeReq({ headers: { 'idempotency-key': 'idem-order-12345' } }),
      res,
      next,
    )
    expect(next).toHaveBeenCalledTimes(1)

    res.status(201).json({ data: { id: 1, finalTotal: 200_000n } })
    await flushAsync()
    expect(setJsonWithTtl).toHaveBeenCalledWith(
      'idemp:20:POST:/api/v1/marketplace/orders:idem-order-12345',
      expect.objectContaining({
        status: 'COMPLETED',
        statusCode: 201,
        body: { data: { id: 1, finalTotal: '200000' } },
      }),
      600,
    )
    const setOrder = vi.mocked(setJsonWithTtl).mock.invocationCallOrder[0]
    const sendOrder = jsonImpl.mock.invocationCallOrder[0]
    expect(setOrder).toBeLessThan(sendOrder)

    const { res: errRes } = makeRes()
    await idempotencyMiddleware(
      makeReq({ headers: { 'idempotency-key': 'idem-order-99999' } }),
      errRes,
      next,
    )
    const errLockValue = vi.mocked(setNxWithTtl).mock.calls[1][1]
    errRes.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Lỗi' } })
    await flushAsync()
    expect(releaseLockIfMatch).toHaveBeenCalledWith(
      'idemp:20:POST:/api/v1/marketplace/orders:idem-order-99999',
      errLockValue,
    )
  })

  it('trả lại cached response khi key trùng + cùng payload, ném 409 khi IN_PROGRESS hoặc khác payload', async () => {
    vi.mocked(setNxWithTtl).mockResolvedValue(true)
    const { res: firstRes } = makeRes()
    await idempotencyMiddleware(
      makeReq({ headers: { 'idempotency-key': 'idem-replay-1234' } }),
      firstRes,
      next,
    )
    firstRes.status(201).json({ data: { orderCode: 'ORD-01' } })
    await flushAsync()
    const savedRecord = vi.mocked(setJsonWithTtl).mock.calls[0][1]

    vi.mocked(setNxWithTtl).mockResolvedValue(false)
    vi.mocked(getJson).mockResolvedValueOnce({ raw: '', data: savedRecord })
    const { res: replayRes, setHeader, jsonImpl } = makeRes()
    await idempotencyMiddleware(
      makeReq({ headers: { 'idempotency-key': 'idem-replay-1234' } }),
      replayRes,
      next,
    )
    expect(setHeader).toHaveBeenCalledWith('X-Idempotent-Replayed', 'true')
    expect(jsonImpl).toHaveBeenCalledWith({ data: { orderCode: 'ORD-01' } })

    vi.mocked(getJson).mockResolvedValueOnce({ raw: '', data: savedRecord })
    await expect(
      idempotencyMiddleware(
        makeReq({
          headers: { 'idempotency-key': 'idem-replay-1234' },
          body: { shopId: 999 },
        }),
        makeRes().res,
        next,
      ),
    ).rejects.toThrow(ConflictError)

    vi.mocked(getJson).mockResolvedValueOnce({
      raw: '',
      data: {
        status: 'IN_PROGRESS',
        payloadHash: (savedRecord as { payloadHash: string }).payloadHash,
      },
    })
    await expect(
      idempotencyMiddleware(
        makeReq({ headers: { 'idempotency-key': 'idem-replay-1234' } }),
        makeRes().res,
        next,
      ),
    ).rejects.toThrow(ConflictError)
  })

  it('không mở khóa khi client phát close giữa chừng, chỉ mở ở finish và vẫn trả response khi body circular', async () => {
    vi.mocked(setNxWithTtl).mockResolvedValue(true)
    const { res: abortRes, listeners } = makeRes()
    await idempotencyMiddleware(
      makeReq({ headers: { 'idempotency-key': 'idem-abort-12345' } }),
      abortRes,
      next,
    )
    const abortLockValue = vi.mocked(setNxWithTtl).mock.calls[0][1]
    listeners.get('close')?.()
    await flushAsync()
    expect(releaseLockIfMatch).not.toHaveBeenCalled()

    listeners.get('finish')?.()
    await flushAsync()
    expect(releaseLockIfMatch).toHaveBeenCalledWith(
      'idemp:20:POST:/api/v1/marketplace/orders:idem-abort-12345',
      abortLockValue,
    )

    const { res: circularRes, jsonImpl } = makeRes()
    await idempotencyMiddleware(
      makeReq({ headers: { 'idempotency-key': 'idem-circ-12345' } }),
      circularRes,
      next,
    )
    const circLockValue = vi.mocked(setNxWithTtl).mock.calls[1][1]
    const circular: Record<string, unknown> = {}
    circular.self = circular
    circularRes.status(200).json(circular)
    await flushAsync()
    expect(jsonImpl).toHaveBeenCalledWith(circular)
    expect(releaseLockIfMatch).toHaveBeenCalledWith(
      'idemp:20:POST:/api/v1/marketplace/orders:idem-circ-12345',
      circLockValue,
    )
  })
})
