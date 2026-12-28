import { Prisma, UserRole, UserStatus } from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import {
  DEFAULT_PRIVACY_PREFERENCES,
  normalizePrivacyPreferences,
  type UserPrivacyPreferences,
} from '../user/user.schema'

export const SAFE_USER_SELECT = {
  id: true,
  role: true,
  fullName: true,
  email: true,
  phoneNumber: true,
  avatarUrl: true,
  walletBalance: true,
  addresses: true,
  privacyPreferences: true,
  status: true,
  createdAt: true,
} as const satisfies Prisma.UserSelect

type SafeUserRow = Prisma.UserGetPayload<{ select: typeof SAFE_USER_SELECT }>

export interface SafeUserProfile {
  id: number
  role: UserRole
  fullName: string
  email: string
  phoneNumber: string
  avatarUrl: string | null
  walletBalance: string
  addresses: Prisma.JsonValue
  privacyPreferences: UserPrivacyPreferences
  status: UserStatus
  createdAt: Date
}

export interface UserForAuth {
  id: number
  role: UserRole
  fullName: string
  email: string
  phoneNumber: string
  passwordHash: string
  avatarUrl: string | null
  walletBalance: bigint
  addresses: Prisma.JsonValue
  privacyPreferences: Prisma.JsonValue
  tokenVersion: number
  failedLoginCount: number
  lockedUntil: Date | null
  status: UserStatus
  createdAt: Date
}

export function toSafeUserProfile(user: SafeUserRow): SafeUserProfile {
  return {
    id: user.id,
    role: user.role,
    fullName: user.fullName,
    email: user.email,
    phoneNumber: user.phoneNumber,
    avatarUrl: user.avatarUrl,
    walletBalance: user.walletBalance.toString(),
    addresses: user.addresses,
    privacyPreferences: normalizePrivacyPreferences(user.privacyPreferences),
    status: user.status,
    createdAt: user.createdAt,
  }
}

export async function existsUserByEmail(email: string): Promise<boolean> {
  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  })
  return existing !== null
}

export async function existsUserByPhone(phoneNumber: string): Promise<boolean> {
  const existing = await prisma.user.findFirst({
    where: { phoneNumber },
    select: { id: true },
  })
  return existing !== null
}

export async function findUserForAuthByEmail(email: string): Promise<UserForAuth | null> {
  return prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      role: true,
      fullName: true,
      email: true,
      phoneNumber: true,
      passwordHash: true,
      avatarUrl: true,
      walletBalance: true,
      addresses: true,
      privacyPreferences: true,
      tokenVersion: true,
      failedLoginCount: true,
      lockedUntil: true,
      status: true,
      createdAt: true,
    },
  })
}

export async function findSafeUserById(userId: number): Promise<SafeUserProfile | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: SAFE_USER_SELECT,
  })
  return user ? toSafeUserProfile(user) : null
}

export async function findUserForRefreshById(userId: number) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      role: true,
      email: true,
      tokenVersion: true,
      status: true,
    },
  })
}

export async function findUserForPasswordChangeById(userId: number) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      role: true,
      email: true,
      passwordHash: true,
      tokenVersion: true,
      status: true,
    },
  })
}

export async function createUser(
  tx: Prisma.TransactionClient,
  data: {
    fullName: string
    email: string
    phoneNumber: string
    passwordHash: string
    policyAcceptedAt?: string
  },
): Promise<SafeUserProfile> {
  const acceptedAt = data.policyAcceptedAt ?? new Date().toISOString()
  const user = await tx.user.create({
    data: {
      role: UserRole.USER,
      fullName: data.fullName,
      email: data.email,
      phoneNumber: data.phoneNumber,
      passwordHash: data.passwordHash,
      privacyPreferences: {
        ...DEFAULT_PRIVACY_PREFERENCES,
        policyAcceptedAt: acceptedAt,
        updatedAt: acceptedAt,
      },
    },
    select: SAFE_USER_SELECT,
  })
  return toSafeUserProfile(user)
}

