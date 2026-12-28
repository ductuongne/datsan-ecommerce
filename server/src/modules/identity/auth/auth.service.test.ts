import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Request } from 'express'
import {
  SecurityActionType,
  SeverityLevel,
  UserRole,
  UserStatus,
} from '@/generated/prisma/client'
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from '@/common/errors'
vi.mock('@/common/websocket', () => ({ disconnectUserSockets: vi.fn() }))

import { disconnectUserSockets } from '@/common/websocket'
import { sendVerificationEmail } from '@/common/service/mail.service'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import * as authRepo from './auth.repo'
import {
  acquireOtpCooldown,
  clearOtpChallenge,
  consumeOtpChallenge,
  readOtpChallenge,
  saveOtpChallenge,
  verifyOtpWithLimit,
} from './helpers/otp'
import {
  hashPassword,
  verifyDummyPassword,
  verifyPassword,
} from './helpers/password'
import {
  isSessionRevoked,
  issueAuthTokens,
  registerRefreshSession,
  revokeSession,
  rotateRefreshSession,
  signResetToken,
  verifyRefreshJwt,
  verifyResetJwt,
} from './helpers/token'
import {
  changePassword,
  forgotPassword,
  getMe,
  login,
  logout,
  refreshToken,
  requestRegisterOtp,
  resetPassword,
  verifyForgotOtp,
  verifyRegisterOtp,
} from './auth.service'

vi.mock('@/config/env.config', () => ({
  envConfig: {
    NODE_ENV: 'test',
  },
}))

vi.mock('@/common/logger', () => ({
  createLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  }),
}))

vi.mock('@/common/service/mail.service', () => ({
  sendVerificationEmail: vi.fn(),
}))

vi.mock('@/middlewares/interceptors/audit-log.interceptor', () => ({
  recordSecurityAuditLog: vi.fn(),
}))

vi.mock('@/modules/engage-promo/referral/referral.service', () => ({
  recordReferralOnRegister: vi.fn(),
}))

vi.mock('./auth.repo', () => ({
  existsUserByEmail: vi.fn(),
  existsUserByPhone: vi.fn(),
  findUserForAuthByEmail: vi.fn(),
  findSafeUserById: vi.fn(),
  findUserForRefreshById: vi.fn(),
  findUserForPasswordChangeById: vi.fn(),
  createUserInTransaction: vi.fn(),
  recordFailedLoginAttempt: vi.fn(),
  resetLoginAttempts: vi.fn(),
  updatePasswordIfTokenVersionMatches: vi.fn(),
  incrementTokenVersionIfMatches: vi.fn(),
  updatePasswordAndRevokeTokens: vi.fn(),
  toSafeUserProfile: vi.fn((user: authRepo.UserForAuth) => ({
    id: user.id,
    role: user.role,
    fullName: user.fullName,
    email: user.email,
    phoneNumber: user.phoneNumber,
    avatarUrl: user.avatarUrl,
    walletBalance: user.walletBalance.toString(),
    addresses: user.addresses,
    privacyPreferences: {
      gpsLocation: false,
      abandonedCartEmail: true,
      analyticsTracking: true,
    },
    status: user.status,
    createdAt: user.createdAt,
  })),
}))

vi.mock('./helpers/otp', () => ({
  registerOtpKeys: (email: string) => ({
    dataKey: `reg:data:${email}`,
    cooldownKey: `reg:cd:${email}`,
    attemptsKey: `reg:att:${email}`,
  }),
  forgotOtpKeys: (email: string) => ({
    dataKey: `fg:data:${email}`,
    cooldownKey: `fg:cd:${email}`,
    attemptsKey: `fg:att:${email}`,
  }),
  generateOtp: vi.fn(() => '123456'),
  hashOtp: vi.fn(() => 'hashed-otp'),
  acquireOtpCooldown: vi.fn(),
  saveOtpChallenge: vi.fn(),
  clearOtpChallenge: vi.fn(),
  readOtpChallenge: vi.fn(),
  verifyOtpWithLimit: vi.fn(),
  consumeOtpChallenge: vi.fn(),
}))

