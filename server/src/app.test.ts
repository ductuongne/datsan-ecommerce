import http from 'node:http'
import type { NextFunction, Request, Response } from 'express'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const { passThrough } = vi.hoisted(() => ({
  passThrough: (_req: Request, _res: Response, next: NextFunction) => next(),
}))

vi.mock('@/middlewares/rate-limit.middleware', () => ({
  strictAuthLimiter: passThrough,
  refreshLimiter: passThrough,
  otpLimiter: passThrough,
  generalApiLimiter: passThrough,
  uploadLimiter: passThrough,
  analyticsEventLimiter: passThrough,
  webhookLimiter: passThrough,
  aiAssistantLimiter: passThrough,
}))

vi.mock('@/database/redis', () => ({
  redisClient: { quit: vi.fn(), disconnect: vi.fn() },
  incrWithTtl: vi.fn().mockResolvedValue(1),
  setNxWithTtl: vi.fn().mockResolvedValue(true),
  setJsonWithTtl: vi.fn().mockResolvedValue(undefined),
  getJson: vi.fn().mockResolvedValue(null),
  consumeJson: vi.fn().mockResolvedValue(null),
  deleteKeys: vi.fn().mockResolvedValue(undefined),
  setWithTtl: vi.fn().mockResolvedValue(undefined),
  existsKey: vi.fn().mockResolvedValue(false),
  releaseLockIfMatch: vi.fn().mockResolvedValue(true),
}))

import { createApp } from './app'

describe('createApp JSON parser middleware ordering', () => {
  let server: http.Server
  let baseUrl: string

  beforeAll(async () => {
    const app = createApp()
    server = http.createServer(app)
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve())
    })
    const addr = server.address()
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to start test server')
    }
    baseUrl = `http://127.0.0.1:${addr.port}`
  })

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()))
    })
  })

  it('parses JSON before API routers (malformed JSON returns 400 INVALID_JSON)', async () => {
    const paths = [
      '/api/v1/seo-analytics/analytics/events',
      '/api/v1/match-payment/payments/wallet/topup',
      '/api/v1/common/upload',
    ]

    for (const p of paths) {
      const res = await fetch(`${baseUrl}${p}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid-json',
      })
      const json = (await res.json()) as { error?: { code?: string } }
      expect(res.status, `Expected 400 for ${p}`).toBe(400)
      expect(json.error?.code, `Expected INVALID_JSON for ${p}`).toBe('INVALID_JSON')
    }
  })

  it('applies 1mb limit to regular routes and 15mb limit to /api/v1/common/upload', async () => {
    const largePayload = JSON.stringify({ data: 'x'.repeat(1_200_000) })

    const regularRes = await fetch(`${baseUrl}/api/v1/identity/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: largePayload,
    })
    expect(regularRes.status).toBe(413)

    const uploadRes = await fetch(`${baseUrl}/api/v1/common/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: largePayload,
    })
    expect(uploadRes.status).not.toBe(413)
    expect(uploadRes.status).toBe(401)
  })
})
