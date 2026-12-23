import { Request, Response, NextFunction } from 'express'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { envConfig } from '@/config/env.config'
import { UnauthorizedError, BadRequestError } from '@/common/errors'

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

export const vietQrWebhookGuard = (req: Request, _res: Response, next: NextFunction) => {
  const secret = envConfig.SEPAY_WEBHOOK_SECRET
  if (!secret) {
    throw new UnauthorizedError('SEPAY_WEBHOOK_SECRET chưa được cấu hình')
  }

  if (Buffer.isBuffer(req.body)) {
    req.rawBody = req.body
    try {
      req.body = JSON.parse(req.body.toString('utf8'))
    } catch {
      throw new BadRequestError('Webhook payload không phải JSON hợp lệ')
    }
  }

  // Case 1: SePay API Key header ("Authorization: Apikey <secret>")
  const authHeader = req.headers.authorization
  const apiKeyMatch = authHeader?.match(/^Apikey\s+(.+)$/i)
  if (apiKeyMatch) {
    const providedKey = apiKeyMatch[1].trim()
    if (safeCompare(providedKey, secret)) {
      return next()
    }
    throw new UnauthorizedError('Webhook API key không hợp lệ')
  }

  // Case 2: HMAC-SHA256 signature header ("x-sepay-signature")
  const signature = req.headers['x-sepay-signature']
  if (typeof signature === 'string' && req.rawBody) {
    const expected = createHmac('sha256', secret).update(req.rawBody).digest('hex')
    if (safeCompare(signature.trim(), expected)) {
      return next()
    }
    throw new UnauthorizedError('Chữ ký Webhook HMAC không hợp lệ')
  }

  throw new UnauthorizedError('Thiếu thông tin xác thực Webhook thanh toán')
}
