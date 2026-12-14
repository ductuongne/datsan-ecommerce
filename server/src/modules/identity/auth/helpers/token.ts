import jwt from 'jsonwebtoken'
import { envConfig } from '@/config/env.config'
import type { AccessTokenPayload } from '@/types/express'

export interface RefreshTokenPayload {
  userId: number
  tokenVersion: number
  type: 'refresh'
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

export function verifyAccessJwt(token: string): AccessTokenPayload {
  return jwt.verify(token, envConfig.ACCESS_TOKEN_SECRET, {
    algorithms: ['HS256'],
  }) as AccessTokenPayload
}

export function issueAuthTokens(user: {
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
