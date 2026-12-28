import rateLimit from 'express-rate-limit'
import { RedisStore, type RedisReply } from 'rate-limit-redis'
import { redisClient } from '@/database/redis'

const createRedisStore = (prefix: string) =>
  new RedisStore({
    prefix,
    sendCommand: (command: string, ...args: string[]) =>
      redisClient.call(command, ...args) as Promise<RedisReply>,
  })

export const strictAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  passOnStoreError: false,
  store: createRedisStore('rl:strict-auth:'),
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Quá nhiều yêu cầu xác thực. Vui lòng thử lại sau 15 phút.',
    },
  },
})

export const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  passOnStoreError: false,
  store: createRedisStore('rl:refresh:'),
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Quá nhiều yêu cầu làm mới phiên. Vui lòng thử lại sau 15 phút.',
    },
  },
})

export const otpLimiter = rateLimit({
  windowMs: 2 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  store: createRedisStore('rl:otp:'),
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Quá nhiều yêu cầu gửi mã OTP. Vui lòng thử lại sau 2 phút.',
    },
  },
})

export const generalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
  passOnStoreError: true,
  store: createRedisStore('rl:general:'),
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Tốc độ gửi yêu cầu quá nhanh. Vui lòng thử lại sau.',
    },
  },
})

export const uploadLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  passOnStoreError: true,
  store: createRedisStore('rl:upload:'),
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Tốc độ tải file quá nhanh. Vui lòng thử lại sau 1 phút.',
    },
  },
})

export const analyticsEventLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60, // Cao hơn ngưỡng phát hiện click ảo (20/phút) để vẫn ghi log nghi ngờ, nhưng chặn flood sập DB
  standardHeaders: true,
  legacyHeaders: false,
  passOnStoreError: true,
  store: createRedisStore('rl:analytics-events:'),
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Quá nhiều sự kiện gửi lên trong thời gian ngắn.',
    },
  },
})

export const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  passOnStoreError: true,
  store: createRedisStore('rl:webhook:'),
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Quá nhiều yêu cầu webhook trong thời gian ngắn.',
    },
  },
})

export const aiAssistantLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 15,
  keyGenerator: (req) =>
    req.user?.userId ? `user:${req.user.userId}` : `ip:${req.ip ?? 'unknown'}`,
  standardHeaders: true,
  legacyHeaders: false,
  passOnStoreError: true,
  store: createRedisStore('rl:ai-assistant:'),
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message:
        'Bạn gửi câu hỏi cho Trợ lý AI quá nhanh. Vui lòng thử lại sau 1 phút.',
    },
  },
})