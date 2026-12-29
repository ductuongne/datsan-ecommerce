import { describe, it, expect, vi } from 'vitest'
import type { Request } from 'express'
import {
  Prisma,
  SecurityActionType,
  SeverityLevel,
  ShopStatus,
  UserRole,
} from '@/generated/prisma/client'
import { BadRequestError, ConflictError, NotFoundError } from '@/common/errors'

vi.mock('@/config/env.config', () => ({
  envConfig: {
    NODE_ENV: 'test',
  },
}))

vi.mock('@/middlewares/interceptors/audit-log.interceptor', () => ({
  recordSecurityAuditLog: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/common/websocket', () => ({
  disconnectUserSockets: vi.fn(),
}))

vi.mock('@/database/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}))

vi.mock('./shop.repo')

import { prisma } from '@/database/prisma'
import { disconnectUserSockets } from '@/common/websocket'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import * as shopRepo from './shop.repo'
import * as shopService from './shop.service'

type ShopDetail = NonNullable<Awaited<ReturnType<typeof shopRepo.findShopById>>>

const fakeTx = {} as unknown as Prisma.TransactionClient
const fakeReq = {
  method: 'PATCH',
  originalUrl: '/api/v1/marketplace/shops/1/status',
  headers: {},
  ip: '127.0.0.1',
} as unknown as Request

function makeShop(overrides: Partial<ShopDetail> = {}): ShopDetail {
  return {
    id: 1,
    ownerId: 10,
    name: 'Sport Gear Q7',
    slug: 'sport-gear-q7',
    commissionRate: new Prisma.Decimal('10.00'),
    allowDelivery: true,
    phoneNumber: '0909123456',
    province: 'TP. Hồ Chí Minh',
    district: 'Quận 7',
    fullAddress: '123 Nguyễn Thị Thập, Quận 7',
    latitude: new Prisma.Decimal('10.7380000'),
    longitude: new Prisma.Decimal('106.7180000'),
    openTime: new Date('1970-01-01T07:00:00.000Z'),
    closeTime: new Date('1970-01-01T22:00:00.000Z'),
    logoUrl: 'https://cdn.example.com/logo.png',
    seoMetadata: {},
    status: ShopStatus.ACTIVE,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    owner: { id: 10, fullName: 'Chủ Shop', avatarUrl: null },
    _count: { products: 5 },
    ...overrides,
  }
}

describe('shop.service', () => {
  describe('listShops', () => {
    it('chỉ lấy shop đủ điều kiện lên sàn cho khách/USER và gắn rating tổng hợp từ Review', async () => {
      const shop1 = makeShop({ id: 1 })
      const shop2 = makeShop({ id: 2, ownerId: 11, slug: 'shop-2' })

      vi.mocked(shopRepo.findShops).mockResolvedValue({
        totalItems: 2,
        items: [shop1, shop2],
      })
      vi.mocked(shopRepo.findShopRatingsByShopIds).mockResolvedValue([
        { shopId: 1, averageRating: 4.8, reviewCount: 15 },
      ])

      const result = await shopService.listShops(
        {
          page: 1,
          limit: 12,
          province: ' TP.   Hồ Chí Minh ',
          district: '  Quận   7 ',
          includeAll: true,
        },
        { userId: 99, role: UserRole.USER },
      )

      expect(shopRepo.findShops).toHaveBeenCalledWith(
        {
          province: 'TP. Hồ Chí Minh',
          district: 'Quận 7',
          allowDelivery: undefined,
          status: undefined,
          onlyMarketplaceEligible: true,
          search: undefined,
        },
        0,
        12,
      )
      expect(result.items[0]).toMatchObject({ id: 1, averageRating: 4.8, reviewCount: 15 })
      expect(result.items[1]).toMatchObject({ id: 2, averageRating: 0, reviewCount: 0 })
    })

    it('cho phép ADMIN xem tất cả shop theo status khi includeAll=true', async () => {
      vi.mocked(shopRepo.findShops).mockResolvedValue({ totalItems: 0, items: [] })

      await shopService.listShops(
        { page: 1, limit: 10, status: ShopStatus.PENDING, includeAll: true },
        { userId: 1, role: UserRole.ADMIN },
      )

      expect(shopRepo.findShops).toHaveBeenCalledWith(
        expect.objectContaining({
          status: ShopStatus.PENDING,
          onlyMarketplaceEligible: false,
        }),
        0,
        10,
      )
      expect(shopRepo.findShopRatingsByShopIds).not.toHaveBeenCalled()
    })
  })

  describe('findNearbyShops', () => {
    it('tính bounding box, giữ đúng thứ tự khoảng cách Haversine và phân trang', async () => {
      const shopA = makeShop({ id: 2 })
      const shopB = makeShop({ id: 1 })

      vi.mocked(shopRepo.findNearbyShopIds).mockResolvedValue([
        { id: 2, distanceMeters: 450.4 },
        { id: 1, distanceMeters: 1850.9 },
        { id: 3, distanceMeters: 3100.0 },
      ])
      vi.mocked(shopRepo.findShopsByIds).mockResolvedValue([shopB, shopA])
      vi.mocked(shopRepo.findShopRatingsByShopIds).mockResolvedValue([
        { shopId: 2, averageRating: 4.5, reviewCount: 4 },
      ])

      const result = await shopService.findNearbyShops({
        lat: 10.7769,
        lng: 106.7009,
        radiusMeters: 5_000,
        page: 1,
        limit: 2,
      })

      expect(shopRepo.findNearbyShopIds).toHaveBeenCalledWith(
        expect.objectContaining({
          lat: 10.7769,
          lng: 106.7009,
          radiusMeters: 5_000,
          minLat: expect.any(Number),
          maxLat: expect.any(Number),
          minLng: expect.any(Number),
          maxLng: expect.any(Number),
        }),
      )
      expect(result.pagination).toEqual({ page: 1, limit: 2, totalItems: 3 })
      expect(result.items.map((s) => s.id)).toEqual([2, 1])
      expect(result.items[0]).toMatchObject({
        id: 2,
        distanceMeters: 450,
        distanceKm: 0.45,
        averageRating: 4.5,
      })
      expect(result.items[1]).toMatchObject({
        id: 1,
        distanceMeters: 1851,
        distanceKm: 1.85,
      })
    })

    it('trả mảng rỗng mà không gọi findShopsByIds khi trang vượt quá kết quả', async () => {
      vi.mocked(shopRepo.findNearbyShopIds).mockResolvedValue([])

      const result = await shopService.findNearbyShops({
        lat: 10.77,
        lng: 106.7,
        radiusMeters: 3_000,
        page: 1,
        limit: 10,
      })

      expect(shopRepo.findShopsByIds).not.toHaveBeenCalled()
      expect(result).toEqual({
        items: [],
        pagination: { page: 1, limit: 10, totalItems: 0 },
      })
    })
  })

  describe('getShopById & getShopBySlug', () => {
    it('ẩn shop đang PENDING/SUSPENDED với người lạ nhưng cho phép chủ sở hữu và ADMIN xem', async () => {
      const pendingShop = makeShop({ id: 5, ownerId: 20, status: ShopStatus.PENDING })
      vi.mocked(shopRepo.findShopById).mockResolvedValue(pendingShop)
      vi.mocked(shopRepo.findShopRatingsByShopIds).mockResolvedValue([])

      await expect(
        shopService.getShopById(5, { userId: 99, role: UserRole.USER }),
      ).rejects.toThrow(NotFoundError)

      const asOwner = await shopService.getShopById(5, {
        userId: 20,
        role: UserRole.PARTNER,
      })
      expect(asOwner.id).toBe(5)

      const asAdmin = await shopService.getShopById(5, {
        userId: 1,
        role: UserRole.ADMIN,
      })
      expect(asAdmin.id).toBe(5)
    })

    it('getShopById ném NotFoundError khi không tồn tại và getMyShop trả về shop kèm rating', async () => {
      vi.mocked(shopRepo.findShopById).mockResolvedValueOnce(null)
      await expect(shopService.getShopById(999)).rejects.toThrow(NotFoundError)

      vi.mocked(shopRepo.findShopByOwnerId).mockResolvedValueOnce(null)
      await expect(shopService.getMyShop(10)).rejects.toThrow(NotFoundError)

      const myShop = makeShop({ id: 2, ownerId: 10 })
      vi.mocked(shopRepo.findShopByOwnerId).mockResolvedValueOnce(myShop)
      vi.mocked(shopRepo.findShopRatingsByShopIds).mockResolvedValueOnce([
        { shopId: 2, averageRating: 4.8, reviewCount: 10 },
      ])
      const res = await shopService.getMyShop(10)
      expect(res.averageRating).toBe(4.8)
      expect(res.reviewCount).toBe(10)
    })

    it('getShopBySlug ẩn shop không ACTIVE với người lạ và cho chủ/ADMIN xem', async () => {
      vi.mocked(shopRepo.findShopBySlug).mockResolvedValueOnce(null)
      await expect(shopService.getShopBySlug('missing')).rejects.toThrow(NotFoundError)

      const suspended = makeShop({ id: 7, ownerId: 20, slug: 'shop-7', status: ShopStatus.SUSPENDED })
      vi.mocked(shopRepo.findShopBySlug).mockResolvedValueOnce(suspended)
      await expect(shopService.getShopBySlug('shop-7')).rejects.toThrow(NotFoundError)

      vi.mocked(shopRepo.findShopBySlug).mockResolvedValueOnce(suspended)
      vi.mocked(shopRepo.findShopRatingsByShopIds).mockResolvedValueOnce([])
      const asOwner = await shopService.getShopBySlug('shop-7', {
        userId: 20,
        role: UserRole.PARTNER,
      })
      expect(asOwner.id).toBe(7)
    })
  })

  describe('createShop', () => {
    const validInput = {
      name: 'Cửa hàng Thể Thao Sài Gòn',
      allowDelivery: true,
      phoneNumber: '0909123456',
      province: 'TP. Hồ Chí Minh',
      district: '  Quận   7 ',
      fullAddress: '123 Nguyễn Văn Linh, Quận 7',
      latitude: 10.738,
      longitude: 106.718,
      openTime: '07:00',
      closeTime: '22:00',
      logoUrl: 'https://cdn.example.com/logo.png',
    }

    it('ném ConflictError nếu đối tác đã sở hữu một cửa hàng', async () => {
      vi.mocked(shopRepo.findShopByOwnerId).mockResolvedValue(makeShop())

      await expect(
        shopService.createShop(validInput, { userId: 10, role: UserRole.PARTNER }),
      ).rejects.toThrow(ConflictError)
    })

    it('chuyển lỗi P2002 ownerId thành ConflictError tiếng Việt và tự retry khi trùng auto-slug', async () => {
      vi.mocked(shopRepo.findShopByOwnerId).mockResolvedValueOnce(null)
      vi.mocked(shopRepo.findShopSlugOwner).mockResolvedValueOnce(null)
      const ownerConflict = new Prisma.PrismaClientKnownRequestError('Unique', {
        code: 'P2002',
        clientVersion: '7.0.0',
        meta: { target: ['ownerId'] },
      })
      vi.mocked(shopRepo.createShop).mockRejectedValueOnce(ownerConflict)

      await expect(
        shopService.createShop(validInput, { userId: 10, role: UserRole.USER }),
      ).rejects.toThrow('Mỗi đối tác chỉ được sở hữu tối đa một cửa hàng')

      vi.mocked(shopRepo.createShop).mockClear()
      vi.mocked(shopRepo.findShopByOwnerId).mockResolvedValueOnce(null)
      vi.mocked(shopRepo.findShopSlugOwner).mockResolvedValueOnce(null)
      const slugConflict = new Prisma.PrismaClientKnownRequestError('Unique', {
        code: 'P2002',
        clientVersion: '7.0.0',
        meta: { target: ['slug'] },
      })
      const created = makeShop({ id: 42, slug: 'cua-hang-the-thao-sai-gon-abcd' })
      vi.mocked(shopRepo.createShop)
        .mockRejectedValueOnce(slugConflict)
        .mockResolvedValueOnce(created)

      const res = await shopService.createShop(validInput, {
        userId: 10,
        role: UserRole.USER,
      })
      expect(res.id).toBe(42)
      expect(shopRepo.createShop).toHaveBeenCalledTimes(2)

      vi.mocked(shopRepo.createShop).mockClear()
      vi.mocked(shopRepo.findShopByOwnerId).mockResolvedValueOnce(null)
      vi.mocked(shopRepo.findShopSlugOwner).mockResolvedValueOnce(null)
      const adapterOwnerConflict = new Prisma.PrismaClientKnownRequestError('Unique', {
        code: 'P2002',
        clientVersion: '7.0.0',
        meta: {
          target: [],
          driverAdapterError: { cause: { constraint: { fields: ['ownerId'] } } },
        },
      })
      vi.mocked(shopRepo.createShop).mockRejectedValueOnce(adapterOwnerConflict)

      await expect(
        shopService.createShop(validInput, { userId: 10, role: UserRole.USER }),
      ).rejects.toThrow('Mỗi đối tác chỉ được sở hữu tối đa một cửa hàng')

      vi.mocked(shopRepo.createShop).mockClear()
      vi.mocked(shopRepo.findShopByOwnerId).mockResolvedValueOnce(null)
      vi.mocked(shopRepo.findShopSlugOwner).mockResolvedValueOnce(null)
      vi.mocked(shopRepo.createShop)
        .mockRejectedValueOnce(slugConflict)
        .mockRejectedValueOnce(adapterOwnerConflict)

      await expect(
        shopService.createShop(validInput, { userId: 10, role: UserRole.USER }),
      ).rejects.toThrow('Mỗi đối tác chỉ được sở hữu tối đa một cửa hàng')
    })

    it('ném BadRequestError nếu tỉnh/thành không nằm trong danh sách 34 tỉnh/thành Việt Nam', async () => {
      vi.mocked(shopRepo.findShopByOwnerId).mockResolvedValue(null)
      vi.mocked(shopRepo.findShopSlugOwner).mockResolvedValue(null)

      await expect(
        shopService.createShop(
          { ...validInput, province: 'Thành phố Không Tồn Tại' },
          { userId: 10, role: UserRole.PARTNER },
        ),
      ).rejects.toThrow(BadRequestError)
    })

    it('ném BadRequestError nếu giờ đóng cửa <= giờ mở cửa', async () => {
      vi.mocked(shopRepo.findShopByOwnerId).mockResolvedValue(null)
      vi.mocked(shopRepo.findShopSlugOwner).mockResolvedValue(null)

      await expect(
        shopService.createShop(
          { ...validInput, openTime: '22:00', closeTime: '08:00' },
          { userId: 10, role: UserRole.PARTNER },
        ),
      ).rejects.toThrow(BadRequestError)
    })

    it('tự nối suffix hex khi auto-slug trùng tên cửa hàng', async () => {
      vi.mocked(shopRepo.findShopByOwnerId).mockResolvedValueOnce(null)
      vi.mocked(shopRepo.findShopSlugOwner).mockResolvedValueOnce({
        id: 99,
        slug: 'cua-hang-the-thao-sai-gon',
      })
      vi.mocked(shopRepo.createShop).mockResolvedValueOnce(makeShop())

      await shopService.createShop(validInput, {
        userId: 10,
        role: UserRole.PARTNER,
      })

      expect(shopRepo.createShop).toHaveBeenLastCalledWith(
        expect.objectContaining({
          slug: expect.stringMatching(/^cua-hang-the-thao-sai-gon-[a-f0-9]{4}$/),
        }),
      )
    })

    it('tạo shop ở trạng thái PENDING cho PARTNER với slug và địa bàn chuẩn hóa', async () => {
      const created = makeShop({ status: ShopStatus.PENDING })
      vi.mocked(shopRepo.findShopByOwnerId).mockResolvedValue(null)
      vi.mocked(shopRepo.findShopSlugOwner).mockResolvedValue(null)
      vi.mocked(shopRepo.createShop).mockResolvedValue(created)

      const result = await shopService.createShop(validInput, {
        userId: 10,
        role: UserRole.PARTNER,
      })

      expect(shopRepo.createShop).toHaveBeenCalledWith(
        expect.objectContaining({
          ownerId: 10,
          slug: 'cua-hang-the-thao-sai-gon',
          commissionRate: 10,
          province: 'TP. Hồ Chí Minh',
          district: 'Quận 7',
          status: ShopStatus.PENDING,
        }),
      )
      expect(result).toEqual(created)
    })
  })

  describe('updateShop, updateShopStatus & updateShopCommission', () => {
    it('ném ConflictError nếu cập nhật sang slug đã thuộc shop khác', async () => {
      vi.mocked(shopRepo.findShopById).mockResolvedValue(makeShop({ id: 1 }))
      vi.mocked(shopRepo.findShopSlugOwner).mockResolvedValue({ id: 2, slug: 'trung-slug' })

      await expect(shopService.updateShop(1, { slug: 'trung-slug' })).rejects.toThrow(
        ConflictError,
      )
    })

    it('updateShop giữ nguyên slug khi chỉ sửa tên và chặn slug rỗng', async () => {
      const existing = makeShop({ id: 1, name: 'Shop Cũ', slug: 'shop-cu' })
      const updated = makeShop({ id: 1, name: 'Shop Mới', slug: 'shop-cu', district: 'Quận 1' })
      vi.mocked(shopRepo.findShopById).mockResolvedValueOnce(existing)
      vi.mocked(shopRepo.updateShop).mockResolvedValueOnce(updated)

      const res = await shopService.updateShop(1, {
        name: 'Shop Mới',
        province: 'TP. Hồ Chí Minh',
        district: '  Quận   1  ',
      })
      expect(shopRepo.updateShop).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          name: 'Shop Mới',
          district: 'Quận 1',
        }),
      )
      expect(shopRepo.updateShop).toHaveBeenCalledWith(
        1,
        expect.not.objectContaining({ slug: expect.anything() }),
      )
      expect(res).toEqual(updated)

      vi.mocked(shopRepo.findShopById).mockResolvedValueOnce(existing)
      await expect(shopService.updateShop(1, { slug: '   ' })).rejects.toThrow(BadRequestError)
    })

    it('duyệt và đình chỉ shop kèm ghi đúng SecurityAuditLog (APPROVE_SHOP / SUSPEND_SHOP)', async () => {
      vi.mocked(prisma.$transaction).mockImplementation(async (cb) =>
        cb(fakeTx),
      )
      vi.mocked(disconnectUserSockets).mockClear()
      vi.mocked(shopRepo.findShopById).mockResolvedValueOnce(
        makeShop({ id: 5, ownerId: 10, status: ShopStatus.PENDING }),
      )
      vi.mocked(shopRepo.updateShop).mockResolvedValueOnce(
        makeShop({ id: 5, ownerId: 10, status: ShopStatus.ACTIVE }),
      )
      vi.mocked(shopRepo.promoteUserToPartnerInTx).mockResolvedValueOnce(1)

      await shopService.updateShopStatus(5, { status: ShopStatus.ACTIVE }, 1, fakeReq)

      expect(shopRepo.findShopById).toHaveBeenCalledWith(5, fakeTx)
      expect(shopRepo.updateShop).toHaveBeenCalledWith(
        5,
        { status: ShopStatus.ACTIVE },
        fakeTx,
      )
      expect(shopRepo.promoteUserToPartnerInTx).toHaveBeenCalledWith(10, fakeTx)
      expect(disconnectUserSockets).toHaveBeenCalledWith(10)
      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.APPROVE_SHOP,
          targetEntity: 'Shop',
          targetId: 5,
          severity: SeverityLevel.INFO,
          userId: 1,
        }),
      )

      vi.mocked(disconnectUserSockets).mockClear()
      vi.mocked(shopRepo.promoteUserToPartnerInTx).mockClear()
      vi.mocked(shopRepo.findShopById).mockResolvedValueOnce(
        makeShop({ id: 5, status: ShopStatus.ACTIVE }),
      )
      vi.mocked(shopRepo.updateShop).mockResolvedValueOnce(
        makeShop({ id: 5, status: ShopStatus.SUSPENDED }),
      )

      await shopService.updateShopStatus(
        5,
        { status: ShopStatus.SUSPENDED, reason: 'Vi phạm quy chế' },
        1,
        fakeReq,
      )

      expect(shopRepo.promoteUserToPartnerInTx).not.toHaveBeenCalled()
      expect(disconnectUserSockets).not.toHaveBeenCalled()
      expect(recordSecurityAuditLog).toHaveBeenLastCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.SUSPEND_SHOP,
          severity: SeverityLevel.WARNING,
        }),
      )
    })

    it('cập nhật commissionRate cho shop tồn tại và ném NotFoundError nếu không tìm thấy', async () => {
      vi.mocked(shopRepo.findShopById).mockResolvedValueOnce(null)
      await expect(shopService.updateShopCommission(999, 12.5)).rejects.toThrow(NotFoundError)

      vi.mocked(shopRepo.findShopById).mockResolvedValueOnce(makeShop({ id: 1 }))
      vi.mocked(shopRepo.updateShop).mockResolvedValueOnce(
        makeShop({ id: 1, commissionRate: new Prisma.Decimal('12.50') }),
      )

      const updated = await shopService.updateShopCommission(1, 12.5)
      expect(shopRepo.updateShop).toHaveBeenCalledWith(1, { commissionRate: 12.5 })
      expect(updated.commissionRate.toString()).toBe('12.5')
    })
  })

  describe('ensurePartnerShopInTx (cross-module hook)', () => {
    const venueParams = {
      ownerId: 10,
      venueName: 'Sân Cầu Lông Phú Mỹ',
      phoneNumber: '0909123456',
      province: 'TP. Hồ Chí Minh',
      district: 'Quận 7',
      fullAddress: '45 Huỳnh Tấn Phát',
      latitude: new Prisma.Decimal('10.735'),
      longitude: new Prisma.Decimal('106.731'),
      openTime: new Date('1970-01-01T06:00:00.000Z'),
      closeTime: new Date('1970-01-01T23:00:00.000Z'),
      logoUrl: 'https://cdn.example.com/venue.jpg',
    }

    it('trả về shop hiện có nếu partner đã có shop mà không tạo mới', async () => {
      const existing = makeShop({ id: 3, ownerId: 10 })
      vi.mocked(shopRepo.findShopByOwnerId).mockResolvedValue(existing)

      const result = await shopService.ensurePartnerShopInTx(fakeTx, venueParams)

      expect(shopRepo.createShop).not.toHaveBeenCalled()
      expect(result).toEqual(existing)
    })

    it('tự tạo shop ngầm (allowDelivery=false, status=PENDING) và tự nối suffix khi slug bị trùng', async () => {
      const created = makeShop({ id: 8, allowDelivery: false })
      vi.mocked(shopRepo.findShopByOwnerId).mockResolvedValue(null)
      vi.mocked(shopRepo.findShopSlugOwner).mockResolvedValue({
        id: 2,
        slug: 'quay-dich-vu-san-cau-long-phu-my',
      })
      vi.mocked(shopRepo.createShop).mockResolvedValue(created)

      const result = await shopService.ensurePartnerShopInTx(fakeTx, venueParams)

      expect(shopRepo.createShop).toHaveBeenCalledWith(
        expect.objectContaining({
          ownerId: 10,
          allowDelivery: false,
          status: ShopStatus.PENDING,
          slug: expect.stringMatching(/^quay-dich-vu-san-cau-long-phu-my-[a-f0-9]{4}$/),
          latitude: 10.735,
          longitude: 106.731,
        }),
        fakeTx,
      )
      expect(result).toEqual(created)
    })
  })
})
