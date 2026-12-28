import crypto from 'node:crypto'
import type { Request } from 'express'
import {
  Prisma,
  SecurityActionType,
  SeverityLevel,
  UserStatus,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  isUniqueConstraintPrismaError,
} from '@/common/errors'
import { disconnectUserSockets } from '@/common/websocket'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import * as userRepo from './user.repo'
import type {
  AdminUserItem,
  SafeUserProfile,
  UpdateUserProfileRepoData,
} from './user.repo'
import {
  normalizePrivacyPreferences,
  type CreateAddressInput,
  type ListUsersQuery,
  type UpdateAddressInput,
  type UpdatePrivacyPreferencesInput,
  type UpdateProfileInput,
  type UpdateUserRoleInput,
  type UpdateUserStatusInput,
  type UserAddress,
  type UserPrivacyPreferences,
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

  try {
    const updated = await userRepo.updateUserProfile(userId, updateData)
    if (!updated) {
      throw new NotFoundError('Không tìm thấy người dùng')
    }
    return updated
  } catch (error) {
    if (isUniqueConstraintPrismaError(error)) {
      throw new ConflictError('Số điện thoại này đã được sử dụng')
    }
    throw error
  }
}

export async function updateMyPrivacyPreferences(
  userId: number,
  input: UpdatePrivacyPreferencesInput,
): Promise<SafeUserProfile> {
  return prisma.$transaction(async (tx) => {
    const row = await userRepo.lockAndGetUserPrivacyPreferences(tx, userId)
    if (!row) {
      throw new NotFoundError('Không tìm thấy người dùng')
    }
    const current = normalizePrivacyPreferences(row.privacyPreferences)
    const nextPrefs: UserPrivacyPreferences = {
      gpsLocation: input.gpsLocation ?? current.gpsLocation,
      abandonedCartEmail:
        input.abandonedCartEmail ?? current.abandonedCartEmail,
      analyticsTracking: input.analyticsTracking ?? current.analyticsTracking,
      ...(current.policyAcceptedAt
        ? { policyAcceptedAt: current.policyAcceptedAt }
        : {}),
      updatedAt: new Date().toISOString(),
    }
    return userRepo.updateUserPrivacyPreferences(tx, userId, nextPrefs)
  })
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

export async function listUsers(query: ListUsersQuery): Promise<{
  items: AdminUserItem[]
  totalItems: number
  page: number
  limit: number
}> {
  const where: Prisma.UserWhereInput = {}
  if (query.role !== undefined) {
    where.role = query.role
  }
  if (query.status !== undefined) {
    where.status = query.status
  }
  if (query.q !== undefined) {
    where.OR = [
      { fullName: { contains: query.q, mode: 'insensitive' } },
      { email: { contains: query.q, mode: 'insensitive' } },
      { phoneNumber: { contains: query.q, mode: 'insensitive' } },
    ]
  }

  const { items, totalItems } = await userRepo.findUsersPaginated({
    where,
    skip: (query.page - 1) * query.limit,
    take: query.limit,
  })

  return {
    items,
    totalItems,
    page: query.page,
    limit: query.limit,
  }
}

export async function updateUserRole(
  actorUserId: number,
  targetUserId: number,
  input: UpdateUserRoleInput,
  req: Request,
): Promise<AdminUserItem> {
  if (actorUserId === targetUserId) {
    await recordSecurityAuditLog({
      req,
      actionType: SecurityActionType.ABAC_DENIED,
      targetEntity: 'User',
      targetId: targetUserId,
      details: `[ADMIN_SELF_ACTION_BLOCKED] Admin #${actorUserId} attempted to modify own role`,
      severity: SeverityLevel.WARNING,
      userId: actorUserId,
    })
    throw new ForbiddenError('Không thể tự thay đổi vai trò của chính mình')
  }

  const target = await userRepo.findAdminUserById(targetUserId)
  if (!target) {
    throw new NotFoundError('Không tìm thấy người dùng')
  }

  if (target.role === input.role) {
    return target
  }

  const updated = await userRepo.updateUserRoleAndRevokeTokens(
    targetUserId,
    input.role,
  )
  if (!updated) {
    throw new NotFoundError('Không tìm thấy người dùng')
  }

  disconnectUserSockets(targetUserId)

  await recordSecurityAuditLog({
    req,
    actionType: SecurityActionType.ACCOUNT_LOCKED,
    targetEntity: 'User',
    targetId: targetUserId,
    details: `[ADMIN_UPDATE_ROLE] Admin #${actorUserId} changed User #${targetUserId} role: ${target.role} -> ${input.role}`,
    severity: SeverityLevel.WARNING,
    userId: actorUserId,
  })

  return updated
}

export async function updateUserStatus(
  actorUserId: number,
  targetUserId: number,
  input: UpdateUserStatusInput,
  req: Request,
): Promise<AdminUserItem> {
  if (actorUserId === targetUserId) {
    await recordSecurityAuditLog({
      req,
      actionType: SecurityActionType.ABAC_DENIED,
      targetEntity: 'User',
      targetId: targetUserId,
      details: `[ADMIN_SELF_ACTION_BLOCKED] Admin #${actorUserId} attempted to modify own status`,
      severity: SeverityLevel.WARNING,
      userId: actorUserId,
    })
    throw new ForbiddenError('Không thể tự thay đổi trạng thái tài khoản của chính mình')
  }

  const target = await userRepo.findAdminUserById(targetUserId)
  if (!target) {
    throw new NotFoundError('Không tìm thấy người dùng')
  }

  if (target.status === input.status) {
    return target
  }

  const isBanning = input.status === UserStatus.BANNED
  const updated = await userRepo.updateUserStatus(
    targetUserId,
    input.status,
    isBanning,
  )
  if (!updated) {
    throw new NotFoundError('Không tìm thấy người dùng')
  }

  if (isBanning) {
    disconnectUserSockets(targetUserId)
  }

  const reasonSuffix = input.reason ? ` (reason: ${input.reason})` : ''
  await recordSecurityAuditLog({
    req,
    actionType: SecurityActionType.ACCOUNT_LOCKED,
    targetEntity: 'User',
    targetId: targetUserId,
    details: isBanning
      ? `[ADMIN_BAN_USER] Admin #${actorUserId} banned User #${targetUserId}${reasonSuffix}`
      : `[ADMIN_UNBAN_USER] Admin #${actorUserId} reactivated User #${targetUserId}${reasonSuffix}`,
    severity: isBanning ? SeverityLevel.CRITICAL : SeverityLevel.INFO,
    userId: actorUserId,
  })

  return updated
}

export async function unlockUser(
  actorUserId: number,
  targetUserId: number,
  req: Request,
): Promise<AdminUserItem> {
  const target = await userRepo.findAdminUserById(targetUserId)
  if (!target) {
    throw new NotFoundError('Không tìm thấy người dùng')
  }

  const updated = await userRepo.resetUserLockout(targetUserId)
  if (!updated) {
    throw new NotFoundError('Không tìm thấy người dùng')
  }

  await recordSecurityAuditLog({
    req,
    actionType: SecurityActionType.ACCOUNT_LOCKED,
    targetEntity: 'User',
    targetId: targetUserId,
    details: `[ADMIN_UNLOCK_USER] Admin #${actorUserId} cleared temporary lock for User #${targetUserId}`,
    severity: SeverityLevel.INFO,
    userId: actorUserId,
  })

  return updated
}
