import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Request } from 'express'
import {
  Prisma,
  SecurityActionType,
  SeverityLevel,
  UserRole,
  UserStatus,
} from '@/generated/prisma/client'
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@/common/errors'
import { prisma } from '@/database/prisma'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import * as userRepo from './user.repo'
import {
  MAX_USER_ADDRESSES,
  addAddress,
  deleteAddress,
  getMyAddresses,
  getMyProfile,
  listUsers,
  parseStoredAddresses,
  setDefaultAddress,
  unlockUser,
  updateAddress,
  updateMyPrivacyPreferences,
  updateMyProfile,
  updateUserRole,
  updateUserStatus,
} from './user.service'
import {
  createAddressSchema,
  listUsersQuerySchema,
  normalizePrivacyPreferences,
  updateAddressSchema,
  updatePrivacyPreferencesSchema,
  updateProfileSchema,
  updateUserRoleSchema,
  updateUserStatusSchema,
  userIdParamSchema,
  type UpdateProfileInput,
  type UserAddress,
} from './user.schema'

vi.mock('@/database/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}))

vi.mock('@/middlewares/interceptors/audit-log.interceptor', () => ({
  recordSecurityAuditLog: vi.fn(),
}))

vi.mock('./user.repo', () => ({
  findSafeUserById: vi.fn(),
  updateUserProfile: vi.fn(),
  findUserAddressesById: vi.fn(),
  lockAndGetUserAddresses: vi.fn(),
  updateUserAddresses: vi.fn(),
  lockAndGetUserPrivacyPreferences: vi.fn(),
  updateUserPrivacyPreferences: vi.fn(),
  findUsersPaginated: vi.fn(),
  findAdminUserById: vi.fn(),
  updateUserRoleAndRevokeTokens: vi.fn(),
  updateUserStatus: vi.fn(),
  resetUserLockout: vi.fn(),
}))

const mockTx = {} as Prisma.TransactionClient
const mockReq = {
  headers: { 'user-agent': 'vitest' },
  ip: '127.0.0.1',
} as unknown as Request

const makeAdminUser = (
  overrides: Partial<userRepo.AdminUserItem> = {},
): userRepo.AdminUserItem => ({
  ...makeProfile(),
  failedLoginCount: 0,
  lockedUntil: null,
  ...overrides,
})

const makeProfile = (
  overrides: Partial<userRepo.SafeUserProfile> = {},
): userRepo.SafeUserProfile => ({
  id: 1,
  role: UserRole.USER,
  fullName: 'Nguyen Van A',
  email: 'a@example.com',
  phoneNumber: '0901234567',
  avatarUrl: null,
  walletBalance: '150000',
  addresses: [],
  privacyPreferences: {
    gpsLocation: false,
    abandonedCartEmail: true,
    analyticsTracking: true,
  },
  status: UserStatus.ACTIVE,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  ...overrides,
})

const makeAddress = (overrides: Partial<UserAddress> = {}): UserAddress => ({
  id: 'addr-1',
  label: 'Nhà riêng',
  recipientName: 'Nguyen Van A',
  phoneNumber: '0901234567',
  street: '123 Le Loi',
  ward: 'Ben Thanh',
  district: 'Quận 1',
  province: 'TP. Hồ Chí Minh',
  isDefault: true,
  ...overrides,
})

describe('user.schema', () => {
  it('updateProfileSchema accepts valid partial fields, normalizes +84 phone, and accepts avatarUrl null', () => {
    const res = updateProfileSchema.safeParse({
      fullName: '  Tran Van B  ',
      phoneNumber: '+84901234567',
      avatarUrl: null,
    })
    expect(res.success).toBe(true)
    if (res.success) {
      expect(res.data).toEqual({
        fullName: 'Tran Van B',
        phoneNumber: '0901234567',
        avatarUrl: null,
      })
    }
  })

  it('updateProfileSchema rejects empty payload and forbidden fields', () => {
    expect(updateProfileSchema.safeParse({}).success).toBe(false)
    expect(
      updateProfileSchema.safeParse({ fullName: 'Valid Name', role: 'ADMIN' }).success,
    ).toBe(false)
    expect(
      updateProfileSchema.safeParse({ walletBalance: '999999' }).success,
    ).toBe(false)
    expect(
      updateProfileSchema.safeParse({ email: 'hacker@example.com' }).success,
    ).toBe(false)
  })

  it('updateProfileSchema rejects javascript: avatarUrl and invalid phone', () => {
    expect(
      updateProfileSchema.safeParse({ avatarUrl: 'javascript:alert(1)' }).success,
    ).toBe(false)
    expect(
      updateProfileSchema.safeParse({ phoneNumber: '12345' }).success,
    ).toBe(false)
  })

  it('createAddressSchema validates Vietnam province and normalizes district', () => {
    const res = createAddressSchema.safeParse({
      recipientName: 'Nguyen Van A',
      phoneNumber: '+84901234567',
      street: '123 Le Loi',
      ward: 'Ben Thanh',
      district: '  Quận   1  ',
      province: 'TP. Hồ Chí Minh',
    })
    expect(res.success).toBe(true)
    if (res.success) {
      expect(res.data.district).toBe('Quận 1')
    }

    expect(
      createAddressSchema.safeParse({
        recipientName: 'Nguyen Van A',
        phoneNumber: '0901234567',
        street: '123 Le Loi',
        ward: 'Ben Thanh',
        district: 'Quận 1',
        province: 'Tinh Khong Ton Tai',
      }).success,
    ).toBe(false)
  })

  it('updateAddressSchema rejects empty payload and unknown fields', () => {
    expect(updateAddressSchema.safeParse({}).success).toBe(false)
    expect(
      updateAddressSchema.safeParse({ street: '456 Nguyen Hue', id: 'hacked' }).success,
    ).toBe(false)
  })
})

describe('user.service - profile', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(prisma.$transaction).mockImplementation(
      async (callback: (tx: Prisma.TransactionClient) => Promise<unknown>) => {
        return callback(mockTx)
      },
    )
  })

  it('getMyProfile returns SafeUserProfile when user exists', async () => {
    const profile = makeProfile()
    vi.mocked(userRepo.findSafeUserById).mockResolvedValue(profile)

    const result = await getMyProfile(1)
    expect(result).toEqual(profile)
    expect(userRepo.findSafeUserById).toHaveBeenCalledWith(1)
  })

  it('getMyProfile throws NotFoundError when user does not exist', async () => {
    vi.mocked(userRepo.findSafeUserById).mockResolvedValue(null)

    await expect(getMyProfile(999)).rejects.toThrow(NotFoundError)
  })

  it('updateMyProfile picks only allowed fields and returns SafeUserProfile', async () => {
    const updated = makeProfile({ fullName: 'Updated Name', avatarUrl: 'https://cdn.example.com/a.png' })
    vi.mocked(userRepo.updateUserProfile).mockResolvedValue(updated)

    const runtimeDirtyInput = {
      fullName: 'Updated Name',
      avatarUrl: 'https://cdn.example.com/a.png',
      role: 'ADMIN',
      walletBalance: '999999999',
    } as unknown as UpdateProfileInput

    const result = await updateMyProfile(1, runtimeDirtyInput)

    expect(userRepo.updateUserProfile).toHaveBeenCalledWith(1, {
      fullName: 'Updated Name',
      avatarUrl: 'https://cdn.example.com/a.png',
    })
    expect(result.walletBalance).toBe('150000')
    expect('passwordHash' in result).toBe(false)
  })

  it('updateMyProfile throws NotFoundError when repo returns null', async () => {
    vi.mocked(userRepo.updateUserProfile).mockResolvedValue(null)

    await expect(updateMyProfile(999, { fullName: 'Test' })).rejects.toThrow(
      NotFoundError,
    )
  })

  it('updateMyProfile throws ConflictError on duplicate phoneNumber (P2002)', async () => {
    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '7.0.0',
    })
    vi.mocked(userRepo.updateUserProfile).mockRejectedValueOnce(p2002)

    await expect(
      updateMyProfile(1, { phoneNumber: '0901234567' }),
    ).rejects.toThrow(ConflictError)
  })

  it('updatePrivacyPreferencesSchema and normalizePrivacyPreferences handle defaults and validation', () => {
    expect(updatePrivacyPreferencesSchema.safeParse({}).success).toBe(false)
    expect(
      updatePrivacyPreferencesSchema.safeParse({ gpsLocation: true, extra: 1 }).success,
    ).toBe(false)
    expect(
      updatePrivacyPreferencesSchema.safeParse({ abandonedCartEmail: false }).success,
    ).toBe(true)

    expect(normalizePrivacyPreferences({})).toEqual({
      gpsLocation: false,
      abandonedCartEmail: true,
      analyticsTracking: true,
    })
    expect(
      normalizePrivacyPreferences({
        gpsLocation: true,
        abandonedCartEmail: 'invalid',
        policyAcceptedAt: '2026-12-28T00:00:00.000Z',
        updatedAt: '2026-12-28T09:00:00.000Z',
      }),
    ).toEqual({
      gpsLocation: true,
      abandonedCartEmail: true,
      analyticsTracking: true,
      policyAcceptedAt: '2026-12-28T00:00:00.000Z',
      updatedAt: '2026-12-28T09:00:00.000Z',
    })
  })

  it('updateMyPrivacyPreferences merges partial update inside tx, preserves policyAcceptedAt, and throws NotFoundError if missing', async () => {
    vi.mocked(userRepo.lockAndGetUserPrivacyPreferences).mockResolvedValueOnce(null)
    await expect(
      updateMyPrivacyPreferences(999, { gpsLocation: true }),
    ).rejects.toThrow(NotFoundError)

    vi.mocked(userRepo.lockAndGetUserPrivacyPreferences).mockResolvedValueOnce({
      id: 1,
      privacyPreferences: {
        gpsLocation: false,
        abandonedCartEmail: false,
        analyticsTracking: true,
        policyAcceptedAt: '2026-12-28T00:00:00.000Z',
      },
    })
    const expectedProfile = makeProfile({
      privacyPreferences: {
        gpsLocation: true,
        abandonedCartEmail: false,
        analyticsTracking: true,
        policyAcceptedAt: '2026-12-28T00:00:00.000Z',
        updatedAt: '2026-12-28T09:00:00.000Z',
      },
    })
    vi.mocked(userRepo.updateUserPrivacyPreferences).mockResolvedValueOnce(
      expectedProfile,
    )

    const result = await updateMyPrivacyPreferences(1, { gpsLocation: true })
    expect(result).toEqual(expectedProfile)
    expect(userRepo.updateUserPrivacyPreferences).toHaveBeenCalledWith(
      mockTx,
      1,
      expect.objectContaining({
        gpsLocation: true,
        abandonedCartEmail: false,
        analyticsTracking: true,
        policyAcceptedAt: '2026-12-28T00:00:00.000Z',
        updatedAt: expect.any(String),
      }),
    )
  })
})

