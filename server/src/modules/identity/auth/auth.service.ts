import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import type { CookieOptions, Request } from 'express'
import { SecurityActionType, SeverityLevel, UserStatus } from '@/generated/prisma/client'
import { envConfig } from '@/config/env.config'
import { prisma } from '@/database/prisma'
import { redisClient } from '@/database/redis'
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from '@/common/errors'
import { SECURITY_CONSTANTS } from '@/common/constants'
import { createLogger } from '@/common/logger'
import { sendVerificationEmail } from '@/common/service/mail.service'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import { recordReferralOnRegister } from '@/modules/engage-promo/referral/referral.service'
import type { AccessTokenPayload } from '@/types/express'
import * as authRepo from './auth.repo'
import type { SafeUserProfile } from './auth.repo'
import type {
  ChangePasswordInput,
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  VerifyOtpInput,
  VerifyRegisterOtpInput,
} from './auth.schema'

const logger = createLogger('AuthService')

const BCRYPT_SALT_ROUNDS = 10
const ACCESS_TOKEN_MAX_AGE_MS = 60 * 60 * 1000
const REFRESH_TOKEN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const DUMMY_PASSWORD_HASH =
  '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy'

interface PendingRegistration {
  fullName: string
  email: string
  phoneNumber: string
  passwordHash: string
  referralCode?: string
  otpHash: string
  attempts: number
}

interface PendingForgotOtp {
  otpHash: string
  attempts: number
}

interface RefreshTokenPayload {
  userId: number
  tokenVersion: number
  type: 'refresh'
}

interface ResetTokenPayload {
  userId: number
  tokenVersion: number
  purpose: 'PASSWORD_RESET'
}

export interface AuthTokens {
  accessToken: string
  refreshToken: string
}

export interface LoginResult extends AuthTokens {
  user: SafeUserProfile
}

const registerPendingKey = (email: string) => `auth:register:pending:${email}`
const registerCooldownKey = (email: string) => `auth:register:cooldown:${email}`
const forgotOtpKey = (email: string) => `auth:forgot:otp:${email}`
const forgotCooldownKey = (email: string) => `auth:forgot:cooldown:${email}`

function hashOtp(otp: string): string {
  return crypto.createHash('sha256').update(otp).digest('hex')
}

function generateOtp(): string {
  return String(crypto.randomInt(100000, 1000000))
}

function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, envConfig.ACCESS_TOKEN_SECRET, {
    expiresIn: envConfig.ACCESS_TOKEN_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  })
}

function signRefreshToken(payload: RefreshTokenPayload): string {
  return jwt.sign(payload, envConfig.REFRESH_TOKEN_SECRET, {
    expiresIn: envConfig.REFRESH_TOKEN_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  })
}

function signResetToken(payload: ResetTokenPayload): string {
  return jwt.sign(payload, envConfig.RESET_TOKEN_SECRET, {
    expiresIn: '10m',
  })
}

function issueAuthTokens(user: {
  id: number
  role: AccessTokenPayload['role']
  tokenVersion: number
  email: string
}): AuthTokens {
  const accessToken = signAccessToken({
    userId: user.id,
    role: user.role,
    tokenVersion: user.tokenVersion,
    email: user.email,
  })
  const refreshToken = signRefreshToken({
    userId: user.id,
    tokenVersion: user.tokenVersion,
    type: 'refresh',
  })
  return { accessToken, refreshToken }
}

export function getAccessCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: envConfig.NODE_ENV === 'production',
    path: '/',
    maxAge: ACCESS_TOKEN_MAX_AGE_MS,
  }
}

export function getRefreshCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: envConfig.NODE_ENV === 'production',
    path: '/',
    maxAge: REFRESH_TOKEN_MAX_AGE_MS,
  }
}

export function getClearCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: envConfig.NODE_ENV === 'production',
    path: '/',
  }
}

