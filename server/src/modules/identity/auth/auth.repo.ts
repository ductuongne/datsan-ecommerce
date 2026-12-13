import { Prisma, UserRole, UserStatus } from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'

export const SAFE_USER_SELECT = {
  id: true,
  role: true,
  fullName: true,
  email: true,
  phoneNumber: true,
  avatarUrl: true,
  walletBalance: true,
  addresses: true,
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
  },
): Promise<SafeUserProfile> {
  const user = await tx.user.create({
    data: {
      role: UserRole.USER,
      fullName: data.fullName,
      email: data.email,
      phoneNumber: data.phoneNumber,
      passwordHash: data.passwordHash,
    },
    select: SAFE_USER_SELECT,
  })
  return toSafeUserProfile(user)
}

export async function recordFailedLoginAttempt(
  userId: number,
  failedLoginCount: number,
  lockedUntil: Date | null,
): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: {
      failedLoginCount,
      lockedUntil,
    },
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