export type CreateUserResult =
  | { status: 'created'; user: SafeUserProfile }
  | { status: 'conflict'; field: 'email' | 'phoneNumber' }

export async function createUserInTransaction(
  data: {
    fullName: string
    email: string
    phoneNumber: string
    passwordHash: string
    policyAcceptedAt?: string
  },
  onAfterCreate?: (
    tx: Prisma.TransactionClient,
    userId: number,
  ) => Promise<void>,
): Promise<CreateUserResult> {
  try {
    const user = await prisma.$transaction(async (tx) => {
      const created = await createUser(tx, data)
      if (onAfterCreate) {
        await onAfterCreate(tx, created.id)
      }
      return created
    })
    return { status: 'created', user }
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const meta = error.meta as
        | {
            target?: string | string[]
            driverAdapterError?: { cause?: { constraint?: { fields?: string[] } } }
          }
        | undefined
      const rawTargets = Array.isArray(meta?.target)
        ? meta.target.map(String)
        : typeof meta?.target === 'string'
          ? [meta.target]
          : (meta?.driverAdapterError?.cause?.constraint?.fields ?? [])
      const isPhoneConflict = rawTargets.some(
        (field) => field.includes('phoneNumber') || field.includes('phone_number'),
      )
      return {
        status: 'conflict',
        field: isPhoneConflict ? 'phoneNumber' : 'email',
      }
    }
    throw error
  }
}

export async function recordFailedLoginAttempt(
  userId: number,
  maxFailedAttempts: number,
  lockMinutes: number,
): Promise<{ failedLoginCount: number; lockedUntil: Date | null }> {
  return prisma.$transaction(async (tx) => {
    const now = new Date()
    await tx.user.updateMany({
      where: {
        id: userId,
        lockedUntil: { lte: now },
      },
      data: {
        failedLoginCount: 0,
        lockedUntil: null,
      },
    })

    const updated = await tx.user.update({
      where: { id: userId },
      data: {
        failedLoginCount: { increment: 1 },
      },
      select: {
        failedLoginCount: true,
        lockedUntil: true,
      },
    })

    if (updated.failedLoginCount >= maxFailedAttempts) {
      const lockedUntil = new Date(now.getTime() + lockMinutes * 60 * 1000)
      return tx.user.update({
        where: { id: userId },
        data: { lockedUntil },
        select: {
          failedLoginCount: true,
          lockedUntil: true,
        },
      })
    }

    return updated
  })
}

export async function resetLoginAttempts(userId: number): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: {
      failedLoginCount: 0,
      lockedUntil: null,
    },
  })
}

export async function updatePasswordIfTokenVersionMatches(
  userId: number,
  expectedTokenVersion: number,
  passwordHash: string,
): Promise<number> {
  const result = await prisma.user.updateMany({
    where: {
      id: userId,
      tokenVersion: expectedTokenVersion,
    },
    data: {
      passwordHash,
      failedLoginCount: 0,
      lockedUntil: null,
      tokenVersion: { increment: 1 },
    },
  })
  return result.count
}

export async function incrementTokenVersionIfMatches(
  userId: number,
  expectedTokenVersion: number,
): Promise<void> {
  await prisma.user.updateMany({
    where: { id: userId, tokenVersion: expectedTokenVersion },
    data: { tokenVersion: { increment: 1 } },
  })
}

export async function updatePasswordAndRevokeTokens(
  userId: number,
  passwordHash: string,
): Promise<{
  id: number
  role: UserRole
  email: string
  tokenVersion: number
}> {
  return prisma.user.update({
    where: { id: userId },
    data: {
      passwordHash,
      failedLoginCount: 0,
      lockedUntil: null,
      tokenVersion: { increment: 1 },
    },
    select: {
      id: true,
      role: true,
      email: true,
      tokenVersion: true,
    },
  })
}
