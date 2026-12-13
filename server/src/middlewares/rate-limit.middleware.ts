import rateLimit from 'express-rate-limit'

export const strictAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Quá nhiều yêu cầu xác thực. Vui lòng thử lại sau 15 phút.',
    },
  },
})

export const otpLimiter = rateLimit({
  windowMs: 2 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Quá nhiều yêu cầu gửi mã OTP. Vui lòng thử lại sau 2 phút.',
    },
  },
})

export const generalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Tốc độ gửi yêu cầu quá nhanh. Vui lòng thử lại sau.',
    },
  },
})