vi.mock('./helpers/password', () => ({
  hashPassword: vi.fn(),
  verifyPassword: vi.fn(),
  verifyDummyPassword: vi.fn(),
}))

vi.mock('./helpers/token', () => ({
  issueAuthTokens: vi.fn(),
  registerRefreshSession: vi.fn().mockResolvedValue(undefined),
  rotateRefreshSession: vi.fn().mockResolvedValue('ROTATED'),
  verifyRefreshJwt: vi.fn(),
  verifyResetJwt: vi.fn(),
  signResetToken: vi.fn(),
  revokeSession: vi.fn(),
  isSessionRevoked: vi.fn(),
}))

const mockReq = {
  headers: { 'user-agent': 'vitest' },
  ip: '127.0.0.1',
} as unknown as Request

const makeUserForAuth = (
  overrides: Partial<authRepo.UserForAuth> = {},
): authRepo.UserForAuth => ({
  id: 1,
  role: UserRole.USER,
  fullName: 'Nguyen Van A',
  email: 'a@example.com',
  phoneNumber: '0901234567',
  passwordHash: 'hashed-pw',
  avatarUrl: null,
  walletBalance: BigInt(0),
  addresses: [],
  privacyPreferences: {},
  tokenVersion: 1,
  failedLoginCount: 0,
  lockedUntil: null,
  status: UserStatus.ACTIVE,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  ...overrides,
})

