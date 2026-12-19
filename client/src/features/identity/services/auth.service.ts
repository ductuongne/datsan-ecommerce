import { apiFetch, ApiClientError } from '@/lib/api'
import { getAnalyticsSessionId } from '@/lib/tracking'
import type {
  AuthMessageResponse,
  ChangePasswordRequest,
  ForgotPasswordRequest,
  LoginRequest,
  RegisterRequest,
  ResetPasswordRequest,
  UserProfile,
  VerifyOtpRequest,
  VerifyOtpResponse,
  VerifyRegisterOtpRequest,
} from '@/types/auth'

export async function getMe(): Promise<UserProfile | null> {
  try {
    const res = await apiFetch<UserProfile>('/identity/auth/me')
    return res.data
  } catch (err) {
    if (err instanceof ApiClientError && (err.statusCode === 401 || err.statusCode === 403)) {
      if (err.statusCode === 403) {
        await apiFetch('/identity/auth/logout', { method: 'POST', skipAuthRefresh: true }).catch(
          () => undefined,
        )
      }
      return null
    }
    throw err
  }
}

export async function login(payload: LoginRequest): Promise<UserProfile> {
  const res = await apiFetch<UserProfile>('/identity/auth/login', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function register(payload: RegisterRequest): Promise<AuthMessageResponse> {
  const res = await apiFetch<AuthMessageResponse>('/identity/auth/register', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function verifyRegisterOtp(payload: VerifyRegisterOtpRequest): Promise<UserProfile> {
  const res = await apiFetch<UserProfile>('/identity/auth/register/verify', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function logout(): Promise<AuthMessageResponse> {
  const res = await apiFetch<AuthMessageResponse>('/identity/auth/logout', {
    method: 'POST',
  })
  return res.data
}

export async function forgotPassword(payload: ForgotPasswordRequest): Promise<AuthMessageResponse> {
  const res = await apiFetch<AuthMessageResponse>('/identity/auth/forgot-password', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function verifyForgotOtp(payload: VerifyOtpRequest): Promise<VerifyOtpResponse> {
  const res = await apiFetch<VerifyOtpResponse>('/identity/auth/verify-otp', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function resetPassword(payload: ResetPasswordRequest): Promise<AuthMessageResponse> {
  const res = await apiFetch<AuthMessageResponse>('/identity/auth/reset-password', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function changePassword(payload: ChangePasswordRequest): Promise<AuthMessageResponse> {
  const res = await apiFetch<AuthMessageResponse>('/identity/auth/change-password', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function mergeGuestCartAfterAuth(): Promise<void> {
  try {
    await apiFetch('/marketplace/cart/merge', {
      method: 'POST',
      headers: {
        'x-session-id': getAnalyticsSessionId(),
      },
    })
  } catch {
    // Non-blocking merge if guest cart is empty
  }
}
