import crypto from 'node:crypto'
import { envConfig } from '@/config/env.config'
import {
  consumeJson,
  deleteKeys,
  getJson,
  incrWithTtl,
  setJsonWithTtl,
  setNxWithTtl,
} from '@/database/redis'
import { BadRequestError } from '@/common/errors'
import { SECURITY_CONSTANTS } from '@/common/constants'

// Khóa HMAC riêng cho OTP, dẫn xuất từ RESET_TOKEN_SECRET (không dùng chung khóa thô với JWT).
const OTP_HMAC_KEY = crypto
  .createHmac('sha256', envConfig.RESET_TOKEN_SECRET)
  .update('otp-hmac-key:v1')
  .digest()

export interface PendingRegistration {
  fullName: string
  email: string
  phoneNumber: string
  passwordHash: string
  referralCode?: string
  policyAcceptedAt: string
  otpHash: string
}

export interface PendingForgotOtp {
  otpHash: string
}

export const registerOtpKeys = (email: string) => ({
  dataKey: `auth:register:pending:${email}`,
  cooldownKey: `auth:register:cooldown:${email}`,
  attemptsKey: `auth:register:attempts:${email}`,
})

export const forgotOtpKeys = (email: string) => ({
  dataKey: `auth:forgot:otp:${email}`,
  cooldownKey: `auth:forgot:cooldown:${email}`,
  attemptsKey: `auth:forgot:attempts:${email}`,
})

export function generateOtp(): string {
  return String(crypto.randomInt(100000, 1000000))
}

export function hashOtp(email: string, otp: string): string {
  return crypto
    .createHmac('sha256', OTP_HMAC_KEY)
    .update(`otp:${email}:${otp}`)
    .digest('hex')
}

function verifyOtpHash(email: string, otp: string, expectedHex: string): boolean {
  const actualBuf = Buffer.from(hashOtp(email, otp), 'hex')
  const expectedBuf = Buffer.from(expectedHex, 'hex')
  if (actualBuf.length !== expectedBuf.length) {
    return false
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf)
}

export function acquireOtpCooldown(cooldownKey: string): Promise<boolean> {
  return setNxWithTtl(cooldownKey, '1', SECURITY_CONSTANTS.OTP_COOLDOWN_SECONDS)
}

export async function saveOtpChallenge(params: {
  dataKey: string
  attemptsKey: string
  payload: unknown
}): Promise<void> {
  await setJsonWithTtl(params.dataKey, params.payload, SECURITY_CONSTANTS.OTP_TTL_SECONDS)
  await deleteKeys(params.attemptsKey)
}

export async function clearOtpChallenge(...keys: string[]): Promise<void> {
  await deleteKeys(...keys).catch(() => undefined)
}

export async function readOtpChallenge<T>(params: {
  dataKey: string
  attemptsKey: string
  expiredMessage: string
}): Promise<T> {
  const result = await getJson<T>(params.dataKey)
  if (!result) {
    throw new BadRequestError(params.expiredMessage)
  }
  if (!result.data) {
    await deleteKeys(params.dataKey, params.attemptsKey)
    throw new BadRequestError(params.expiredMessage)
  }
  return result.data
}

// Tăng số lần thử TRƯỚC khi so sánh để request song song không vượt được giới hạn.
// Thành công thì không xóa gì, caller tự consume.
export async function verifyOtpWithLimit(params: {
  email: string
  otp: string
  expectedHash: string
  dataKey: string
  attemptsKey: string
  exceededMessage: string
}): Promise<void> {
  const { email, otp, expectedHash, dataKey, attemptsKey, exceededMessage } = params
  const max = SECURITY_CONSTANTS.OTP_MAX_ATTEMPTS

  const attempts = await incrWithTtl(attemptsKey, SECURITY_CONSTANTS.OTP_TTL_SECONDS)
  if (attempts <= max && verifyOtpHash(email, otp, expectedHash)) {
    return
  }
  if (attempts >= max) {
    await deleteKeys(dataKey, attemptsKey)
    throw new BadRequestError(exceededMessage)
  }
  throw new BadRequestError('Mã OTP không chính xác')
}

export async function consumeOtpChallenge<T>(params: {
  dataKey: string
  attemptsKey: string
  expiredMessage: string
}): Promise<T> {
  const consumed = await consumeJson<T>(params.dataKey)
  await deleteKeys(params.attemptsKey)
  if (!consumed) {
    throw new BadRequestError(params.expiredMessage)
  }
  return consumed
}