describe('user.service - address book', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(prisma.$transaction).mockImplementation(
      async (callback: (tx: Prisma.TransactionClient) => Promise<unknown>) => {
        return callback(mockTx)
      },
    )
  })

  it('parseStoredAddresses returns [] for non-array and filters malformed entries', () => {
    expect(parseStoredAddresses(null)).toEqual([])
    expect(parseStoredAddresses({})).toEqual([])
    expect(
      parseStoredAddresses([
        { id: 'bad-only-id' },
        makeAddress({ id: 'addr-1' }) as unknown as Prisma.JsonValue,
      ]),
    ).toEqual([makeAddress({ id: 'addr-1' })])
  })

  it('getMyAddresses returns parsed addresses or throws NotFoundError', async () => {
    const addr = makeAddress()
    vi.mocked(userRepo.findUserAddressesById).mockResolvedValue({
      id: 1,
      addresses: [addr] as unknown as Prisma.JsonValue,
    })

    const result = await getMyAddresses(1)
    expect(result).toEqual([addr])

    vi.mocked(userRepo.findUserAddressesById).mockResolvedValue(null)
    await expect(getMyAddresses(999)).rejects.toThrow(NotFoundError)
  })

  it('addAddress forces isDefault=true for first address even if false passed', async () => {
    vi.mocked(userRepo.lockAndGetUserAddresses).mockResolvedValue({
      id: 1,
      addresses: [],
    })

    const result = await addAddress(1, {
      recipientName: 'Nguyen Van A',
      phoneNumber: '0901234567',
      street: '123 Le Loi',
      ward: 'Ben Thanh',
      district: 'Quận 1',
      province: 'TP. Hồ Chí Minh',
      isDefault: false,
    })

    expect(result).toHaveLength(1)
    expect(result[0].id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    )
    expect(result[0].isDefault).toBe(true)
    expect(userRepo.updateUserAddresses).toHaveBeenCalledWith(mockTx, 1, result)
  })

  it('addAddress keeps existing default when new address has isDefault=false', async () => {
    const existing = makeAddress({ id: 'addr-1', isDefault: true })
    vi.mocked(userRepo.lockAndGetUserAddresses).mockResolvedValue({
      id: 1,
      addresses: [existing] as unknown as Prisma.JsonValue,
    })

    const result = await addAddress(1, {
      recipientName: 'Nguyen Van B',
      phoneNumber: '0912345678',
      street: '456 Nguyen Hue',
      ward: 'Ben Nghe',
      district: 'Quận 1',
      province: 'TP. Hồ Chí Minh',
      isDefault: false,
    })

    expect(result).toHaveLength(2)
    expect(result[0].isDefault).toBe(true)
    expect(result[1].isDefault).toBe(false)
  })

  it('addAddress demotes previous default when new address has isDefault=true', async () => {
    const existing = makeAddress({ id: 'addr-1', isDefault: true })
    vi.mocked(userRepo.lockAndGetUserAddresses).mockResolvedValue({
      id: 1,
      addresses: [existing] as unknown as Prisma.JsonValue,
    })

    const result = await addAddress(1, {
      recipientName: 'Nguyen Van B',
      phoneNumber: '0912345678',
      street: '456 Nguyen Hue',
      ward: 'Ben Nghe',
      district: 'Quận 1',
      province: 'TP. Hồ Chí Minh',
      isDefault: true,
    })

    expect(result).toHaveLength(2)
    expect(result[0].isDefault).toBe(false)
    expect(result[1].isDefault).toBe(true)
    expect(result.filter((a) => a.isDefault)).toHaveLength(1)
  })

  it('addAddress throws BadRequestError when reaching MAX_USER_ADDRESSES', async () => {
    const fullList = Array.from({ length: MAX_USER_ADDRESSES }, (_, i) =>
      makeAddress({ id: `addr-${i}`, isDefault: i === 0 }),
    )
    vi.mocked(userRepo.lockAndGetUserAddresses).mockResolvedValue({
      id: 1,
      addresses: fullList as unknown as Prisma.JsonValue,
    })

    await expect(
      addAddress(1, {
        recipientName: 'Overflow',
        phoneNumber: '0901234567',
        street: '123 Le Loi',
        ward: 'Ben Thanh',
        district: 'Quận 1',
        province: 'TP. Hồ Chí Minh',
      }),
    ).rejects.toThrow(BadRequestError)
    expect(userRepo.updateUserAddresses).not.toHaveBeenCalled()
  })

  it('updateAddress updates fields, demotes others on isDefault=true, and blocks unsetting default', async () => {
    const a1 = makeAddress({ id: 'addr-1', isDefault: true })
    const a2 = makeAddress({ id: 'addr-2', isDefault: false })
    vi.mocked(userRepo.lockAndGetUserAddresses).mockResolvedValue({
      id: 1,
      addresses: [a1, a2] as unknown as Prisma.JsonValue,
    })

    const updated = await updateAddress(1, 'addr-2', {
      street: '999 Dong Khoi',
      isDefault: true,
    })
    expect(updated[0].isDefault).toBe(false)
    expect(updated[1]).toMatchObject({
      id: 'addr-2',
      street: '999 Dong Khoi',
      isDefault: true,
    })

    await expect(
      updateAddress(1, 'addr-1', { isDefault: false }),
    ).rejects.toThrow(BadRequestError)

    await expect(
      updateAddress(1, 'missing-id', { street: 'abc' }),
    ).rejects.toThrow(NotFoundError)
  })

  it('setDefaultAddress switches default exclusively or throws NotFoundError', async () => {
    const a1 = makeAddress({ id: 'addr-1', isDefault: true })
    const a2 = makeAddress({ id: 'addr-2', isDefault: false })
    vi.mocked(userRepo.lockAndGetUserAddresses).mockResolvedValue({
      id: 1,
      addresses: [a1, a2] as unknown as Prisma.JsonValue,
    })

    const result = await setDefaultAddress(1, 'addr-2')
    expect(result[0].isDefault).toBe(false)
    expect(result[1].isDefault).toBe(true)

    await expect(setDefaultAddress(1, 'missing-id')).rejects.toThrow(NotFoundError)
  })

  it('deleteAddress promotes remaining[0] when deleting default, and saves [] for last item', async () => {
    const a1 = makeAddress({ id: 'addr-1', isDefault: true })
    const a2 = makeAddress({ id: 'addr-2', isDefault: false })
    vi.mocked(userRepo.lockAndGetUserAddresses).mockResolvedValue({
      id: 1,
      addresses: [a1, a2] as unknown as Prisma.JsonValue,
    })

    const afterDeleteDefault = await deleteAddress(1, 'addr-1')
    expect(afterDeleteDefault).toEqual([{ ...a2, isDefault: true }])

    vi.mocked(userRepo.lockAndGetUserAddresses).mockResolvedValue({
      id: 1,
      addresses: [a2] as unknown as Prisma.JsonValue,
    })
    const afterDeleteLast = await deleteAddress(1, 'addr-2')
    expect(afterDeleteLast).toEqual([])

    await expect(deleteAddress(1, 'missing-id')).rejects.toThrow(NotFoundError)
  })
})

