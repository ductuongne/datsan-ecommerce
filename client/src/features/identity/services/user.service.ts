import { apiFetch } from '@/lib/api'
import type {
  CreateAddressRequest,
  UpdateAddressRequest,
  UpdatePrivacyPreferencesRequest,
  UpdateProfileRequest,
  UserAddress,
  UserProfile,
} from '@/types/auth'

export async function getMyProfile(): Promise<UserProfile> {
  const res = await apiFetch<UserProfile>('/identity/users/me')
  return res.data
}

export async function updateMyProfile(payload: UpdateProfileRequest): Promise<UserProfile> {
  const res = await apiFetch<UserProfile>('/identity/users/me', {
    method: 'PATCH',
    body: payload,
  })
  return res.data
}

export async function getMyAddresses(): Promise<UserAddress[]> {
  const res = await apiFetch<UserAddress[]>('/identity/users/me/addresses')
  return res.data
}

export async function addAddress(payload: CreateAddressRequest): Promise<UserAddress[]> {
  const res = await apiFetch<UserAddress[]>('/identity/users/me/addresses', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function updateAddress(
  addressId: string,
  payload: UpdateAddressRequest,
): Promise<UserAddress[]> {
  const res = await apiFetch<UserAddress[]>(
    `/identity/users/me/addresses/${encodeURIComponent(addressId)}`,
    {
      method: 'PATCH',
      body: payload,
    },
  )
  return res.data
}

export async function setDefaultAddress(addressId: string): Promise<UserAddress[]> {
  const res = await apiFetch<UserAddress[]>(
    `/identity/users/me/addresses/${encodeURIComponent(addressId)}/default`,
    {
      method: 'PATCH',
    },
  )
  return res.data
}

export async function deleteAddress(addressId: string): Promise<UserAddress[]> {
  const res = await apiFetch<UserAddress[]>(
    `/identity/users/me/addresses/${encodeURIComponent(addressId)}`,
    {
      method: 'DELETE',
    },
  )
  return res.data
}

export async function updateMyPrivacyPreferences(
  payload: UpdatePrivacyPreferencesRequest,
): Promise<UserProfile> {
  const res = await apiFetch<UserProfile>('/identity/users/me/privacy', {
    method: 'PATCH',
    body: payload,
  })
  return res.data
}