export async function requestRegisterOtp(
  input: RegisterInput,
): Promise<{ message: string }> {
  const emailExists = await authRepo.existsUserByEmail(input.email)
  if (emailExists) {
    throw new ConflictError('Email này đã được sử dụng')
  }

  const cooldownExists = await redisClient.exists(registerCooldownKey(input.email))
  if (cooldownExists) {
    throw new AppError(
      `Vui lòng đợi ${SECURITY_CONSTANTS.OTP_COOLDOWN_SECONDS} giây trước khi yêu cầu gửi lại mã OTP`,
      429,
    )
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS)
  const otp = generateOtp()
  const pendingPayload: PendingRegistration = {
    fullName: input.fullName,
    email: input.email,
    phoneNumber: input.phoneNumber,
    passwordHash,
    referralCode: input.referralCode,
    otpHash: hashOtp(otp),
    attempts: 0,
  }

  await redisClient.set(
    registerPendingKey(input.email),
    JSON.stringify(pendingPayload),
    'EX',
    SECURITY_CONSTANTS.OTP_TTL_SECONDS,
  )
  await redisClient.set(
    registerCooldownKey(input.email),
    '1',
    'EX',
    SECURITY_CONSTANTS.OTP_COOLDOWN_SECONDS,
  )

  if (envConfig.NODE_ENV === 'development') {
    logger.info({ email: input.email, otp }, 'Dev registration OTP generated')
  }

  await sendVerificationEmail(input.email, otp)

  return { message: 'Mã OTP xác thực đã được gửi đến email của bạn' }
}

export async function verifyRegisterOtp(
  input: VerifyRegisterOtpInput,
): Promise<SafeUserProfile> {
  const pendingKey = registerPendingKey(input.email)
  const rawPending = await redisClient.get(pendingKey)
  if (!rawPending) {
    throw new BadRequestError('Mã OTP đã hết hạn hoặc chưa được yêu cầu')
  }

  const pending = JSON.parse(rawPending) as PendingRegistration

  if (hashOtp(input.otp) !== pending.otpHash) {
    const nextAttempts = pending.attempts + 1
    if (nextAttempts >= SECURITY_CONSTANTS.MAX_FAILED_LOGIN_ATTEMPTS) {
      await redisClient.del(pendingKey)
      throw new BadRequestError('Bạn đã nhập sai OTP quá 5 lần. Vui lòng đăng ký lại')
    }
    await redisClient.set(
      pendingKey,
      JSON.stringify({ ...pending, attempts: nextAttempts }),
      'KEEPTTL',
    )
    throw new BadRequestError('Mã OTP không chính xác')
  }

  const emailExists = await authRepo.existsUserByEmail(pending.email)
  if (emailExists) {
    await redisClient.del(pendingKey)
    throw new ConflictError('Email này đã được sử dụng')
  }

  const createdUser = await prisma.$transaction(async (tx) => {
    const user = await authRepo.createUser(tx, {
      fullName: pending.fullName,
      email: pending.email,
      phoneNumber: pending.phoneNumber,
      passwordHash: pending.passwordHash,
    })

    if (pending.referralCode) {
      await recordReferralOnRegister(tx, {
        referralCode: pending.referralCode,
        referredUserId: user.id,
      })
    }

    return user
  })

  await redisClient.del(pendingKey, registerCooldownKey(input.email))

  return createdUser
}

