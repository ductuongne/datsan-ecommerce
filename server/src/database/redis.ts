import Redis from 'ioredis'
import { envConfig } from '@/config/env.config'
import { parseJson } from '@/common/helpers'

export const redisClient = new Redis(envConfig.REDIS_URL, {
  maxRetriesPerRequest: null, // Bắt buộc cho BullMQ Worker
  tls: envConfig.REDIS_URL.startsWith('rediss://')
    ? { rejectUnauthorized: envConfig.NODE_ENV === 'production' }
    : undefined,
  connectTimeout: 10_000,
})

redisClient.on('connect', () => {
  console.log('✅ Kết nối Redis thành công')
})

redisClient.on('error', (err) => {
  console.error('❌ Lỗi kết nối Redis:', err.message)
})

// INCR + EXPIRE atomic.
const INCR_WITH_TTL_SCRIPT = `
local c = redis.call('INCR', KEYS[1])
if c == 1 or redis.call('TTL', KEYS[1]) < 0 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
end
return c
`

export async function incrWithTtl(key: string, ttlSeconds: number): Promise<number> {
  const result = await redisClient.eval(
    INCR_WITH_TTL_SCRIPT,
    1,
    key,
    String(ttlSeconds),
  )
  return Number(result)
}

export async function setNxWithTtl(
  key: string,
  value: string,
  ttlSeconds: number,
): Promise<boolean> {
  const acquired = await redisClient.set(key, value, 'EX', ttlSeconds, 'NX')
  return acquired !== null
}

export async function setJsonWithTtl(
  key: string,
  value: unknown,
  ttlSeconds: number,
): Promise<void> {
  await redisClient.set(key, JSON.stringify(value), 'EX', ttlSeconds)
}

export async function getJson<T>(key: string): Promise<{ raw: string; data: T | null } | null> {
  const raw = await redisClient.get(key)
  if (!raw) {
    return null
  }
  return { raw, data: parseJson<T>(raw) }
}

export async function consumeJson<T>(key: string): Promise<T | null> {
  const raw = await redisClient.getdel(key)
  if (!raw) {
    return null
  }
  return parseJson<T>(raw)
}

export async function deleteKeys(...keys: string[]): Promise<void> {
  if (keys.length === 0) {
    return
  }
  await redisClient.del(...keys)
}

export async function setWithTtl(
  key: string,
  value: string,
  ttlSeconds: number,
): Promise<void> {
  await redisClient.set(key, value, 'EX', ttlSeconds)
}

export async function existsKey(key: string): Promise<boolean> {
  const count = await redisClient.exists(key)
  return count > 0
}

const RELEASE_LOCK_SCRIPT = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`

export async function releaseLockIfMatch(
  key: string,
  token: string,
): Promise<boolean> {
  const deleted = await redisClient.eval(RELEASE_LOCK_SCRIPT, 1, key, token)
  return Number(deleted) === 1
}

const ROTATE_KEY_VALUE_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if not current then
  return -1
end
if current == ARGV[1] then
  redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
  return 1
end
return 0
`

export type RotateKeyResult = 'ROTATED' | 'MISMATCH' | 'MISSING'

export async function rotateKeyValueWithTtl(
  key: string,
  expectedValue: string,
  nextValue: string,
  ttlSeconds: number,
): Promise<RotateKeyResult> {
  const result = Number(
    await redisClient.eval(
      ROTATE_KEY_VALUE_SCRIPT,
      1,
      key,
      expectedValue,
      nextValue,
      String(ttlSeconds),
    ),
  )
  if (result === 1) return 'ROTATED'
  if (result === 0) return 'MISMATCH'
  return 'MISSING'
}
