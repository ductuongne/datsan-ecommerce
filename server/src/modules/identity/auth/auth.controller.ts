import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from '@/middlewares/guards/auth.guard'
import { sendSuccess } from '@/middlewares/interceptors/transform.interceptor'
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
  res.cookie(
    ACCESS_TOKEN_COOKIE,
    result.accessToken,
    authService.getAccessCookieOptions(),
  )
  res.cookie(
    REFRESH_TOKEN_COOKIE,
    result.refreshToken,
    authService.getRefreshCookieOptions(),
  )
  return sendSuccess(res, result.user)
}

export async function refresh(req: Request, res: Response) {
  const cookies = req.cookies as Record<string, unknown> | undefined
  const token =
    typeof cookies?.[REFRESH_TOKEN_COOKIE] === 'string'
      ? cookies[REFRESH_TOKEN_COOKIE]
      : undefined

  try {
    const tokens = await authService.refreshToken(token)
    res.cookie(
      ACCESS_TOKEN_COOKIE,
      tokens.accessToken,
      authService.getAccessCookieOptions(),
    )
    res.cookie(
      REFRESH_TOKEN_COOKIE,
      tokens.refreshToken,
      authService.getRefreshCookieOptions(),
    )
    return sendSuccess(res, { refreshed: true })
  } catch (error) {
    res.clearCookie(ACCESS_TOKEN_COOKIE, authService.getClearCookieOptions())
    res.clearCookie(REFRESH_TOKEN_COOKIE, authService.getClearCookieOptions())
    throw error
  }
}

export async function logout(_req: Request, res: Response) {
  res.clearCookie(ACCESS_TOKEN_COOKIE, authService.getClearCookieOptions())
  res.clearCookie(REFRESH_TOKEN_COOKIE, authService.getClearCookieOptions())
  return sendSuccess(res, { message: 'Đăng xuất thành công' })
}

export async function me(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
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
  res.clearCookie(ACCESS_TOKEN_COOKIE, authService.getClearCookieOptions())
  res.clearCookie(REFRESH_TOKEN_COOKIE, authService.getClearCookieOptions())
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
  res.cookie(
    ACCESS_TOKEN_COOKIE,
    tokens.accessToken,
    authService.getAccessCookieOptions(),
  )
  res.cookie(
    REFRESH_TOKEN_COOKIE,
    tokens.refreshToken,
    authService.getRefreshCookieOptions(),
  )
  return sendSuccess(res, { message: 'Đổi mật khẩu thành công' })
}
