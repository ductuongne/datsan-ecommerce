import { Router } from 'express'
import { requireAuth } from '@/middlewares/guards/auth.guard'
import { issueCsrfToken } from '@/middlewares/guards/csrf.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import {
  otpLimiter,
  refreshLimiter,
  strictAuthLimiter,
} from '@/middlewares/rate-limit.middleware'
import * as authController from './auth.controller'
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyOtpSchema,
  verifyRegisterOtpSchema,
} from './auth.schema'

export const authRouter = Router()

authRouter.get('/csrf-token', issueCsrfToken)

authRouter.post(
  '/register',
  otpLimiter,
  validateRequest({ body: registerSchema }),
  authController.register,
)

authRouter.post(
  '/register/verify',
  strictAuthLimiter,
  validateRequest({ body: verifyRegisterOtpSchema }),
  authController.verifyRegister,
)

authRouter.post(
  '/login',
  strictAuthLimiter,
  validateRequest({ body: loginSchema }),
  authController.login,
)

authRouter.post('/refresh', refreshLimiter, authController.refresh)

authRouter.post('/logout', authController.logout)

authRouter.get('/me', requireAuth, authController.me)

authRouter.post(
  '/forgot-password',
  otpLimiter,
  validateRequest({ body: forgotPasswordSchema }),
  authController.forgotPassword,
)

authRouter.post(
  '/verify-otp',
  strictAuthLimiter,
  validateRequest({ body: verifyOtpSchema }),
  authController.verifyOtp,
)

authRouter.post(
  '/reset-password',
  strictAuthLimiter,
  validateRequest({ body: resetPasswordSchema }),
  authController.resetPassword,
)

authRouter.post(
  '/change-password',
  requireAuth,
  strictAuthLimiter,
  validateRequest({ body: changePasswordSchema }),
  authController.changePassword,
)
