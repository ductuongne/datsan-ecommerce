'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { connectSocket, disconnectSocket } from '@/lib/socket'
import * as authService from '../services/auth.service'
import type {
  ChangePasswordRequest,
  ForgotPasswordRequest,
  LoginRequest,
  RegisterRequest,
  ResetPasswordRequest,
  VerifyOtpRequest,
  VerifyRegisterOtpRequest,
} from '@/types/auth'

export const AUTH_ME_QUERY_KEY = ['auth', 'me'] as const

export function useMe() {
  return useQuery({
    queryKey: AUTH_ME_QUERY_KEY,
    queryFn: authService.getMe,
    retry: false,
    staleTime: 60_000,
  })
}

export function useLogin() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (payload: LoginRequest) => {
      const user = await authService.login(payload)
      await authService.mergeGuestCartAfterAuth()
      return user
    },
    onSuccess: (user) => {
      queryClient.setQueryData(AUTH_ME_QUERY_KEY, user)
      void queryClient.invalidateQueries({ queryKey: ['cart'] })
      connectSocket()
    },
  })
}

export function useRegister() {
  return useMutation({
    mutationFn: (payload: RegisterRequest) => authService.register(payload),
  })
}

export function useVerifyRegisterOtp() {
  return useMutation({
    mutationFn: (payload: VerifyRegisterOtpRequest) => authService.verifyRegisterOtp(payload),
  })
}

export function useLogout() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => authService.logout(),
    onSuccess: () => {
      disconnectSocket()
      queryClient.setQueryData(AUTH_ME_QUERY_KEY, null)
      void queryClient.invalidateQueries({ queryKey: ['cart'] })
      void queryClient.removeQueries({ queryKey: ['identity'] })
      void queryClient.removeQueries({ queryKey: ['wallet'] })
    },
  })
}

export function useForgotPassword() {
  return useMutation({
    mutationFn: (payload: ForgotPasswordRequest) => authService.forgotPassword(payload),
  })
}

export function useVerifyForgotOtp() {
  return useMutation({
    mutationFn: (payload: VerifyOtpRequest) => authService.verifyForgotOtp(payload),
  })
}

export function useResetPassword() {
  return useMutation({
    mutationFn: (payload: ResetPasswordRequest) => authService.resetPassword(payload),
  })
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (payload: ChangePasswordRequest) => authService.changePassword(payload),
  })
}
