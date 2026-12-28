import type { Request } from 'express'
import {
  SecurityActionType,
  SeverityLevel,
  UserStatus,
} from '@/generated/prisma/client'
import { envConfig } from '@/config/env.config'
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from '@/common/errors'
import { SECURITY_CONSTANTS } from '@/common/constants'
import { createLogger } from '@/common/logger'
import { disconnectUserSockets } from '@/common/websocket'
import { sendVerificationEmail } from '@/common/service/mail.service'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import { recordReferralOnRegister } from '@/modules/engage-promo/referral/referral.service'
import * as authRepo from './auth.repo'
import type { SafeUserProfile } from './auth.repo'
import {
  acquireOtpCooldown,
  clearOtpChallenge,
  consumeOtpChallenge,
  forgotOtpKeys,
  generateOtp,
  hashOtp,
  type PendingForgotOtp,
  type PendingRegistration,
  readOtpChallenge,
  registerOtpKeys,
  saveOtpChallenge,
  verifyOtpWithLimit,
} from './helpers/otp'
import {
  hashPassword,
  verifyDummyPassword,
  verifyPassword,
} from './helpers/password'
import {
  type AuthTokens,
  isSessionRevoked,
  issueAuthTokens,
  type RefreshTokenPayload,
  registerRefreshSession,
  type ResetTokenPayload,
  revokeSession,
  rotateRefreshSession,
  signResetToken,
  verifyAccessJwt,
  verifyRefreshJwt,
  verifyResetJwt,
} from './helpers/token'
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

export type { AuthTokens }

export interface LoginResult extends AuthTokens {
  user: SafeUserProfile
}

export async function requestRegisterOtp(
  input: RegisterInput,
): Promise<{ message: string }> {
  const [emailExists, phoneExists] = await Promise.all([
    authRepo.existsUserByEmail(input.email),
    authRepo.existsUserByPhone(input.phoneNumber),
  ])
  if (emailExists) {
    throw new ConflictError('Email này đã được sử dụng')
  }
  if (phoneExists) {
    throw new ConflictError('Số điện thoại này đã được sử dụng')
  }

  const { dataKey, cooldownKey, attemptsKey } = registerOtpKeys(input.email)

  const acquired = await acquireOtpCooldown(cooldownKey)
  if (!acquired) {
    throw new AppError(
      `Vui lòng đợi ${SECURITY_CONSTANTS.OTP_COOLDOWN_SECONDS} giây trước khi yêu cầu gửi lại mã OTP`,
      429,
    )
  }

  try {
    const passwordHash = await hashPassword(input.password)
    const otp = generateOtp()
    const pendingPayload: PendingRegistration = {
      fullName: input.fullName,
      email: input.email,
      phoneNumber: input.phoneNumber,
      passwordHash,
      referralCode: input.referralCode,
      policyAcceptedAt: new Date().toISOString(),
      otpHash: hashOtp(input.email, otp),
    }

    await saveOtpChallenge({
      dataKey,
      attemptsKey,
      payload: pendingPayload,
    })

    if (envConfig.NODE_ENV === 'development') {
      logger.info({ email: input.email, otp }, 'Dev registration OTP generated')
    }

    await sendVerificationEmail(input.email, otp)
  } catch (error) {
    await clearOtpChallenge(dataKey, cooldownKey, attemptsKey)
    throw error
  }

  return { message: 'Mã OTP xác thực đã được gửi đến email của bạn' }
}

