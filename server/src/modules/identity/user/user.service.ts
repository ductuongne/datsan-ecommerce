import crypto from 'node:crypto'
import { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { BadRequestError, NotFoundError } from '@/common/errors'
import * as userRepo from './user.repo'
import type { SafeUserProfile, UpdateUserProfileRepoData } from './user.repo'
import type {
  CreateAddressInput,
  UpdateAddressInput,
  UpdateProfileInput,
  UserAddress,
} from './user.schema'

export const MAX_USER_ADDRESSES = 20

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

export function parseStoredAddresses(raw: Prisma.JsonValue): UserAddress[] {
  if (!Array.isArray(raw)) {
    return []
  }

  const parsed: UserAddress[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      continue
    }
    const item = entry as Record<string, unknown>
    if (
      !isNonEmptyString(item.id) ||
      !isNonEmptyString(item.recipientName) ||
      !isNonEmptyString(item.phoneNumber) ||
      !isNonEmptyString(item.street) ||
      !isNonEmptyString(item.ward) ||
      !isNonEmptyString(item.district) ||
      !isNonEmptyString(item.province)
    ) {
      continue
    }

    parsed.push({
      id: item.id,
      ...(isNonEmptyString(item.label) ? { label: item.label } : {}),
      recipientName: item.recipientName,
      phoneNumber: item.phoneNumber,
      street: item.street,
      ward: item.ward,
      district: item.district,
      province: item.province,
      isDefault: Boolean(item.isDefault),
    })
  }

  return parsed
}

export async function getMyProfile(userId: number): Promise<SafeUserProfile> {
  const user = await userRepo.findSafeUserById(userId)
  if (!user) {
    throw new NotFoundError('Không tìm thấy người dùng')
  }
  return user
}

export async function updateMyProfile(
  userId: number,
  input: UpdateProfileInput,
): Promise<SafeUserProfile> {
  const updateData: UpdateUserProfileRepoData = {}
  if (input.fullName !== undefined) {
    updateData.fullName = input.fullName
  }
  if (input.phoneNumber !== undefined) {
    updateData.phoneNumber = input.phoneNumber
  }
  if (input.avatarUrl !== undefined) {
    updateData.avatarUrl = input.avatarUrl
  }

  const updated = await userRepo.updateUserProfile(userId, updateData)
  if (!updated) {
    throw new NotFoundError('Không tìm thấy người dùng')
  }
  return updated
}

export async function getMyAddresses(userId: number): Promise<UserAddress[]> {
  const user = await userRepo.findUserAddressesById(userId)
  if (!user) {
    throw new NotFoundError('Không tìm thấy người dùng')
  }
  return parseStoredAddresses(user.addresses)
}

export async function addAddress(
  userId: number,
  input: CreateAddressInput,
): Promise<UserAddress[]> {
  return prisma.$transaction(async (tx) => {
    const row = await userRepo.lockAndGetUserAddresses(tx, userId)
    if (!row) {
      throw new NotFoundError('Không tìm thấy người dùng')
    }

    const addresses = parseStoredAddresses(row.addresses)
    if (addresses.length >= MAX_USER_ADDRESSES) {
      throw new BadRequestError(
        `Sổ địa chỉ chỉ cho phép tối đa ${MAX_USER_ADDRESSES} địa chỉ`,
      )
    }

    const hasExistingDefault = addresses.some((item) => item.isDefault)
    const shouldBeDefault =
      addresses.length === 0 || input.isDefault === true || !hasExistingDefault

    const newAddress: UserAddress = {
      id: crypto.randomUUID(),
      ...(input.label !== undefined ? { label: input.label } : {}),
      recipientName: input.recipientName,
      phoneNumber: input.phoneNumber,
      street: input.street,
      ward: input.ward,
      district: input.district,
      province: input.province,
      isDefault: shouldBeDefault,
    }

    const baseAddresses = shouldBeDefault
      ? addresses.map((item) => ({ ...item, isDefault: false }))
      : addresses

    const nextAddresses = [...baseAddresses, newAddress]
    await userRepo.updateUserAddresses(tx, userId, nextAddresses)
    return nextAddresses
  })
}

export async function updateAddress(
  userId: number,
  addressId: string,
  input: UpdateAddressInput,
): Promise<UserAddress[]> {
  return prisma.$transaction(async (tx) => {
    const row = await userRepo.lockAndGetUserAddresses(tx, userId)
    if (!row) {
      throw new NotFoundError('Không tìm thấy người dùng')
    }

    const addresses = parseStoredAddresses(row.addresses)
    const targetIndex = addresses.findIndex((item) => item.id === addressId)
    if (targetIndex === -1) {
      throw new NotFoundError('Không tìm thấy địa chỉ')
    }

    const target = addresses[targetIndex]
    if (target.isDefault && input.isDefault === false) {
      throw new BadRequestError(
        'Không thể bỏ mặc định trực tiếp; vui lòng đặt một địa chỉ khác làm mặc định',
      )
    }

    const updatedItem: UserAddress = {
      ...target,
      ...(input.label !== undefined ? { label: input.label } : {}),
      ...(input.recipientName !== undefined
        ? { recipientName: input.recipientName }
        : {}),
      ...(input.phoneNumber !== undefined ? { phoneNumber: input.phoneNumber } : {}),
      ...(input.street !== undefined ? { street: input.street } : {}),
      ...(input.ward !== undefined ? { ward: input.ward } : {}),
      ...(input.district !== undefined ? { district: input.district } : {}),
      ...(input.province !== undefined ? { province: input.province } : {}),
      isDefault: input.isDefault === true ? true : target.isDefault,
    }

    const nextAddresses = addresses.map((item, idx) => {
      if (idx === targetIndex) {
        return updatedItem
      }
      return input.isDefault === true ? { ...item, isDefault: false } : item
    })

    await userRepo.updateUserAddresses(tx, userId, nextAddresses)
    return nextAddresses
  })
}

export async function setDefaultAddress(
  userId: number,
  addressId: string,
): Promise<UserAddress[]> {
  return prisma.$transaction(async (tx) => {
    const row = await userRepo.lockAndGetUserAddresses(tx, userId)
    if (!row) {
      throw new NotFoundError('Không tìm thấy người dùng')
    }

    const addresses = parseStoredAddresses(row.addresses)
    if (!addresses.some((item) => item.id === addressId)) {
      throw new NotFoundError('Không tìm thấy địa chỉ')
    }

    const nextAddresses = addresses.map((item) => ({
      ...item,
      isDefault: item.id === addressId,
    }))

    await userRepo.updateUserAddresses(tx, userId, nextAddresses)
    return nextAddresses
  })
}

export async function deleteAddress(
  userId: number,
  addressId: string,
): Promise<UserAddress[]> {
  return prisma.$transaction(async (tx) => {
    const row = await userRepo.lockAndGetUserAddresses(tx, userId)
    if (!row) {
      throw new NotFoundError('Không tìm thấy người dùng')
    }

    const addresses = parseStoredAddresses(row.addresses)
    if (!addresses.some((item) => item.id === addressId)) {
      throw new NotFoundError('Không tìm thấy địa chỉ')
    }

    const remaining = addresses.filter((item) => item.id !== addressId)
    if (remaining.length > 0 && !remaining.some((item) => item.isDefault)) {
      remaining[0] = { ...remaining[0], isDefault: true }
    }

    await userRepo.updateUserAddresses(tx, userId, remaining)
    return remaining
  })
}
