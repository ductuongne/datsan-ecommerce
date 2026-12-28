import { createHash, randomUUID } from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import { BadRequestError, ConflictError } from '@/common/errors'
import { createLogger } from '@/common/logger'
import {
  getJson,
  releaseLockIfMatch,
  setJsonWithTtl,
  setNxWithTtl,
} from '@/database/redis'

const logger = createLogger('IdempotencyMiddleware')

const IDEMPOTENCY_HEADER = 'idempotency-key'
const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_-]{8,128}$/
const IN_PROGRESS_TTL_SECONDS = 60
const COMPLETED_TTL_SECONDS = 10 * 60

interface IdempotencyRecord {
  status: 'IN_PROGRESS' | 'COMPLETED'
  payloadHash: string
  lockToken?: string
  statusCode?: number
  body?: unknown
}

function stableStringify(value: unknown): string {
  if (typeof value === 'bigint') return JSON.stringify(value.toString())
  if (value instanceof Date) return JSON.stringify(value.toISOString())
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? 'null' : stableStringify(item))).join(',')}]`
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
    return `{${entries
      .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)
      .join(',')}}`
  }
  return JSON.stringify(value)
}

function hashPayload(body: unknown): string {
  return createHash('sha256').update(stableStringify(body ?? {})).digest('hex')
}

function toJsonSafe(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (_key, val) =>
      typeof val === 'bigint' ? val.toString() : val,
    ),
  )
}

function buildRedisKey(req: Request, rawKey: string): string {
  const userId = req.user?.userId ?? 'anon'
  const routePath = `${req.baseUrl}${req.path}`.replace(/\/+$/, '') || '/'
  return `idemp:${userId}:${req.method.toUpperCase()}:${routePath}:${rawKey}`
}

export async function idempotencyMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const rawHeader = req.headers[IDEMPOTENCY_HEADER]
  if (rawHeader === undefined) {
    return next()
  }

  const key = Array.isArray(rawHeader) ? rawHeader[0]?.trim() : rawHeader.trim()
  if (!key || !IDEMPOTENCY_KEY_REGEX.test(key)) {
    throw new BadRequestError(
      'Header Idempotency-Key phải dài 8-128 ký tự và chỉ gồm chữ, số, dấu gạch ngang hoặc gạch dưới',
    )
  }

  const redisKey = buildRedisKey(req, key)
  const payloadHash = hashPayload(req.body)
  const lockToken = randomUUID()
  const inProgressRecord: IdempotencyRecord = {
    status: 'IN_PROGRESS',
    payloadHash,
    lockToken,
  }
  const inProgressValue = JSON.stringify(inProgressRecord)

  let acquired: boolean
  try {
    acquired = await setNxWithTtl(
      redisKey,
      inProgressValue,
      IN_PROGRESS_TTL_SECONDS,
    )
  } catch (err) {
    logger.warn({ err, redisKey }, 'Redis unavailable — bypassing idempotency check')
    return next()
  }

  if (!acquired) {
    let cached: { raw: string; data: IdempotencyRecord | null } | null
    try {
      cached = await getJson<IdempotencyRecord>(redisKey)
    } catch (err) {
      logger.warn({ err, redisKey }, 'Redis read failed — bypassing idempotency check')
      return next()
    }

    if (!cached?.data) {
      throw new ConflictError('Yêu cầu đang được xử lý, vui lòng thử lại sau giây lát')
    }
    if (cached.data.payloadHash !== payloadHash) {
      throw new ConflictError(
        'Idempotency-Key đã được sử dụng cho một yêu cầu với dữ liệu khác',
      )
    }
    if (cached.data.status === 'IN_PROGRESS') {
      throw new ConflictError('Yêu cầu đang được xử lý, vui lòng không gửi lặp')
    }

    res.setHeader('X-Idempotent-Replayed', 'true')
    return res.status(cached.data.statusCode ?? 200).json(cached.data.body)
  }

  const originalJson = res.json.bind(res)
  let lockReleased = false
  let jsonIntercepted = false

  const releaseOwnLock = async () => {
    if (lockReleased) return
    lockReleased = true
    await releaseLockIfMatch(redisKey, inProgressValue).catch((err) => {
      logger.warn({ err, redisKey }, 'Failed to release idempotency lock')
    })
  }

  res.json = ((body: unknown) => {
    if (jsonIntercepted) {
      return originalJson(body)
    }
    jsonIntercepted = true
    const statusCode = res.statusCode
    const shouldCache = statusCode >= 200 && statusCode < 300

    void (async () => {
      try {
        if (shouldCache) {
          const completedRecord: IdempotencyRecord = {
            status: 'COMPLETED',
            payloadHash,
            statusCode,
            body: toJsonSafe(body),
          }
          await setJsonWithTtl(redisKey, completedRecord, COMPLETED_TTL_SECONDS)
          lockReleased = true
        } else {
          await releaseOwnLock()
        }
      } catch (err) {
        logger.warn({ err, redisKey }, 'Failed to persist idempotent response')
        await releaseOwnLock()
      } finally {
        if (!res.writableEnded && !res.destroyed) {
          originalJson(body)
        }
      }
    })()

    return res
  }) as Response['json']

  res.on('finish', () => {
    if (!jsonIntercepted) {
      void releaseOwnLock()
    }
  })

  return next()
}
