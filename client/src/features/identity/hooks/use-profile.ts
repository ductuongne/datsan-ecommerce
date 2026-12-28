'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { setAnalyticsTrackingEnabled } from '@/lib/tracking'
import * as userService from '../services/user.service'
import { AUTH_ME_QUERY_KEY } from './use-auth'
import type {
  CreateAddressRequest,
  UpdateAddressRequest,
  UpdatePrivacyPreferencesRequest,
  UpdateProfileRequest,
} from '@/types/auth'

export const MY_PROFILE_QUERY_KEY = ['identity', 'profile'] as const
export const MY_ADDRESSES_QUERY_KEY = ['identity', 'addresses'] as const

export function useMyProfile() {
  return useQuery({
    queryKey: MY_PROFILE_QUERY_KEY,
    queryFn: userService.getMyProfile,
  })
}

export function useUpdateProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: UpdateProfileRequest) => userService.updateMyProfile(payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(MY_PROFILE_QUERY_KEY, updated)
      queryClient.setQueryData(AUTH_ME_QUERY_KEY, updated)
    },
  })
}

export function useMyAddresses() {
  return useQuery({
    queryKey: MY_ADDRESSES_QUERY_KEY,
    queryFn: userService.getMyAddresses,
  })
}

export function useAddAddress() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateAddressRequest) => userService.addAddress(payload),
    onSuccess: (addresses) => {
      queryClient.setQueryData(MY_ADDRESSES_QUERY_KEY, addresses)
      void queryClient.invalidateQueries({ queryKey: MY_PROFILE_QUERY_KEY })
      void queryClient.invalidateQueries({ queryKey: AUTH_ME_QUERY_KEY })
    },
  })
}

export function useUpdateAddress() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ addressId, payload }: { addressId: string; payload: UpdateAddressRequest }) =>
      userService.updateAddress(addressId, payload),
    onSuccess: (addresses) => {
      queryClient.setQueryData(MY_ADDRESSES_QUERY_KEY, addresses)
      void queryClient.invalidateQueries({ queryKey: MY_PROFILE_QUERY_KEY })
      void queryClient.invalidateQueries({ queryKey: AUTH_ME_QUERY_KEY })
    },
  })
}

export function useSetDefaultAddress() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (addressId: string) => userService.setDefaultAddress(addressId),
    onSuccess: (addresses) => {
      queryClient.setQueryData(MY_ADDRESSES_QUERY_KEY, addresses)
      void queryClient.invalidateQueries({ queryKey: MY_PROFILE_QUERY_KEY })
      void queryClient.invalidateQueries({ queryKey: AUTH_ME_QUERY_KEY })
    },
  })
}

export function useDeleteAddress() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (addressId: string) => userService.deleteAddress(addressId),
    onSuccess: (addresses) => {
      queryClient.setQueryData(MY_ADDRESSES_QUERY_KEY, addresses)
      void queryClient.invalidateQueries({ queryKey: MY_PROFILE_QUERY_KEY })
      void queryClient.invalidateQueries({ queryKey: AUTH_ME_QUERY_KEY })
    },
  })
}

export function useUpdatePrivacyPreferences() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: UpdatePrivacyPreferencesRequest) =>
      userService.updateMyPrivacyPreferences(payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(MY_PROFILE_QUERY_KEY, updated)
      queryClient.setQueryData(AUTH_ME_QUERY_KEY, updated)
      if (updated.privacyPreferences) {
        setAnalyticsTrackingEnabled(updated.privacyPreferences.analyticsTracking)
      }
    },
  })
}
