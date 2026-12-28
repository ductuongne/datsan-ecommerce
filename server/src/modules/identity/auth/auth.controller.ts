import { Request, Response } from 'express'
import { ForbiddenError, UnauthorizedError } from '@/common/errors'
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from '@/middlewares/guards/auth.guard'
import { sendSuccess } from '@/middlewares/interceptors/transform.interceptor'
import {
  getAccessCookieOptions,
  getClearCookieOptions,
  getClearSessionHintCookieOptions,
  getRefreshCookieOptions,
  getSessionHintCookieOptions,
  SESSION_HINT_COOKIE,
} from './helpers/cookie'
import * as authService from './auth.service'
import type {
  ChangePasswordInput,
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  VerifyOtpInput,
  VerifyRegisterOtpInput,
} from './auth.schema'

export async function register(req: Request, res: Response) {
  const result = await authService.requestRegisterOtp(req.body as RegisterInput)
  return sendSuccess(res, result)
}

export async function verifyRegister(req: Request, res: Response) {
  const user = await authService.verifyRegisterOtp(req.body as VerifyRegisterOtpInput)
  return sendSuccess(res, user, 201)
}

export async function login(req: Request, res: Response) {
  const result = await authService.login(req.body as LoginInput, req)
  res.cookie(ACCESS_TOKEN_COOKIE, result.accessToken, getAccessCookieOptions())
  res.cookie(REFRESH_TOKEN_COOKIE, result.refreshToken, getRefreshCookieOptions())
  res.cookie(SESSION_HINT_COOKIE, '1', getSessionHintCookieOptions())
  return sendSuccess(res, result.user)
}

export async function refresh(req: Request, res: Response) {
  const cookies = req.cookies as Record<string, unknown> | undefined
  const token =
    typeof cookies?.[REFRESH_TOKEN_COOKIE] === 'string'
      ? cookies[REFRESH_TOKEN_COOKIE]
      : undefined

  try {
    const tokens = await authService.refreshToken(token, req)
    res.cookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, getAccessCookieOptions())
    res.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, getRefreshCookieOptions())
    res.cookie(SESSION_HINT_COOKIE, '1', getSessionHintCookieOptions())
    return sendSuccess(res, { refreshed: true })
  } catch (error) {
    if (
      error instanceof UnauthorizedError ||
      error instanceof ForbiddenError
    ) {
      res.clearCookie(ACCESS_TOKEN_COOKIE, getClearCookieOptions())
      res.clearCookie(REFRESH_TOKEN_COOKIE, getClearCookieOptions())
      res.clearCookie(SESSION_HINT_COOKIE, getClearSessionHintCookieOptions())
    }
    throw error
  }
}

export async function logout(req: Request, res: Response) {
  const cookies = req.cookies as Record<string, unknown> | undefined
  const refreshToken =
    typeof cookies?.[REFRESH_TOKEN_COOKIE] === 'string'
      ? cookies[REFRESH_TOKEN_COOKIE]
      : undefined
  const authHeader = req.headers.authorization
  const accessToken =
    typeof cookies?.[ACCESS_TOKEN_COOKIE] === 'string'
      ? cookies[ACCESS_TOKEN_COOKIE]
      : authHeader?.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : undefined
  await authService.logout(refreshToken, accessToken)
  res.clearCookie(ACCESS_TOKEN_COOKIE, getClearCookieOptions())
  res.clearCookie(REFRESH_TOKEN_COOKIE, getClearCookieOptions())
  res.clearCookie(SESSION_HINT_COOKIE, getClearSessionHintCookieOptions())
  return sendSuccess(res, { message: 'Đăng xuất thành công' })
}

export async function me(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const cookies = req.cookies as Record<string, unknown> | undefined
  if (cookies?.[SESSION_HINT_COOKIE] !== '1') {
    res.cookie(SESSION_HINT_COOKIE, '1', getSessionHintCookieOptions())
  }
  const user = await authService.getMe(req.user.userId)
  return sendSuccess(res, user)
}

export async function forgotPassword(req: Request, res: Response) {
  const result = await authService.forgotPassword(req.body as ForgotPasswordInput)
  return sendSuccess(res, result)
}

export async function verifyOtp(req: Request, res: Response) {
  const result = await authService.verifyForgotOtp(req.body as VerifyOtpInput)
  return sendSuccess(res, result)
}

export async function resetPassword(req: Request, res: Response) {
  const result = await authService.resetPassword(req.body as ResetPasswordInput, req)
  res.clearCookie(ACCESS_TOKEN_COOKIE, getClearCookieOptions())
  res.clearCookie(REFRESH_TOKEN_COOKIE, getClearCookieOptions())
  res.clearCookie(SESSION_HINT_COOKIE, getClearSessionHintCookieOptions())
  return sendSuccess(res, result)
}

export async function changePassword(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const tokens = await authService.changePassword(
    req.user.userId,
    req.body as ChangePasswordInput,
    req,
  )
  res.cookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, getAccessCookieOptions())
  res.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, getRefreshCookieOptions())
  res.cookie(SESSION_HINT_COOKIE, '1', getSessionHintCookieOptions())
  return sendSuccess(res, { message: 'Đổi mật khẩu thành công' })
}
