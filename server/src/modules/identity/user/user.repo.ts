import { Prisma, UserRole, UserStatus } from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { isNotFoundPrismaError } from '@/common/errors'
import {
  SAFE_USER_SELECT,
  type SafeUserProfile,
  toSafeUserProfile,
} from '../auth/auth.repo'
import type { UserAddress, UserPrivacyPreferences } from './user.schema'

export type { SafeUserProfile }

export interface UpdateUserProfileRepoData {
  fullName?: string
  phoneNumber?: string
  avatarUrl?: string | null
}

export const ADMIN_USER_SELECT = {
  ...SAFE_USER_SELECT,
  failedLoginCount: true,
  lockedUntil: true,
} as const satisfies Prisma.UserSelect

type AdminUserRow = Prisma.UserGetPayload<{ select: typeof ADMIN_USER_SELECT }>

export interface AdminUserItem extends SafeUserProfile {
  failedLoginCount: number
  lockedUntil: Date | null
}

function toAdminUserItem(row: AdminUserRow): AdminUserItem {
  return {
    ...toSafeUserProfile(row),
    failedLoginCount: row.failedLoginCount,
    lockedUntil: row.lockedUntil,
  }
}

export async function findSafeUserById(userId: number): Promise<SafeUserProfile | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: SAFE_USER_SELECT,
  })
  return user ? toSafeUserProfile(user) : null
}

export async function updateUserProfile(
  userId: number,
  data: UpdateUserProfileRepoData,
): Promise<SafeUserProfile | null> {
  try {
    const user = await prisma.user.update({
      where: { id: userId },
      data,
      select: SAFE_USER_SELECT,
    })
    return toSafeUserProfile(user)
  } catch (error) {
    if (isNotFoundPrismaError(error)) {
      return null
    }
    throw error
  }
}

export async function findUserAddressesById(
  userId: number,
): Promise<{ id: number; addresses: Prisma.JsonValue } | null> {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      addresses: true,
    },
  })
}

export async function lockAndGetUserAddresses(
  tx: Prisma.TransactionClient,
  userId: number,
): Promise<{ id: number; addresses: Prisma.JsonValue } | null> {
  const rows = await tx.$queryRaw<Array<{ id: number; addresses: Prisma.JsonValue }>>`
    SELECT "id", "addresses"
    FROM "User"
    WHERE "id" = ${userId}
    FOR NO KEY UPDATE
  `
  return rows[0] ?? null
}

export async function updateUserAddresses(
  tx: Prisma.TransactionClient,
  userId: number,
  addresses: UserAddress[],
): Promise<void> {
  await tx.user.update({
    where: { id: userId },
    data: {
      addresses: addresses as unknown as Prisma.InputJsonValue,
    },
    select: { id: true },
  })
}

export async function lockAndGetUserPrivacyPreferences(
  tx: Prisma.TransactionClient,
  userId: number,
): Promise<{ id: number; privacyPreferences: Prisma.JsonValue } | null> {
  const rows = await tx.$queryRaw<
    Array<{ id: number; privacyPreferences: Prisma.JsonValue }>
  >`
    SELECT "id", "privacyPreferences"
    FROM "User"
    WHERE "id" = ${userId}
    FOR NO KEY UPDATE
  `
  return rows[0] ?? null
}

export async function updateUserPrivacyPreferences(
  tx: Prisma.TransactionClient,
  userId: number,
  privacyPreferences: UserPrivacyPreferences,
): Promise<SafeUserProfile> {
  const user = await tx.user.update({
    where: { id: userId },
    data: {
      privacyPreferences: privacyPreferences as unknown as Prisma.InputJsonValue,
    },
    select: SAFE_USER_SELECT,
  })
  return toSafeUserProfile(user)
}

export async function findUsersPaginated(params: {
  where: Prisma.UserWhereInput
  skip: number
  take: number
}): Promise<{ items: AdminUserItem[]; totalItems: number }> {
  const [rows, totalItems] = await Promise.all([
    prisma.user.findMany({
      where: params.where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: params.skip,
      take: params.take,
      select: ADMIN_USER_SELECT,
    }),
    prisma.user.count({ where: params.where }),
  ])
  return {
    items: rows.map(toAdminUserItem),
    totalItems,
  }
}

export async function findAdminUserById(
  userId: number,
): Promise<AdminUserItem | null> {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: ADMIN_USER_SELECT,
  })
  return row ? toAdminUserItem(row) : null
}

export async function updateUserRoleAndRevokeTokens(
  userId: number,
  role: UserRole,
): Promise<AdminUserItem | null> {
  try {
    const row = await prisma.user.update({
      where: { id: userId },
      data: {
        role,
        tokenVersion: { increment: 1 },
      },
      select: ADMIN_USER_SELECT,
    })
    return toAdminUserItem(row)
  } catch (error) {
    if (isNotFoundPrismaError(error)) {
      return null
    }
    throw error
  }
}

export async function updateUserStatus(
  userId: number,
  status: UserStatus,
  revokeTokens: boolean,
): Promise<AdminUserItem | null> {
  try {
    const row = await prisma.user.update({
      where: { id: userId },
      data: {
        status,
        ...(revokeTokens ? { tokenVersion: { increment: 1 } } : {}),
      },
      select: ADMIN_USER_SELECT,
    })
    return toAdminUserItem(row)
  } catch (error) {
    if (isNotFoundPrismaError(error)) {
      return null
    }
    throw error
  }
}

export async function resetUserLockout(
  userId: number,
): Promise<AdminUserItem | null> {
  try {
    const row = await prisma.user.update({
      where: { id: userId },
      data: {
        lockedUntil: null,
        failedLoginCount: 0,
      },
      select: ADMIN_USER_SELECT,
    })
    return toAdminUserItem(row)
  } catch (error) {
    if (isNotFoundPrismaError(error)) {
      return null
    }
    throw error
  }
}