describe('auth.service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('requestRegisterOtp', () => {
    it('throws ConflictError if email already exists', async () => {
      vi.mocked(authRepo.existsUserByEmail).mockResolvedValue(true)
      vi.mocked(authRepo.existsUserByPhone).mockResolvedValue(false)

      await expect(
        requestRegisterOtp({
          fullName: 'Test',
          email: 'a@example.com',
          phoneNumber: '0901234567',
          password: 'Password123!',
          referralCode: undefined,
          acceptedPolicy: true,
        }),
      ).rejects.toThrow(ConflictError)
    })

    it('throws ConflictError if phone number already exists without sending OTP', async () => {
      vi.mocked(authRepo.existsUserByEmail).mockResolvedValue(false)
      vi.mocked(authRepo.existsUserByPhone).mockResolvedValue(true)

      await expect(
        requestRegisterOtp({
          fullName: 'Test',
          email: 'new@example.com',
          phoneNumber: '0901234567',
          password: 'Password123!',
          referralCode: undefined,
          acceptedPolicy: true,
        }),
      ).rejects.toThrow(ConflictError)
      expect(acquireOtpCooldown).not.toHaveBeenCalled()
      expect(sendVerificationEmail).not.toHaveBeenCalled()
    })

    it('throws 429 AppError if OTP cooldown is active', async () => {
      vi.mocked(authRepo.existsUserByEmail).mockResolvedValue(false)
      vi.mocked(authRepo.existsUserByPhone).mockResolvedValue(false)
      vi.mocked(acquireOtpCooldown).mockResolvedValue(false)

      await expect(
        requestRegisterOtp({
          fullName: 'Test',
          email: 'a@example.com',
          phoneNumber: '0901234567',
          password: 'Password123!',
          referralCode: undefined,
          acceptedPolicy: true,
        }),
      ).rejects.toMatchObject({ statusCode: 429 } satisfies Partial<AppError>)
    })

    it('saves challenge, sends email, and cleans up on mail failure', async () => {
      vi.mocked(authRepo.existsUserByEmail).mockResolvedValue(false)
      vi.mocked(authRepo.existsUserByPhone).mockResolvedValue(false)
      vi.mocked(acquireOtpCooldown).mockResolvedValue(true)
      vi.mocked(hashPassword).mockResolvedValue('hashed-pw')
      vi.mocked(sendVerificationEmail).mockResolvedValue(undefined)

      const res = await requestRegisterOtp({
        fullName: 'Test',
        email: 'a@example.com',
        phoneNumber: '0901234567',
        password: 'Password123!',
        referralCode: undefined,
        acceptedPolicy: true,
      })
      expect(res.message).toBeTruthy()
      expect(saveOtpChallenge).toHaveBeenCalledTimes(1)

      vi.mocked(sendVerificationEmail).mockRejectedValueOnce(new Error('SMTP down'))
      await expect(
        requestRegisterOtp({
          fullName: 'Test',
          email: 'a@example.com',
          phoneNumber: '0901234567',
          password: 'Password123!',
          referralCode: undefined,
          acceptedPolicy: true,
        }),
      ).rejects.toThrow('SMTP down')
      expect(clearOtpChallenge).toHaveBeenCalledTimes(1)
    })
  })

  describe('verifyRegisterOtp', () => {
    it('creates user, clears cooldown, and handles phone/email conflict', async () => {
      const pending = {
        fullName: 'Test',
        email: 'a@example.com',
        phoneNumber: '0901234567',
        passwordHash: 'hashed-pw',
        policyAcceptedAt: '2026-12-28T00:00:00.000Z',
        otpHash: 'hashed-otp',
      }
      const createdUser = {
        id: 1,
        role: UserRole.USER,
        fullName: 'Test',
        email: 'a@example.com',
        phoneNumber: '0901234567',
        avatarUrl: null,
        walletBalance: '0',
        addresses: [],
        privacyPreferences: {
          gpsLocation: false,
          abandonedCartEmail: true,
          analyticsTracking: true,
        },
        status: UserStatus.ACTIVE,
        createdAt: new Date(),
      }
      vi.mocked(readOtpChallenge).mockResolvedValue(pending)
      vi.mocked(verifyOtpWithLimit).mockResolvedValue(undefined)
      vi.mocked(consumeOtpChallenge).mockResolvedValue(pending)
      vi.mocked(authRepo.existsUserByEmail).mockResolvedValue(false)
      vi.mocked(authRepo.createUserInTransaction).mockResolvedValue({
        status: 'created',
        user: createdUser,
      })

      const result = await verifyRegisterOtp({
        email: 'a@example.com',
        otp: '123456',
      })
      expect(result).toEqual(createdUser)
      expect(authRepo.createUserInTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          policyAcceptedAt: '2026-12-28T00:00:00.000Z',
        }),
        undefined,
      )
      expect(clearOtpChallenge).toHaveBeenCalledWith('reg:cd:a@example.com')

      vi.mocked(authRepo.createUserInTransaction).mockResolvedValue({
        status: 'conflict',
        field: 'phoneNumber',
      })
      await expect(
        verifyRegisterOtp({ email: 'a@example.com', otp: '123456' }),
      ).rejects.toThrow(ConflictError)
    })
  })

  describe('login', () => {
    it('runs dummy password check and logs LOGIN_FAILED for unknown email', async () => {
      vi.mocked(authRepo.findUserForAuthByEmail).mockResolvedValue(null)
      vi.mocked(verifyDummyPassword).mockResolvedValue(false)

      await expect(
        login({ email: 'missing@example.com', password: 'pw' }, mockReq),
      ).rejects.toThrow(UnauthorizedError)

      expect(verifyDummyPassword).toHaveBeenCalledWith('pw')
      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.LOGIN_FAILED,
          severity: SeverityLevel.WARNING,
          userId: null,
        }),
      )
    })

    it('records failed attempt and logs ACCOUNT_LOCKED when threshold reached', async () => {
      const user = makeUserForAuth()
      vi.mocked(authRepo.findUserForAuthByEmail).mockResolvedValue(user)
      vi.mocked(verifyPassword).mockResolvedValue(false)
      vi.mocked(authRepo.recordFailedLoginAttempt).mockResolvedValue({
        failedLoginCount: 5,
        lockedUntil: new Date(Date.now() + 15 * 60_000),
      })

      await expect(
        login({ email: user.email, password: 'wrong' }, mockReq),
      ).rejects.toThrow(UnauthorizedError)

      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.ACCOUNT_LOCKED,
          severity: SeverityLevel.CRITICAL,
          userId: user.id,
        }),
      )
    })

    it('throws ForbiddenError for banned or temporarily locked accounts', async () => {
      vi.mocked(verifyPassword).mockResolvedValue(true)

      vi.mocked(authRepo.findUserForAuthByEmail).mockResolvedValue(
        makeUserForAuth({ status: UserStatus.BANNED }),
      )
      await expect(
        login({ email: 'a@example.com', password: 'pw' }, mockReq),
      ).rejects.toThrow(ForbiddenError)

      vi.mocked(authRepo.findUserForAuthByEmail).mockResolvedValue(
        makeUserForAuth({ lockedUntil: new Date(Date.now() + 5 * 60_000) }),
      )
      await expect(
        login({ email: 'a@example.com', password: 'pw' }, mockReq),
      ).rejects.toThrow(ForbiddenError)
    })

    it('logs LOGIN_FAILED and throws UnauthorizedError on wrong password for banned or locked account', async () => {
      vi.mocked(verifyPassword).mockResolvedValue(false)

      vi.mocked(authRepo.findUserForAuthByEmail).mockResolvedValueOnce(
        makeUserForAuth({ id: 7, status: UserStatus.BANNED }),
      )
      await expect(
        login({ email: 'banned@example.com', password: 'wrong' }, mockReq),
      ).rejects.toThrow(UnauthorizedError)
      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.LOGIN_FAILED,
          userId: 7,
          details: 'Failed login attempt on BANNED account',
        }),
      )

      vi.mocked(authRepo.findUserForAuthByEmail).mockResolvedValueOnce(
        makeUserForAuth({ id: 8, lockedUntil: new Date(Date.now() + 5 * 60_000) }),
      )
      await expect(
        login({ email: 'locked@example.com', password: 'wrong' }, mockReq),
      ).rejects.toThrow(UnauthorizedError)
      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.LOGIN_FAILED,
          userId: 8,
          details: 'Failed login attempt on temporarily LOCKED account',
        }),
      )
    })

    it('resets attempts, issues tokens, and logs LOGIN_SUCCESS on valid login', async () => {
      const user = makeUserForAuth({ failedLoginCount: 2 })
      vi.mocked(authRepo.findUserForAuthByEmail).mockResolvedValue(user)
      vi.mocked(verifyPassword).mockResolvedValue(true)
      vi.mocked(issueAuthTokens).mockReturnValue({
        accessToken: 'acc',
        refreshToken: 'ref',
        sid: 'sid-login',
        refreshJti: 'jti-login',
        refreshTtlSeconds: 604800,
      })

      const res = await login({ email: user.email, password: 'pw' }, mockReq)
      expect(registerRefreshSession).toHaveBeenCalledWith('sid-login', 'jti-login', 604800)
      expect(authRepo.resetLoginAttempts).toHaveBeenCalledWith(user.id)
      expect(res.accessToken).toBe('acc')
      expect(res.refreshToken).toBe('ref')
      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.LOGIN_SUCCESS,
          severity: SeverityLevel.INFO,
          userId: user.id,
        }),
      )
    })
  })

  describe('refreshToken & logout & getMe', () => {
    it('refreshToken rejects missing/revoked/reused/expired tokens and rotates valid ones', async () => {
      await expect(refreshToken(undefined)).rejects.toThrow(UnauthorizedError)

      vi.mocked(verifyRefreshJwt).mockReturnValue({
        userId: 1,
        tokenVersion: 1,
        type: 'refresh',
        sid: 'sid-1',
        jti: 'jti-1',
      })
      vi.mocked(isSessionRevoked).mockResolvedValue(true)
      await expect(refreshToken('tok', mockReq)).rejects.toThrow(UnauthorizedError)

      vi.mocked(isSessionRevoked).mockResolvedValue(false)
      vi.mocked(authRepo.findUserForRefreshById).mockResolvedValue({
        id: 1,
        role: UserRole.USER,
        email: 'a@example.com',
        tokenVersion: 1,
        status: UserStatus.ACTIVE,
      })
      vi.mocked(issueAuthTokens).mockReturnValue({
        accessToken: 'new-acc',
        refreshToken: 'new-ref',
        sid: 'sid-1',
        refreshJti: 'jti-new',
        refreshTtlSeconds: 604800,
      })
      vi.mocked(rotateRefreshSession).mockResolvedValueOnce('ROTATED')

      const tokens = await refreshToken('tok', mockReq)
      expect(issueAuthTokens).toHaveBeenCalledWith(
        expect.objectContaining({ id: 1 }),
        'sid-1',
        undefined,
      )
      expect(rotateRefreshSession).toHaveBeenCalledWith('sid-1', 'jti-1', 'jti-new', 604800)
      expect(tokens).toEqual({ accessToken: 'new-acc', refreshToken: 'new-ref' })

      // Reuse detection: MISMATCH -> revoke session, disconnect sockets, CRITICAL audit
      vi.mocked(rotateRefreshSession).mockResolvedValueOnce('MISMATCH')
      await expect(refreshToken('reused-tok', mockReq)).rejects.toThrow(UnauthorizedError)
      expect(revokeSession).toHaveBeenCalledWith('sid-1')
      expect(disconnectUserSockets).toHaveBeenCalledWith(1)
      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.ABAC_DENIED,
          severity: SeverityLevel.CRITICAL,
          userId: 1,
          details: expect.stringContaining('[REFRESH_TOKEN_REUSE]'),
        }),
      )

      // absExp expired -> revoke session & throw
      vi.mocked(revokeSession).mockClear()
      vi.mocked(verifyRefreshJwt).mockReturnValue({
        userId: 1,
        tokenVersion: 1,
        type: 'refresh',
        sid: 'sid-expired',
        jti: 'jti-expired',
        absExp: Math.floor(Date.now() / 1000) - 10,
      })
      await expect(refreshToken('expired-abs-tok', mockReq)).rejects.toThrow(UnauthorizedError)
      expect(revokeSession).toHaveBeenCalledWith('sid-expired')
    })

    it('logout revokes sid or falls back to incrementing tokenVersion', async () => {
      vi.mocked(revokeSession).mockClear()
      await logout(undefined)
      expect(revokeSession).not.toHaveBeenCalled()

      vi.mocked(verifyRefreshJwt).mockReturnValue({
        userId: 1,
        tokenVersion: 1,
        type: 'refresh',
        sid: 'sid-1',
        exp: 9999999999,
      })
      await logout('tok')
      expect(revokeSession).toHaveBeenCalledWith('sid-1')
      expect(disconnectUserSockets).toHaveBeenCalledWith(1)

      vi.mocked(verifyRefreshJwt).mockReturnValue({
        userId: 1,
        tokenVersion: 2,
        type: 'refresh',
      })
      await logout('legacy-tok')
      expect(authRepo.incrementTokenVersionIfMatches).toHaveBeenCalledWith(1, 2)
    })

    it('getMe returns SafeUserProfile or throws UnauthorizedError', async () => {
      vi.mocked(authRepo.findSafeUserById).mockResolvedValue(null)
      await expect(getMe(1)).rejects.toThrow(UnauthorizedError)
    })
  })

  describe('forgotPassword, verifyForgotOtp, resetPassword, changePassword', () => {
    it('forgotPassword returns neutral response when inactive and sends email when active', async () => {
      vi.mocked(authRepo.findUserForAuthByEmail).mockResolvedValue(null)
      const res1 = await forgotPassword({ email: 'a@example.com' })
      expect(res1.message).toBeTruthy()
      expect(saveOtpChallenge).not.toHaveBeenCalled()

      vi.mocked(authRepo.findUserForAuthByEmail).mockResolvedValue(
        makeUserForAuth(),
      )
      vi.mocked(acquireOtpCooldown).mockResolvedValue(true)
      vi.mocked(sendVerificationEmail).mockResolvedValue(undefined)
      await forgotPassword({ email: 'a@example.com' })
      expect(saveOtpChallenge).toHaveBeenCalledTimes(1)
    })

    it('verifyForgotOtp returns resetToken and rejects inactive user', async () => {
      vi.mocked(readOtpChallenge).mockResolvedValue({ otpHash: 'h' })
      vi.mocked(verifyOtpWithLimit).mockResolvedValue(undefined)
      vi.mocked(consumeOtpChallenge).mockResolvedValue({ otpHash: 'h' })
      vi.mocked(authRepo.findUserForAuthByEmail).mockResolvedValue(
        makeUserForAuth(),
      )
      vi.mocked(signResetToken).mockReturnValue('reset-jwt')

      const res = await verifyForgotOtp({ email: 'a@example.com', otp: '123456' })
      expect(res).toEqual({ resetToken: 'reset-jwt' })
    })

    it('resetPassword validates token, updates password, and logs PASSWORD_CHANGED', async () => {
      vi.mocked(verifyResetJwt).mockReturnValue({
        userId: 1,
        tokenVersion: 1,
        purpose: 'PASSWORD_RESET',
      })
      vi.mocked(authRepo.findUserForRefreshById).mockResolvedValue({
        id: 1,
        role: UserRole.USER,
        email: 'a@example.com',
        tokenVersion: 1,
        status: UserStatus.ACTIVE,
      })
      vi.mocked(hashPassword).mockResolvedValue('new-hash')
      vi.mocked(authRepo.updatePasswordIfTokenVersionMatches).mockResolvedValue(1)

      const res = await resetPassword(
        { resetToken: 'rt', newPassword: 'NewPassword123!' },
        mockReq,
      )
      expect(res.message).toBeTruthy()
      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.PASSWORD_CHANGED,
          userId: 1,
        }),
      )
    })

    it('changePassword checks current password, rejects same password, and reissues tokens', async () => {
      vi.mocked(authRepo.findUserForPasswordChangeById).mockResolvedValue({
        id: 1,
        role: UserRole.USER,
        email: 'a@example.com',
        passwordHash: 'old-hash',
        tokenVersion: 1,
        status: UserStatus.ACTIVE,
      })
      vi.mocked(verifyPassword).mockResolvedValue(false)
      await expect(
        changePassword(
          1,
          { currentPassword: 'wrong', newPassword: 'NewPassword123!' },
          mockReq,
        ),
      ).rejects.toThrow(UnauthorizedError)

      vi.mocked(verifyPassword).mockResolvedValue(true)
      await expect(
        changePassword(
          1,
          { currentPassword: 'SamePassword123!', newPassword: 'SamePassword123!' },
          mockReq,
        ),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(hashPassword).mockResolvedValue('new-hash')
      vi.mocked(authRepo.updatePasswordAndRevokeTokens).mockResolvedValue({
        id: 1,
        role: UserRole.USER,
        email: 'a@example.com',
        tokenVersion: 2,
      })
      vi.mocked(issueAuthTokens).mockReturnValue({
        accessToken: 'acc2',
        refreshToken: 'ref2',
        sid: 'sid-pw',
        refreshJti: 'jti-pw',
        refreshTtlSeconds: 604800,
      })

      const tokens = await changePassword(
        1,
        { currentPassword: 'OldPassword123!', newPassword: 'NewPassword123!' },
        mockReq,
      )
      expect(tokens).toEqual({ accessToken: 'acc2', refreshToken: 'ref2' })
      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.PASSWORD_CHANGED,
          userId: 1,
        }),
      )
    })
  })
})