export async function verifyRegisterOtp(
  input: VerifyRegisterOtpInput,
): Promise<SafeUserProfile> {
  const { dataKey, cooldownKey, attemptsKey } = registerOtpKeys(input.email)
  const expiredMessage = 'Mã OTP đã hết hạn hoặc chưa được yêu cầu'

  const pending = await readOtpChallenge<PendingRegistration>({
    dataKey,
    attemptsKey,
    expiredMessage,
  })

  await verifyOtpWithLimit({
    email: pending.email,
    otp: input.otp,
    expectedHash: pending.otpHash,
    dataKey,
    attemptsKey,
    exceededMessage: `Bạn đã nhập sai OTP quá ${SECURITY_CONSTANTS.OTP_MAX_ATTEMPTS} lần. Vui lòng đăng ký lại`,
  })

  await consumeOtpChallenge<PendingRegistration>({
    dataKey,
    attemptsKey,
    expiredMessage,
  })

  const emailExists = await authRepo.existsUserByEmail(pending.email)
  if (emailExists) {
    throw new ConflictError('Email này đã được sử dụng')
  }

  const referralCode = pending.referralCode
  const result = await authRepo.createUserInTransaction(
    {
      fullName: pending.fullName,
      email: pending.email,
      phoneNumber: pending.phoneNumber,
      passwordHash: pending.passwordHash,
      policyAcceptedAt: pending.policyAcceptedAt,
    },
    referralCode
      ? async (tx, userId) => {
          await recordReferralOnRegister(tx, {
            referralCode,
            referredUserId: userId,
          })
        }
      : undefined,
  )

  if (result.status === 'conflict') {
    throw new ConflictError(
      result.field === 'phoneNumber'
        ? 'Số điện thoại này đã được sử dụng'
        : 'Email này đã được sử dụng',
    )
  }

  await clearOtpChallenge(cooldownKey)

  return result.user
}

export async function login(input: LoginInput, req: Request): Promise<LoginResult> {
  const user = await authRepo.findUserForAuthByEmail(input.email)

  if (!user) {
    await verifyDummyPassword(input.password)
    await recordSecurityAuditLog({
      req,
      actionType: SecurityActionType.LOGIN_FAILED,
      targetEntity: 'User',
      targetId: null,
      details: 'Login failed: unknown email',
      severity: SeverityLevel.WARNING,
      userId: null,
    })
    throw new UnauthorizedError('Email hoặc mật khẩu không chính xác')
  }

  // So mật khẩu trước khi lộ trạng thái banned/locked.
  const isPasswordValid = await verifyPassword(input.password, user.passwordHash)
  const isBanned = user.status === UserStatus.BANNED
  const isLocked = !!user.lockedUntil && user.lockedUntil > new Date()

  if (!isPasswordValid) {
    if (isBanned || isLocked) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.LOGIN_FAILED,
        targetEntity: 'User',
        targetId: user.id,
        details: isBanned
          ? 'Failed login attempt on BANNED account'
          : 'Failed login attempt on temporarily LOCKED account',
        severity: SeverityLevel.WARNING,
        userId: user.id,
      })
      throw new UnauthorizedError('Email hoặc mật khẩu không chính xác')
    }

    const attemptResult = await authRepo.recordFailedLoginAttempt(
      user.id,
      SECURITY_CONSTANTS.MAX_FAILED_LOGIN_ATTEMPTS,
      SECURITY_CONSTANTS.ACCOUNT_LOCK_MINUTES,
    )

    if (attemptResult.lockedUntil && attemptResult.lockedUntil > new Date()) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ACCOUNT_LOCKED,
        targetEntity: 'User',
        targetId: user.id,
        details: `Account locked for ${SECURITY_CONSTANTS.ACCOUNT_LOCK_MINUTES} minutes after ${attemptResult.failedLoginCount} failed attempts`,
        severity: SeverityLevel.CRITICAL,
        userId: user.id,
      })
    } else {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.LOGIN_FAILED,
        targetEntity: 'User',
        targetId: user.id,
        details: `Failed login attempt ${attemptResult.failedLoginCount}/${SECURITY_CONSTANTS.MAX_FAILED_LOGIN_ATTEMPTS}`,
        severity: SeverityLevel.WARNING,
        userId: user.id,
      })
    }
    throw new UnauthorizedError('Email hoặc mật khẩu không chính xác')
  }

  if (isBanned) {
    throw new ForbiddenError('Tài khoản của bạn đã bị khóa vĩnh viễn')
  }

  if (isLocked && user.lockedUntil) {
    const remainingMinutes = Math.max(
      1,
      Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000),
    )
    throw new ForbiddenError(
      `Tài khoản đang bị tạm khóa. Vui lòng thử lại sau ${remainingMinutes} phút`,
    )
  }

  if (user.failedLoginCount > 0 || user.lockedUntil !== null) {
    await authRepo.resetLoginAttempts(user.id)
  }
  const tokens = issueAuthTokens(user)
  await registerRefreshSession(
    tokens.sid,
    tokens.refreshJti,
    tokens.refreshTtlSeconds,
  )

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
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
  }
}