export async function login(input: LoginInput, req: Request): Promise<LoginResult> {
  const user = await authRepo.findUserForAuthByEmail(input.email)

  if (!user) {
    await bcrypt.compare(input.password, DUMMY_PASSWORD_HASH)
    await recordSecurityAuditLog({
      req,
      actionType: SecurityActionType.LOGIN_FAILED,
      targetEntity: 'User',
      targetId: null,
      details: `Login failed: unknown email (${input.email})`,
      severity: SeverityLevel.WARNING,
      userId: null,
    })
    throw new UnauthorizedError('Email hoặc mật khẩu không chính xác')
  }

  if (user.status === UserStatus.BANNED) {
    throw new ForbiddenError('Tài khoản của bạn đã bị khóa vĩnh viễn')
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const remainingMinutes = Math.max(
      1,
      Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000),
    )
    throw new ForbiddenError(
      `Tài khoản đang bị tạm khóa. Vui lòng thử lại sau ${remainingMinutes} phút`,
    )
  }

  const isPasswordValid = await bcrypt.compare(input.password, user.passwordHash)
  if (!isPasswordValid) {
    const nextFailedCount = user.failedLoginCount + 1

    if (nextFailedCount >= SECURITY_CONSTANTS.MAX_FAILED_LOGIN_ATTEMPTS) {
      const lockedUntil = new Date(
        Date.now() + SECURITY_CONSTANTS.ACCOUNT_LOCK_MINUTES * 60 * 1000,
      )
      await authRepo.recordFailedLoginAttempt(user.id, nextFailedCount, lockedUntil)
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ACCOUNT_LOCKED,
        targetEntity: 'User',
        targetId: user.id,
        details: `Account locked for ${SECURITY_CONSTANTS.ACCOUNT_LOCK_MINUTES} minutes after ${nextFailedCount} failed attempts`,
        severity: SeverityLevel.CRITICAL,
        userId: user.id,
      })
      throw new ForbiddenError(
        `Bạn đã nhập sai mật khẩu quá nhiều lần. Tài khoản bị tạm khóa ${SECURITY_CONSTANTS.ACCOUNT_LOCK_MINUTES} phút`,
      )
    }

    await authRepo.recordFailedLoginAttempt(user.id, nextFailedCount, null)
    await recordSecurityAuditLog({
      req,
      actionType: SecurityActionType.LOGIN_FAILED,
      targetEntity: 'User',
      targetId: user.id,
      details: `Failed login attempt ${nextFailedCount}/${SECURITY_CONSTANTS.MAX_FAILED_LOGIN_ATTEMPTS}`,
      severity: SeverityLevel.WARNING,
      userId: user.id,
    })
    throw new UnauthorizedError('Email hoặc mật khẩu không chính xác')
  }

  await authRepo.resetLoginAttempts(user.id)
  const tokens = issueAuthTokens(user)

  await recordSecurityAuditLog({
    req,
    actionType: SecurityActionType.LOGIN_SUCCESS,
    targetEntity: 'User',
    targetId: user.id,
    details: 'User logged in successfully',
    severity: SeverityLevel.INFO,
    userId: user.id,
  })

  return {
    user: authRepo.toSafeUserProfile(user),
    ...tokens,
  }
}

export async function refreshToken(token: string | undefined): Promise<AuthTokens> {
  if (!token) {
    throw new UnauthorizedError('Thiếu refresh token')
  }

  let payload: RefreshTokenPayload
  try {
    payload = jwt.verify(token, envConfig.REFRESH_TOKEN_SECRET) as RefreshTokenPayload
  } catch {
    throw new UnauthorizedError('Refresh token không hợp lệ hoặc đã hết hạn')
  }

  if (
    typeof payload.userId !== 'number' ||
    typeof payload.tokenVersion !== 'number' ||
    payload.type !== 'refresh'
  ) {
    throw new UnauthorizedError('Refresh token không đúng định dạng')
  }

  const user = await authRepo.findUserForRefreshById(payload.userId)
  if (!user || user.status !== UserStatus.ACTIVE || user.tokenVersion !== payload.tokenVersion) {
    throw new UnauthorizedError('Phiên đăng nhập không hợp lệ hoặc đã bị thu hồi')
  }

  return issueAuthTokens(user)
}

export async function getMe(userId: number): Promise<SafeUserProfile> {
  const user = await authRepo.findSafeUserById(userId)
  if (!user) {
    throw new UnauthorizedError('Tài khoản không tồn tại')
  }
  return user
}

export async function forgotPassword(
  input: ForgotPasswordInput,
): Promise<{ message: string }> {
  const neutralResponse = {
    message: 'Nếu email tồn tại trong hệ thống, mã OTP khôi phục mật khẩu đã được gửi',
  }

  const user = await authRepo.findUserForAuthByEmail(input.email)
  if (!user || user.status !== UserStatus.ACTIVE) {
    return neutralResponse
  }

  const cooldownExists = await redisClient.exists(forgotCooldownKey(input.email))
  if (cooldownExists) {
    return neutralResponse
  }

  const otp = generateOtp()
  const otpPayload: PendingForgotOtp = {
    otpHash: hashOtp(otp),
    attempts: 0,
  }

  await redisClient.set(
    forgotOtpKey(input.email),
    JSON.stringify(otpPayload),
    'EX',
    SECURITY_CONSTANTS.OTP_TTL_SECONDS,
  )
  await redisClient.set(
    forgotCooldownKey(input.email),
    '1',
    'EX',
    SECURITY_CONSTANTS.OTP_COOLDOWN_SECONDS,
  )

  if (envConfig.NODE_ENV === 'development') {
    logger.info({ email: input.email, otp }, 'Dev forgot-password OTP generated')
  }

  await sendVerificationEmail(input.email, otp)

  return neutralResponse
}

