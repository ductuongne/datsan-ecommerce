import { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { isNotFoundPrismaError } from '@/common/errors'
import {
  SAFE_USER_SELECT,
  type SafeUserProfile,
  toSafeUserProfile,
} from '../auth/auth.repo'
import type { UserAddress } from './user.schema'

export type { SafeUserProfile }

export interface UpdateUserProfileRepoData {
  fullName?: string
  phoneNumber?: string
  avatarUrl?: string | null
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
