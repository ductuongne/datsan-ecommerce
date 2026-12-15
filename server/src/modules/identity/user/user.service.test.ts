import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma, UserRole, UserStatus } from '@/generated/prisma/client'
import { BadRequestError, NotFoundError } from '@/common/errors'
import { prisma } from '@/database/prisma'
import * as userRepo from './user.repo'
import {
  MAX_USER_ADDRESSES,
  addAddress,
  deleteAddress,
  getMyAddresses,
  getMyProfile,
  parseStoredAddresses,
  setDefaultAddress,
  updateAddress,
  updateMyProfile,
} from './user.service'
import {
  createAddressSchema,
  updateAddressSchema,
  updateProfileSchema,
  type UpdateProfileInput,
  type UserAddress,
} from './user.schema'

vi.mock('@/database/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}))

vi.mock('./user.repo', () => ({
  findSafeUserById: vi.fn(),
  updateUserProfile: vi.fn(),
  findUserAddressesById: vi.fn(),
  lockAndGetUserAddresses: vi.fn(),
  updateUserAddresses: vi.fn(),
}))

const mockTx = {} as Prisma.TransactionClient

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
  it('updateProfileSchema accepts valid partial fields and avatarUrl null', () => {
    const res = updateProfileSchema.safeParse({
      fullName: '  Tran Van B  ',
      avatarUrl: null,
    })
    expect(res.success).toBe(true)
    if (res.success) {
      expect(res.data).toEqual({ fullName: 'Tran Van B', avatarUrl: null })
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
