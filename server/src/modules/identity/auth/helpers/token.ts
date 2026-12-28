import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import { envConfig } from '@/config/env.config'
import {
  deleteKeys,
  existsKey,
  rotateKeyValueWithTtl,
  setWithTtl,
  type RotateKeyResult,
} from '@/database/redis'
import { parseDurationToMs } from '@/common/helpers/duration.helper'
import type { AccessTokenPayload } from '@/types/express'

const REFRESH_TOKEN_MAX_AGE_SECONDS = Math.ceil(
  parseDurationToMs(envConfig.REFRESH_TOKEN_EXPIRES_IN, 'REFRESH_TOKEN_EXPIRES_IN') / 1000,
)
const MAX_SESSION_LIFETIME_SECONDS = Math.max(
  REFRESH_TOKEN_MAX_AGE_SECONDS * 4,
  30 * 24 * 60 * 60,
)

const revokedSessionKey = (sid: string) => `auth:revoked:session:${sid}`
const activeRefreshJtiKey = (sid: string) => `auth:session:rt:${sid}`

export interface RefreshTokenPayload {
  userId: number
  tokenVersion: number
  type: 'refresh'
  sid?: string
  jti?: string
  absExp?: number
  exp?: number
}

export interface ResetTokenPayload {
  userId: number
  tokenVersion: number
  purpose: 'PASSWORD_RESET'
}

export interface AuthTokens {
  accessToken: string
  refreshToken: string
}

export interface IssuedAuthTokens extends AuthTokens {
  sid: string
  refreshJti: string
  refreshTtlSeconds: number
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, envConfig.ACCESS_TOKEN_SECRET, {
    algorithm: 'HS256',
    expiresIn: envConfig.ACCESS_TOKEN_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  })
}

export function signRefreshToken(payload: RefreshTokenPayload): string {
  return jwt.sign(payload, envConfig.REFRESH_TOKEN_SECRET, {
    algorithm: 'HS256',
    expiresIn: envConfig.REFRESH_TOKEN_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  })
}

export function signResetToken(payload: ResetTokenPayload): string {
  return jwt.sign(payload, envConfig.RESET_TOKEN_SECRET, {
    algorithm: 'HS256',
    expiresIn: '10m',
  })
}

export function verifyAccessJwt(token: string): AccessTokenPayload {
  return jwt.verify(token, envConfig.ACCESS_TOKEN_SECRET, {
    algorithms: ['HS256'],
  }) as AccessTokenPayload
}

export function verifyRefreshJwt(token: string): RefreshTokenPayload {
  return jwt.verify(token, envConfig.REFRESH_TOKEN_SECRET, {
    algorithms: ['HS256'],
  }) as RefreshTokenPayload
}

export function verifyResetJwt(token: string): ResetTokenPayload {
  return jwt.verify(token, envConfig.RESET_TOKEN_SECRET, {
    algorithms: ['HS256'],
  }) as ResetTokenPayload
}

export function issueAuthTokens(
  user: {
    id: number
    role: AccessTokenPayload['role']
    tokenVersion: number
    email: string
  },
  sessionId: string = crypto.randomUUID(),
  absExp?: number,
): IssuedAuthTokens {
  const nowSec = Math.floor(Date.now() / 1000)
  const resolvedAbsExp = absExp ?? nowSec + MAX_SESSION_LIFETIME_SECONDS
  const remainingSessionSec = Math.max(1, resolvedAbsExp - nowSec)
  const refreshTtlSeconds = Math.min(
    REFRESH_TOKEN_MAX_AGE_SECONDS,
    remainingSessionSec,
  )
  const refreshJti = crypto.randomUUID()

  const accessToken = signAccessToken({
    userId: user.id,
    role: user.role,
    tokenVersion: user.tokenVersion,
    email: user.email,
    sid: sessionId,
  })
  const refreshToken = jwt.sign(
    {
      userId: user.id,
      tokenVersion: user.tokenVersion,
      type: 'refresh',
      sid: sessionId,
      jti: refreshJti,
      absExp: resolvedAbsExp,
    } satisfies RefreshTokenPayload,
    envConfig.REFRESH_TOKEN_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: refreshTtlSeconds,
    },
  )

  return {
    accessToken,
    refreshToken,
    sid: sessionId,
    refreshJti,
    refreshTtlSeconds,
  }
}

export async function registerRefreshSession(
  sid: string,
  jti: string,
  ttlSeconds: number = REFRESH_TOKEN_MAX_AGE_SECONDS,
): Promise<void> {
  await setWithTtl(activeRefreshJtiKey(sid), jti, Math.max(1, ttlSeconds))
}

export function rotateRefreshSession(
  sid: string,
  expectedJti: string,
  nextJti: string,
  ttlSeconds: number = REFRESH_TOKEN_MAX_AGE_SECONDS,
): Promise<RotateKeyResult> {
  return rotateKeyValueWithTtl(
    activeRefreshJtiKey(sid),
    expectedJti,
    nextJti,
    Math.max(1, ttlSeconds),
  )
}

export async function revokeSession(sid: string, exp?: number): Promise<void> {
  const remainingFromExp = exp ? exp - Math.floor(Date.now() / 1000) : 0
  const ttlSeconds = Math.max(REFRESH_TOKEN_MAX_AGE_SECONDS, remainingFromExp)
  await Promise.all([
    setWithTtl(revokedSessionKey(sid), '1', ttlSeconds),
    deleteKeys(activeRefreshJtiKey(sid)),
  ])
}

export function isSessionRevoked(sid: string): Promise<boolean> {
  return existsKey(revokedSessionKey(sid))
}