export async function verifyForgotOtp(
  input: VerifyOtpInput,
): Promise<{ resetToken: string }> {
  const key = forgotOtpKey(input.email)
  const rawOtp = await redisClient.get(key)
  if (!rawOtp) {
    throw new BadRequestError('Mã OTP đã hết hạn hoặc không hợp lệ')
  }

  const stored = JSON.parse(rawOtp) as PendingForgotOtp
  if (hashOtp(input.otp) !== stored.otpHash) {
    const nextAttempts = stored.attempts + 1
    if (nextAttempts >= SECURITY_CONSTANTS.MAX_FAILED_LOGIN_ATTEMPTS) {
      await redisClient.del(key)
      throw new BadRequestError('Bạn đã nhập sai OTP quá 5 lần. Vui lòng yêu cầu mã mới')
    }
    await redisClient.set(
      key,
      JSON.stringify({ ...stored, attempts: nextAttempts }),
      'KEEPTTL',
    )
    throw new BadRequestError('Mã OTP không chính xác')
  }

  await redisClient.del(key)

  const user = await authRepo.findUserForAuthByEmail(input.email)
  if (!user || user.status !== UserStatus.ACTIVE) {
    throw new BadRequestError('Tài khoản không hợp lệ')
  }

  const resetToken = signResetToken({
    userId: user.id,
    tokenVersion: user.tokenVersion,
    purpose: 'PASSWORD_RESET',
  })

  return { resetToken }
}

export async function resetPassword(
  input: ResetPasswordInput,
  req: Request,
): Promise<{ message: string }> {
  let payload: ResetTokenPayload
  try {
    payload = jwt.verify(input.resetToken, envConfig.RESET_TOKEN_SECRET) as ResetTokenPayload
  } catch {
    throw new UnauthorizedError('Token đặt lại mật khẩu không hợp lệ hoặc đã hết hạn')
  }

  if (
    payload.purpose !== 'PASSWORD_RESET' ||
    typeof payload.userId !== 'number' ||
    typeof payload.tokenVersion !== 'number'
  ) {
    throw new UnauthorizedError('Token đặt lại mật khẩu không đúng định dạng')
  }

  const user = await authRepo.findUserForRefreshById(payload.userId)
  if (!user || user.status !== UserStatus.ACTIVE) {
    throw new UnauthorizedError('Tài khoản không hợp lệ')
  }
  if (user.tokenVersion !== payload.tokenVersion) {
    throw new UnauthorizedError('Token đặt lại mật khẩu đã được sử dụng hoặc không còn hiệu lực')
  }

  const newPasswordHash = await bcrypt.hash(input.newPassword, BCRYPT_SALT_ROUNDS)
  await authRepo.updatePasswordAndRevokeTokens(user.id, newPasswordHash)

  await recordSecurityAuditLog({
    req,
    actionType: SecurityActionType.PASSWORD_CHANGED,
    targetEntity: 'User',
    targetId: user.id,
    details: 'Password reset via OTP flow',
    severity: SeverityLevel.INFO,
    userId: user.id,
  })

  return { message: 'Đặt lại mật khẩu thành công' }
}

export async function changePassword(
  userId: number,
  input: ChangePasswordInput,
  req: Request,
): Promise<AuthTokens> {
  const user = await authRepo.findUserForPasswordChangeById(userId)
  if (!user || user.status !== UserStatus.ACTIVE) {
    throw new UnauthorizedError('Tài khoản không tồn tại hoặc đã bị khóa')
  }

  const isCurrentValid = await bcrypt.compare(input.currentPassword, user.passwordHash)
  if (!isCurrentValid) {
    throw new UnauthorizedError('Mật khẩu hiện tại không chính xác')
  }

  if (input.newPassword === input.currentPassword) {
    throw new BadRequestError('Mật khẩu mới không được trùng với mật khẩu hiện tại')
  }

  const newPasswordHash = await bcrypt.hash(input.newPassword, BCRYPT_SALT_ROUNDS)
  const updatedUser = await authRepo.updatePasswordAndRevokeTokens(user.id, newPasswordHash)

  await recordSecurityAuditLog({
    req,
    actionType: SecurityActionType.PASSWORD_CHANGED,
    targetEntity: 'User',
    targetId: user.id,
    details: 'User changed password',
    severity: SeverityLevel.INFO,
    userId: user.id,
  })

  return issueAuthTokens(updatedUser)
}
