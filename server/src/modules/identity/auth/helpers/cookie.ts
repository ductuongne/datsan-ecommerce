import type { CookieOptions } from 'express'
import { envConfig } from '@/config/env.config'
import { parseDurationToMs } from '@/common/helpers/duration.helper'

const ACCESS_TOKEN_MAX_AGE_MS = parseDurationToMs(
  envConfig.ACCESS_TOKEN_EXPIRES_IN,
  'ACCESS_TOKEN_EXPIRES_IN',
)
const REFRESH_TOKEN_MAX_AGE_MS = parseDurationToMs(
  envConfig.REFRESH_TOKEN_EXPIRES_IN,
  'REFRESH_TOKEN_EXPIRES_IN',
)

const baseCookieOptions = (): CookieOptions => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: envConfig.NODE_ENV === 'production',
  path: '/',
})

export const getAccessCookieOptions = (): CookieOptions => ({
  ...baseCookieOptions(),
  maxAge: ACCESS_TOKEN_MAX_AGE_MS,
})

export const getRefreshCookieOptions = (): CookieOptions => ({
  ...baseCookieOptions(),
  maxAge: REFRESH_TOKEN_MAX_AGE_MS,
})

export const SESSION_HINT_COOKIE = 'has_session'

export const getClearCookieOptions = (): CookieOptions => baseCookieOptions()

export const getSessionHintCookieOptions = (): CookieOptions => ({
  httpOnly: false,
  sameSite: 'lax',
  secure: envConfig.NODE_ENV === 'production',
  path: '/',
  maxAge: REFRESH_TOKEN_MAX_AGE_MS,
})

export const getClearSessionHintCookieOptions = (): CookieOptions => ({
  httpOnly: false,
  sameSite: 'lax',
  secure: envConfig.NODE_ENV === 'production',
  path: '/',
})