export async function refreshToken(
  token: string | undefined,
  req?: Request,
): Promise<AuthTokens> {
  if (!token) {
    throw new UnauthorizedError('Thiếu refresh token')
  }

  let payload: RefreshTokenPayload
  try {
    payload = verifyRefreshJwt(token)
  } catch {
    throw new UnauthorizedError('Refresh token không hợp lệ hoặc đã hết hạn')
  }

  if (
    typeof payload.userId !== 'number' ||
    typeof payload.tokenVersion !== 'number' ||
    payload.type !== 'refresh' ||
    typeof payload.sid !== 'string' ||
    !payload.sid ||
    typeof payload.jti !== 'string' ||
    !payload.jti
  ) {
    throw new UnauthorizedError('Refresh token không đúng định dạng')
  }

  const nowSec = Math.floor(Date.now() / 1000)
  if (typeof payload.absExp === 'number' && payload.absExp <= nowSec) {
    await revokeSession(payload.sid)
    throw new UnauthorizedError(
      'Phiên đăng nhập đã hết thời hạn tối đa. Vui lòng đăng nhập lại',
    )
  }

  if (await isSessionRevoked(payload.sid)) {
    throw new UnauthorizedError('Phiên đăng nhập không hợp lệ hoặc đã bị thu hồi')
  }

  const user = await authRepo.findUserForRefreshById(payload.userId)
  if (!user || user.status !== UserStatus.ACTIVE || user.tokenVersion !== payload.tokenVersion) {
    throw new UnauthorizedError('Phiên đăng nhập không hợp lệ hoặc đã bị thu hồi')
  }

  const nextTokens = issueAuthTokens(user, payload.sid, payload.absExp)
  const rotated = await rotateRefreshSession(
    payload.sid,
    payload.jti,
    nextTokens.refreshJti,
    nextTokens.refreshTtlSeconds,
  )
  if (rotated === 'MISMATCH') {
    await revokeSession(payload.sid)
    disconnectUserSockets(user.id)
    if (req) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'User',
        targetId: user.id,
        details: `[REFRESH_TOKEN_REUSE] Detected reused refresh token for sid=${payload.sid}; session revoked`,
        severity: SeverityLevel.CRITICAL,
        userId: user.id,
      })
    }
    throw new UnauthorizedError(
      'Phát hiện bất thường phiên đăng nhập. Vui lòng đăng nhập lại',
    )
  }
  if (rotated === 'MISSING') {
    throw new UnauthorizedError('Phiên đăng nhập đã hết hạn hoặc bị thu hồi')
  }

  return {
    accessToken: nextTokens.accessToken,
    refreshToken: nextTokens.refreshToken,
  }
}

