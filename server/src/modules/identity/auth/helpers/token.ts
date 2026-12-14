import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import { envConfig } from '@/config/env.config'
import { existsKey, setWithTtl } from '@/database/redis'
import { parseDurationToMs } from '@/common/helpers/duration.helper'
import type { AccessTokenPayload } from '@/types/express'

const REFRESH_TOKEN_MAX_AGE_SECONDS = Math.ceil(
  parseDurationToMs(envConfig.REFRESH_TOKEN_EXPIRES_IN, 'REFRESH_TOKEN_EXPIRES_IN') / 1000,
)

const revokedSessionKey = (sid: string) => `auth:revoked:session:${sid}`

export interface RefreshTokenPayload {
  userId: number
  tokenVersion: number
  type: 'refresh'
  sid?: string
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
): AuthTokens {
  const accessToken = signAccessToken({
    userId: user.id,
    role: user.role,
    tokenVersion: user.tokenVersion,
    email: user.email,
    sid: sessionId,
  })
  const refreshToken = signRefreshToken({
    userId: user.id,
    tokenVersion: user.tokenVersion,
    type: 'refresh',
    sid: sessionId,
  })
  return { accessToken, refreshToken }
}

export async function revokeSession(sid: string, exp?: number): Promise<void> {
  const ttlSeconds = exp
    ? Math.max(1, exp - Math.floor(Date.now() / 1000))
    : REFRESH_TOKEN_MAX_AGE_SECONDS
  await setWithTtl(revokedSessionKey(sid), '1', ttlSeconds)
}

export function isSessionRevoked(sid: string): Promise<boolean> {
  return existsKey(revokedSessionKey(sid))
}