describe('user.schema - admin', () => {
  it('listUsersQuerySchema applies defaults, coerces numbers, and normalizes blank q', () => {
    const parsed = listUsersQuerySchema.parse({ page: '2', limit: '50', q: '   ' })
    expect(parsed).toEqual({ page: 2, limit: 50, q: undefined })

    const defaults = listUsersQuerySchema.parse({})
    expect(defaults).toEqual({ page: 1, limit: 20 })

    expect(listUsersQuerySchema.safeParse({ limit: 101 }).success).toBe(false)
    expect(listUsersQuerySchema.safeParse({ role: 'SUPERADMIN' }).success).toBe(false)
  })

  it('userIdParamSchema, updateUserRoleSchema, updateUserStatusSchema validate strictly', () => {
    expect(userIdParamSchema.parse({ id: '42' })).toEqual({ id: 42 })
    expect(userIdParamSchema.safeParse({ id: '0' }).success).toBe(false)

    expect(updateUserRoleSchema.safeParse({ role: UserRole.PARTNER }).success).toBe(true)
    expect(
      updateUserRoleSchema.safeParse({ role: UserRole.PARTNER, extra: 1 }).success,
    ).toBe(false)

    expect(
      updateUserStatusSchema.safeParse({
        status: UserStatus.BANNED,
        reason: 'Spamming',
      }).success,
    ).toBe(true)
    expect(
      updateUserStatusSchema.safeParse({ status: 'DELETED' }).success,
    ).toBe(false)
  })
})