export async function logout(
  refreshTokenValue: string | undefined,
  accessTokenValue?: string,
): Promise<void> {
  if (refreshTokenValue) {
    try {
      const payload = verifyRefreshJwt(refreshTokenValue)
      if (typeof payload.userId === 'number' && payload.type === 'refresh') {
        if (typeof payload.sid === 'string' && payload.sid) {
          await revokeSession(payload.sid)
        } else {
          await authRepo.incrementTokenVersionIfMatches(
            payload.userId,
            payload.tokenVersion,
          )
        }
        disconnectUserSockets(payload.userId)
        return
      }
    } catch {
      // Tiếp tục thử thu hồi bằng access token nếu refresh token hết hạn/lỗi
    }
  }
  if (accessTokenValue) {
    try {
      const payload = verifyAccessJwt(accessTokenValue) as {
        sid?: string
        userId?: number
      }
      if (typeof payload.sid === 'string' && payload.sid) {
        // Không truyền exp của Access Token (1h) để Redis giữ blacklist đủ TTL của Refresh Token (7d)
        await revokeSession(payload.sid)
      }
      if (typeof payload.userId === 'number') {
        disconnectUserSockets(payload.userId)
      }
    } catch {
      // Bỏ qua token không hợp lệ/đã hết hạn
    }
  }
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

  const { dataKey, cooldownKey, attemptsKey } = forgotOtpKeys(input.email)

  const acquired = await acquireOtpCooldown(cooldownKey)
  if (!acquired) {
    return neutralResponse
  }

  const otp = generateOtp()
  const otpPayload: PendingForgotOtp = {
    otpHash: hashOtp(input.email, otp),
  }

  await saveOtpChallenge({
    dataKey,
    attemptsKey,
    payload: otpPayload,
  })

  if (envConfig.NODE_ENV === 'development') {
    logger.info({ email: input.email, otp }, 'Dev forgot-password OTP generated')
  }

  void sendVerificationEmail(input.email, otp).catch(async (error: unknown) => {
    logger.error(
      { err: error, email: input.email },
      'Failed to send forgot-password OTP email',
    )
    await clearOtpChallenge(dataKey, cooldownKey, attemptsKey)
  })

  return neutralResponse
}

export async function verifyForgotOtp(
  input: VerifyOtpInput,
): Promise<{ resetToken: string }> {
  const { dataKey, attemptsKey } = forgotOtpKeys(input.email)
  const expiredMessage = 'Mã OTP đã hết hạn hoặc không hợp lệ'

  const stored = await readOtpChallenge<PendingForgotOtp>({
    dataKey,
    attemptsKey,
    expiredMessage,
  })

  await verifyOtpWithLimit({
    email: input.email,
    otp: input.otp,
    expectedHash: stored.otpHash,
    dataKey,
    attemptsKey,
    exceededMessage: `Bạn đã nhập sai OTP quá ${SECURITY_CONSTANTS.OTP_MAX_ATTEMPTS} lần. Vui lòng yêu cầu mã mới`,
  })

  await consumeOtpChallenge<PendingForgotOtp>({
    dataKey,
    attemptsKey,
    expiredMessage,
  })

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
    payload = verifyResetJwt(input.resetToken)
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

  const newPasswordHash = await hashPassword(input.newPassword)
  const updatedCount = await authRepo.updatePasswordIfTokenVersionMatches(
    user.id,
    payload.tokenVersion,
    newPasswordHash,
  )
  if (updatedCount !== 1) {
    throw new UnauthorizedError('Token đặt lại mật khẩu đã được sử dụng hoặc không còn hiệu lực')
  }

  disconnectUserSockets(user.id)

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

  const isCurrentValid = await verifyPassword(input.currentPassword, user.passwordHash)
  if (!isCurrentValid) {
    throw new UnauthorizedError('Mật khẩu hiện tại không chính xác')
  }

  if (input.newPassword === input.currentPassword) {
    throw new BadRequestError('Mật khẩu mới không được trùng với mật khẩu hiện tại')
  }

  const newPasswordHash = await hashPassword(input.newPassword)
  const updatedUser = await authRepo.updatePasswordAndRevokeTokens(user.id, newPasswordHash)

  disconnectUserSockets(user.id)

  await recordSecurityAuditLog({
    req,
    actionType: SecurityActionType.PASSWORD_CHANGED,
    targetEntity: 'User',
    targetId: user.id,
    details: 'User changed password',
    severity: SeverityLevel.INFO,
    userId: user.id,
  })

  const tokens = issueAuthTokens(updatedUser)
  await registerRefreshSession(
    tokens.sid,
    tokens.refreshJti,
    tokens.refreshTtlSeconds,
  )
  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
  }
}