describe('user.service - admin user management', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('listUsers builds combined filter and pagination params', async () => {
    const item = makeAdminUser({ id: 10, role: UserRole.PARTNER })
    vi.mocked(userRepo.findUsersPaginated).mockResolvedValue({
      items: [item],
      totalItems: 1,
    })

    const result = await listUsers({
      page: 2,
      limit: 10,
      role: UserRole.PARTNER,
      status: UserStatus.ACTIVE,
      q: 'nguyen',
    })

    expect(userRepo.findUsersPaginated).toHaveBeenCalledWith({
      where: {
        role: UserRole.PARTNER,
        status: UserStatus.ACTIVE,
        OR: [
          { fullName: { contains: 'nguyen', mode: 'insensitive' } },
          { email: { contains: 'nguyen', mode: 'insensitive' } },
          { phoneNumber: { contains: 'nguyen', mode: 'insensitive' } },
        ],
      },
      skip: 10,
      take: 10,
    })
    expect(result).toEqual({
      items: [item],
      totalItems: 1,
      page: 2,
      limit: 10,
    })
  })

  it('updateUserRole blocks self-role modification and logs ABAC_DENIED', async () => {
    await expect(
      updateUserRole(1, 1, { role: UserRole.USER }, mockReq),
    ).rejects.toThrow(ForbiddenError)

    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: SecurityActionType.ABAC_DENIED,
        severity: SeverityLevel.WARNING,
        targetEntity: 'User',
        targetId: 1,
        userId: 1,
      }),
    )
    expect(userRepo.updateUserRoleAndRevokeTokens).not.toHaveBeenCalled()
  })

  it('updateUserRole throws NotFoundError when target user does not exist', async () => {
    vi.mocked(userRepo.findAdminUserById).mockResolvedValue(null)

    await expect(
      updateUserRole(1, 999, { role: UserRole.PARTNER }, mockReq),
    ).rejects.toThrow(NotFoundError)
  })

  it('updateUserRole revokes tokens and logs ACCOUNT_LOCKED when role changes', async () => {
    const target = makeAdminUser({ id: 2, role: UserRole.USER })
    const updated = makeAdminUser({ id: 2, role: UserRole.PARTNER })
    vi.mocked(userRepo.findAdminUserById).mockResolvedValue(target)
    vi.mocked(userRepo.updateUserRoleAndRevokeTokens).mockResolvedValue(updated)

    const result = await updateUserRole(
      1,
      2,
      { role: UserRole.PARTNER },
      mockReq,
    )

    expect(result).toEqual(updated)
    expect(userRepo.updateUserRoleAndRevokeTokens).toHaveBeenCalledWith(
      2,
      UserRole.PARTNER,
    )
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: SecurityActionType.ACCOUNT_LOCKED,
        severity: SeverityLevel.WARNING,
        targetEntity: 'User',
        targetId: 2,
        details: expect.stringContaining('[ADMIN_UPDATE_ROLE]'),
      }),
    )
  })

  it('updateUserRole is idempotent when role is unchanged', async () => {
    const target = makeAdminUser({ id: 2, role: UserRole.PARTNER })
    vi.mocked(userRepo.findAdminUserById).mockResolvedValue(target)

    const result = await updateUserRole(
      1,
      2,
      { role: UserRole.PARTNER },
      mockReq,
    )

    expect(result).toEqual(target)
    expect(userRepo.updateUserRoleAndRevokeTokens).not.toHaveBeenCalled()
    expect(recordSecurityAuditLog).not.toHaveBeenCalled()
  })

  it('updateUserStatus blocks self-ban and logs ABAC_DENIED', async () => {
    await expect(
      updateUserStatus(1, 1, { status: UserStatus.BANNED }, mockReq),
    ).rejects.toThrow(ForbiddenError)

    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: SecurityActionType.ABAC_DENIED,
        severity: SeverityLevel.WARNING,
      }),
    )
    expect(userRepo.updateUserStatus).not.toHaveBeenCalled()
  })

  it('updateUserStatus bans user with token revocation and CRITICAL audit log', async () => {
    const target = makeAdminUser({ id: 2, status: UserStatus.ACTIVE })
    const banned = makeAdminUser({ id: 2, status: UserStatus.BANNED })
    vi.mocked(userRepo.findAdminUserById).mockResolvedValue(target)
    vi.mocked(userRepo.updateUserStatus).mockResolvedValue(banned)

    const result = await updateUserStatus(
      1,
      2,
      { status: UserStatus.BANNED, reason: 'Fraud' },
      mockReq,
    )

    expect(result).toEqual(banned)
    expect(userRepo.updateUserStatus).toHaveBeenCalledWith(
      2,
      UserStatus.BANNED,
      true,
    )
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: SecurityActionType.ACCOUNT_LOCKED,
        severity: SeverityLevel.CRITICAL,
        details: expect.stringContaining('[ADMIN_BAN_USER]'),
      }),
    )
  })

  it('updateUserStatus reactivates user without revoking tokens and is idempotent', async () => {
    const target = makeAdminUser({ id: 2, status: UserStatus.BANNED })
    const active = makeAdminUser({ id: 2, status: UserStatus.ACTIVE })
    vi.mocked(userRepo.findAdminUserById).mockResolvedValue(target)
    vi.mocked(userRepo.updateUserStatus).mockResolvedValue(active)

    const result = await updateUserStatus(
      1,
      2,
      { status: UserStatus.ACTIVE },
      mockReq,
    )
    expect(result).toEqual(active)
    expect(userRepo.updateUserStatus).toHaveBeenCalledWith(
      2,
      UserStatus.ACTIVE,
      false,
    )
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: SecurityActionType.ACCOUNT_LOCKED,
        severity: SeverityLevel.INFO,
        details: expect.stringContaining('[ADMIN_UNBAN_USER]'),
      }),
    )

    vi.clearAllMocks()
    vi.mocked(userRepo.findAdminUserById).mockResolvedValue(active)
    const idempotent = await updateUserStatus(
      1,
      2,
      { status: UserStatus.ACTIVE },
      mockReq,
    )
    expect(idempotent).toEqual(active)
    expect(userRepo.updateUserStatus).not.toHaveBeenCalled()
    expect(recordSecurityAuditLog).not.toHaveBeenCalled()
  })

  it('unlockUser resets lockout counters and logs INFO audit event', async () => {
    const locked = makeAdminUser({
      id: 2,
      failedLoginCount: 5,
      lockedUntil: new Date('2026-12-15T20:00:00.000Z'),
    })
    const unlocked = makeAdminUser({
      id: 2,
      failedLoginCount: 0,
      lockedUntil: null,
    })
    vi.mocked(userRepo.findAdminUserById).mockResolvedValue(locked)
    vi.mocked(userRepo.resetUserLockout).mockResolvedValue(unlocked)

    const result = await unlockUser(1, 2, mockReq)
    expect(result).toEqual(unlocked)
    expect(userRepo.resetUserLockout).toHaveBeenCalledWith(2)
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: SecurityActionType.ACCOUNT_LOCKED,
        severity: SeverityLevel.INFO,
        details: expect.stringContaining('[ADMIN_UNLOCK_USER]'),
      }),
    )

    vi.mocked(userRepo.findAdminUserById).mockResolvedValue(null)
    await expect(unlockUser(1, 999, mockReq)).rejects.toThrow(NotFoundError)
  })
})
