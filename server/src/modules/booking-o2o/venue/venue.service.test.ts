import { describe, it, expect, vi } from 'vitest'
import type { Request } from 'express'
import {
  CourtStatus,
  Prisma,
  ProductBusinessType,
  SecurityActionType,
  SeverityLevel,
  ShopStatus,
  SportType,
  UserRole,
  VenueStatus,
} from '@/generated/prisma/client'
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '@/common/errors'

vi.mock('@/config/env.config', () => ({
  envConfig: {
    NODE_ENV: 'test',
  },
}))

vi.mock('@/database/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}))

vi.mock('@/database/redis', () => ({
  getJson: vi.fn().mockResolvedValue(null),
  setJsonWithTtl: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/middlewares/interceptors/audit-log.interceptor', () => ({
  recordSecurityAuditLog: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/common/websocket', () => ({
  disconnectUserSockets: vi.fn(),
}))

vi.mock('@/modules/marketplace/shop/shop.service', () => ({
  ensurePartnerShopInTx: vi.fn().mockResolvedValue({ id: 99 }),
}))

vi.mock('./venue.repo')

import { prisma } from '@/database/prisma'
import { disconnectUserSockets } from '@/common/websocket'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import { ensurePartnerShopInTx } from '@/modules/marketplace/shop/shop.service'
import * as venueRepo from './venue.repo'
import * as venueService from './venue.service'

type VenueSummary = Awaited<ReturnType<typeof venueRepo.searchVenues>>['items'][number]
type VenueDetail = NonNullable<Awaited<ReturnType<typeof venueRepo.findVenueById>>>

const fakeTx = {} as unknown as Prisma.TransactionClient
const fakeReq = {
  method: 'PATCH',
  originalUrl: '/api/v1/booking-o2o/venues/1',
  headers: {},
  ip: '127.0.0.1',
} as unknown as Request

function makeVenueSummary(overrides: Partial<VenueSummary> = {}): VenueSummary {
  return {
    id: 1,
    ownerId: 10,
    name: 'Sân Cầu Lông Q7',
    slug: 'san-cau-long-q7',
    description: 'Cụm sân cầu lông tiêu chuẩn thi đấu',
    phoneNumber: '0909123456',
    province: 'TP. Hồ Chí Minh',
    district: 'Quận 7',
    fullAddress: '123 Nguyễn Thị Thập, Quận 7',
    latitude: new Prisma.Decimal('10.7380000'),
    longitude: new Prisma.Decimal('106.7180000'),
    openTime: new Date('1970-01-01T06:00:00.000Z'),
    closeTime: new Date('1970-01-01T22:00:00.000Z'),
    amenities: ['Parking', 'Wifi'],
    imageUrls: ['https://cdn.example.com/venue.jpg'],
    commissionRate: new Prisma.Decimal('10.00'),
    averageRating: new Prisma.Decimal('4.80'),
    reviewCount: 12,
    seoMetadata: {},
    status: VenueStatus.ACTIVE,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    owner: { id: 10, fullName: 'Chủ Sân', avatarUrl: null },
    _count: { courts: 4 },
    ...overrides,
  }
}

function makeVenueDetail(overrides: Partial<VenueDetail> = {}): VenueDetail {
  return {
    id: 1,
    ownerId: 10,
    name: 'Sân Cầu Lông Q7',
    slug: 'san-cau-long-q7',
    description: 'Cụm sân cầu lông tiêu chuẩn thi đấu',
    phoneNumber: '0909123456',
    province: 'TP. Hồ Chí Minh',
    district: 'Quận 7',
    fullAddress: '123 Nguyễn Thị Thập, Quận 7',
    latitude: new Prisma.Decimal('10.7380000'),
    longitude: new Prisma.Decimal('106.7180000'),
    openTime: new Date('1970-01-01T06:00:00.000Z'),
    closeTime: new Date('1970-01-01T22:00:00.000Z'),
    amenities: ['Parking', 'Wifi'],
    imageUrls: ['https://cdn.example.com/venue.jpg'],
    commissionRate: new Prisma.Decimal('10.00'),
    averageRating: new Prisma.Decimal('4.80'),
    reviewCount: 12,
    seoMetadata: {},
    status: VenueStatus.ACTIVE,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    owner: { id: 10, fullName: 'Chủ Sân', avatarUrl: null },
    courts: [],
    ...overrides,
  }
}

describe('venue.service - listPublicVenues', () => {
  it('lọc thường chỉ lấy sân ACTIVE với khách và cho ADMIN xem theo status khi includeAll=true', async () => {
    vi.mocked(venueRepo.searchVenues).mockResolvedValueOnce({
      totalItems: 1,
      items: [makeVenueSummary()],
    })

    const publicRes = await venueService.listPublicVenues(
      {
        page: 1,
        limit: 12,
        radiusMeters: 5_000,
        province: ' TP.   Hồ Chí Minh ',
        district: '  Quận   7 ',
        sportType: SportType.BADMINTON,
        includeAll: true,
        status: VenueStatus.PENDING,
      },
      { userId: 99, role: UserRole.USER },
    )

    expect(venueRepo.searchVenues).toHaveBeenCalledWith(
      {
        province: 'TP. Hồ Chí Minh',
        district: 'Quận 7',
        sportType: SportType.BADMINTON,
        search: undefined,
        status: undefined,
        onlyActive: true,
      },
      0,
      12,
    )
    expect(publicRes.items).toHaveLength(1)

    vi.mocked(venueRepo.searchVenues).mockResolvedValueOnce({
      totalItems: 0,
      items: [],
    })

    await venueService.listPublicVenues(
      {
        page: 1,
        limit: 12,
        radiusMeters: 5_000,
        includeAll: true,
        status: VenueStatus.PENDING,
      },
      { userId: 1, role: UserRole.ADMIN },
    )

    expect(venueRepo.searchVenues).toHaveBeenLastCalledWith(
      expect.objectContaining({
        status: VenueStatus.PENDING,
        onlyActive: false,
      }),
      0,
      12,
    )
  })

  it('tìm theo bán kính GPS: tính bounding box, giữ thứ tự khoảng cách và bỏ qua findVenuesByIds nếu trang rỗng', async () => {
    vi.mocked(venueRepo.searchVenuesNearby).mockResolvedValueOnce([
      { id: 2, distanceMeters: 450.4 },
      { id: 1, distanceMeters: 1850.9 },
      { id: 3, distanceMeters: 3100.0 },
    ])
    vi.mocked(venueRepo.findVenuesByIds).mockResolvedValueOnce([
      makeVenueSummary({ id: 1 }),
      makeVenueSummary({ id: 2 }),
    ])

    const res = await venueService.listPublicVenues({
      lat: 10.7769,
      lng: 106.7009,
      radiusMeters: 5_000,
      page: 1,
      limit: 2,
    })

    expect(venueRepo.searchVenuesNearby).toHaveBeenCalledWith(
      expect.objectContaining({
        lat: 10.7769,
        lng: 106.7009,
        minLat: expect.any(Number),
        maxLat: expect.any(Number),
        minLng: expect.any(Number),
        maxLng: expect.any(Number),
        radiusMeters: 5_000,
      }),
    )
    expect(res.items.map((v) => v.id)).toEqual([2, 1])
    expect(res.items[0]).toMatchObject({ distanceMeters: 450, distanceKm: 0.45 })
    expect(res.pagination).toEqual({ page: 1, limit: 2, totalItems: 3 })

    vi.mocked(venueRepo.searchVenuesNearby).mockResolvedValueOnce([])
    const emptyRes = await venueService.listPublicVenues({
      lat: 10.7769,
      lng: 106.7009,
      radiusMeters: 5_000,
      page: 1,
      limit: 12,
    })
    expect(venueRepo.findVenuesByIds).toHaveBeenCalledTimes(1)
    expect(emptyRes.items).toEqual([])
  })
})

describe('venue.service - getVenueBySlug & listMyVenues', () => {
  it('ẩn sân chưa ACTIVE với khách nhưng cho chủ sân và ADMIN xem', async () => {
    vi.mocked(venueRepo.findVenueBySlug).mockResolvedValueOnce(null)
    await expect(venueService.getVenueBySlug('missing')).rejects.toThrow(NotFoundError)

    const pending = makeVenueDetail({ id: 5, ownerId: 10, status: VenueStatus.PENDING })
    vi.mocked(venueRepo.findVenueBySlug).mockResolvedValueOnce(pending)
    await expect(
      venueService.getVenueBySlug('san-5', { userId: 99, role: UserRole.USER }),
    ).rejects.toThrow(NotFoundError)

    vi.mocked(venueRepo.findVenueBySlug).mockResolvedValueOnce(pending)
    const asOwner = await venueService.getVenueBySlug('san-5', {
      userId: 10,
      role: UserRole.PARTNER,
    })
    expect(asOwner.id).toBe(5)

    vi.mocked(venueRepo.findVenueBySlug).mockResolvedValueOnce(pending)
    const asAdmin = await venueService.getVenueBySlug('san-5', {
      userId: 1,
      role: UserRole.ADMIN,
    })
    expect(asAdmin.id).toBe(5)
  })

  it('listMyVenues phân trang đúng theo ownerId', async () => {
    vi.mocked(venueRepo.findVenuesByOwner).mockResolvedValueOnce({
      totalItems: 1,
      items: [makeVenueSummary()],
    })

    const res = await venueService.listMyVenues(10, {
      page: 1,
      limit: 12,
      status: VenueStatus.ACTIVE,
    })

    expect(venueRepo.findVenuesByOwner).toHaveBeenCalledWith(
      10,
      { status: VenueStatus.ACTIVE },
      0,
      12,
    )
    expect(res.items).toHaveLength(1)
  })
})

describe('venue.service - createVenue', () => {
  const validInput = {
    name: 'Sân Cầu Lông Phú Mỹ',
    description: 'Cụm sân cầu lông thảm PVC cao cấp',
    phoneNumber: '0909123456',
    province: 'TP. Hồ Chí Minh',
    district: '  Quận   7 ',
    fullAddress: '45 Huỳnh Tấn Phát, Quận 7',
    latitude: 10.735,
    longitude: 106.731,
    openTime: '06:00',
    closeTime: '22:00',
    amenities: ['Parking'],
    imageUrls: ['https://cdn.example.com/venue.jpg'],
    enableServiceCounter: false,
  }

  it('ném BadRequestError khi tỉnh không hợp lệ hoặc closeTime <= openTime', async () => {
    await expect(
      venueService.createVenue(
        { ...validInput, province: 'Tỉnh Không Tồn Tại' },
        { userId: 10, role: UserRole.PARTNER },
      ),
    ).rejects.toThrow(BadRequestError)

    await expect(
      venueService.createVenue(
        { ...validInput, openTime: '22:00', closeTime: '06:00' },
        { userId: 10, role: UserRole.PARTNER },
      ),
    ).rejects.toThrow(BadRequestError)

    await expect(
      venueService.createVenue(
        { ...validInput, slug: 'khu-vuc' },
        { userId: 10, role: UserRole.PARTNER },
      ),
    ).rejects.toThrow(BadRequestError)
  })

  it('chặn updateVenue sang reserved slug khu-vuc', async () => {
    vi.mocked(venueRepo.findVenueById).mockResolvedValueOnce(
      makeVenueDetail({ id: 1, ownerId: 10, status: VenueStatus.ACTIVE }),
    )
    await expect(
      venueService.updateVenue(
        1,
        { slug: 'khu-vuc' },
        { userId: 10, role: UserRole.PARTNER },
      ),
    ).rejects.toThrow(BadRequestError)
  })

  it('tự nối suffix hex khi auto-slug bị trùng và ném ConflictError nếu custom slug trùng', async () => {
    vi.mocked(venueRepo.findSlugOwner).mockResolvedValueOnce({
      id: 2,
      slug: 'san-cau-long-phu-my',
    })
    vi.mocked(venueRepo.createVenue).mockResolvedValueOnce(makeVenueDetail())

    await venueService.createVenue(validInput, { userId: 10, role: UserRole.PARTNER })

    expect(venueRepo.createVenue).toHaveBeenCalledWith(
      expect.objectContaining({
        status: VenueStatus.PENDING,
        district: 'Quận 7',
        slug: expect.stringMatching(/^san-cau-long-phu-my-[a-f0-9]{4}$/),
      }),
    )
    expect(ensurePartnerShopInTx).not.toHaveBeenCalled()

    vi.mocked(venueRepo.findSlugOwner).mockResolvedValueOnce({
      id: 2,
      slug: 'custom-slug',
    })
    await expect(
      venueService.createVenue(
        { ...validInput, slug: 'custom-slug' },
        { userId: 10, role: UserRole.PARTNER },
      ),
    ).rejects.toThrow(ConflictError)
  })

  it('gọi ensurePartnerShopInTx trong transaction khi enableServiceCounter=true', async () => {
    const created = makeVenueDetail({ id: 7, ownerId: 10 })
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) =>
      cb(fakeTx),
    )
    vi.mocked(venueRepo.findSlugOwner).mockResolvedValueOnce(null)
    vi.mocked(venueRepo.createVenue).mockResolvedValueOnce(created)

    const res = await venueService.createVenue(
      { ...validInput, enableServiceCounter: true },
      { userId: 10, role: UserRole.PARTNER },
    )

    expect(ensurePartnerShopInTx).toHaveBeenCalledWith(
      fakeTx,
      expect.objectContaining({
        ownerId: 10,
        venueName: created.name,
        logoUrl: 'https://cdn.example.com/venue.jpg',
        initialStatus: ShopStatus.PENDING,
      }),
    )
    expect(res).toEqual(created)
  })

  it('chặn USER tạo hồ sơ cụm sân thứ hai khi đang có hồ sơ PENDING', async () => {
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(venueRepo.lockUserRowInTx).mockResolvedValueOnce(undefined)
    vi.mocked(venueRepo.countPendingVenuesByOwnerInTx).mockResolvedValueOnce(1)

    await expect(
      venueService.createVenue(validInput, { userId: 25, role: UserRole.USER }),
    ).rejects.toThrow(ConflictError)
    expect(venueRepo.lockUserRowInTx).toHaveBeenCalledWith(25, fakeTx)
    expect(venueRepo.countPendingVenuesByOwnerInTx).toHaveBeenCalledWith(25, fakeTx)
  })

  it('ADMIN tạo cụm sân kèm enableServiceCounter=true sẽ truyền initialStatus=ShopStatus.ACTIVE', async () => {
    const created = makeVenueDetail({ id: 8, ownerId: 1, status: VenueStatus.ACTIVE })
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(venueRepo.findSlugOwner).mockResolvedValueOnce(null)
    vi.mocked(venueRepo.createVenue).mockResolvedValueOnce(created)

    await venueService.createVenue(
      { ...validInput, enableServiceCounter: true },
      { userId: 1, role: UserRole.ADMIN },
    )

    expect(ensurePartnerShopInTx).toHaveBeenCalledWith(
      fakeTx,
      expect.objectContaining({
        ownerId: 1,
        initialStatus: ShopStatus.ACTIVE,
      }),
    )
  })

  it('ADMIN tạo cụm sân tự động đặt trạng thái VenueStatus.ACTIVE', async () => {
    vi.mocked(venueRepo.findSlugOwner).mockResolvedValueOnce(null)
    vi.mocked(venueRepo.createVenue).mockResolvedValueOnce(
      makeVenueDetail({ status: VenueStatus.ACTIVE }),
    )
    await venueService.createVenue(validInput, { userId: 1, role: UserRole.ADMIN })
    expect(venueRepo.createVenue).toHaveBeenCalledWith(
      expect.objectContaining({ status: VenueStatus.ACTIVE }),
    )
  })
})

describe('venue.service - updateVenue & updateVenueStatusByAdmin', () => {
  it('chặn Partner không sở hữu sân kèm ghi SecurityAuditLog ABAC_DENIED', async () => {
    vi.mocked(venueRepo.findVenueById).mockResolvedValueOnce(
      makeVenueDetail({ id: 1, ownerId: 10 }),
    )

    await expect(
      venueService.updateVenue(
        1,
        { name: 'Tên mới' },
        { userId: 99, role: UserRole.PARTNER },
        fakeReq,
      ),
    ).rejects.toThrow(ForbiddenError)

    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'Venue',
        targetId: 1,
        severity: SeverityLevel.WARNING,
        userId: 99,
      }),
    )
  })

  it('cho phép chủ sân cập nhật sân ACTIVE mà không reset status (D7) và chặn trùng slug', async () => {
    vi.mocked(venueRepo.findVenueById).mockResolvedValueOnce(
      makeVenueDetail({ id: 1, ownerId: 10, slug: 'san-cu' }),
    )
    vi.mocked(venueRepo.findSlugOwner).mockResolvedValueOnce({ id: 2, slug: 'san-trung' })

    await expect(
      venueService.updateVenue(
        1,
        { slug: 'san-trung' },
        { userId: 10, role: UserRole.PARTNER },
        fakeReq,
      ),
    ).rejects.toThrow(ConflictError)

    vi.mocked(venueRepo.findVenueById).mockResolvedValueOnce(
      makeVenueDetail({ id: 1, ownerId: 10, status: VenueStatus.ACTIVE }),
    )
    const updated = makeVenueDetail({ id: 1, name: 'Sân Mới', status: VenueStatus.ACTIVE })
    vi.mocked(venueRepo.updateVenue).mockResolvedValueOnce(updated)

    const res = await venueService.updateVenue(
      1,
      { name: 'Sân Mới' },
      { userId: 10, role: UserRole.PARTNER },
      fakeReq,
    )

    expect(venueRepo.updateVenue).toHaveBeenCalledWith(1, { name: 'Sân Mới' })
    expect(res.status).toBe(VenueStatus.ACTIVE)
  })

  it('Admin duyệt (APPROVE_VENUE) và tạm ngưng/từ chối (SUSPEND_VENUE) ghi đúng audit log', async () => {
    vi.mocked(prisma.$transaction).mockImplementation(async (cb) => cb(fakeTx))
    vi.mocked(disconnectUserSockets).mockClear()

    vi.mocked(venueRepo.findVenueById).mockResolvedValueOnce(
      makeVenueDetail({ id: 5, status: VenueStatus.PENDING }),
    )
    vi.mocked(venueRepo.updateVenueStatus).mockResolvedValueOnce(
      makeVenueDetail({ id: 5, status: VenueStatus.ACTIVE }),
    )
    vi.mocked(venueRepo.promoteUserToPartnerInTx).mockResolvedValueOnce(1)
    vi.mocked(venueRepo.findPendingCounterShopByOwner).mockResolvedValueOnce({ id: 77 })
    vi.mocked(venueRepo.activateShopInTx).mockResolvedValueOnce({ id: 77 } as never)

    await venueService.updateVenueStatusByAdmin(
      5,
      { status: VenueStatus.ACTIVE },
      1,
      fakeReq,
    )

    expect(venueRepo.findVenueById).toHaveBeenCalledWith(5, fakeTx)
    expect(venueRepo.promoteUserToPartnerInTx).toHaveBeenCalledWith(10, fakeTx)
    expect(venueRepo.findPendingCounterShopByOwner).toHaveBeenCalledWith(
      10,
      fakeTx,
      'Sân Cầu Lông Q7',
    )
    expect(venueRepo.activateShopInTx).toHaveBeenCalledWith(77, fakeTx)
    expect(disconnectUserSockets).toHaveBeenCalledWith(10)
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: SecurityActionType.APPROVE_VENUE,
        targetEntity: 'Venue',
        targetId: 5,
        severity: SeverityLevel.INFO,
        userId: 1,
      }),
    )
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: SecurityActionType.APPROVE_SHOP,
        targetEntity: 'Shop',
        targetId: 77,
        severity: SeverityLevel.INFO,
        userId: 1,
      }),
    )

    vi.mocked(disconnectUserSockets).mockClear()
    vi.mocked(venueRepo.findVenueById).mockResolvedValueOnce(
      makeVenueDetail({ id: 5, status: VenueStatus.ACTIVE }),
    )
    vi.mocked(venueRepo.updateVenueStatus).mockResolvedValueOnce(
      makeVenueDetail({ id: 5, status: VenueStatus.REJECTED }),
    )

    await venueService.updateVenueStatusByAdmin(
      5,
      { status: VenueStatus.REJECTED, reason: 'Thiếu giấy phép' },
      1,
      fakeReq,
    )

    expect(disconnectUserSockets).not.toHaveBeenCalled()
    expect(recordSecurityAuditLog).toHaveBeenLastCalledWith(
      expect.objectContaining({
        actionType: SecurityActionType.SUSPEND_VENUE,
        severity: SeverityLevel.WARNING,
        details: expect.stringContaining('Thiếu giấy phép'),
      }),
    )
  })

  it('đồng bộ tên counter shop khi đổi tên Venue PENDING và không disconnect socket nếu promotedCount=0', async () => {
    vi.mocked(prisma.$transaction).mockImplementation(async (cb) => cb(fakeTx))
    vi.mocked(disconnectUserSockets).mockClear()

    vi.mocked(venueRepo.findVenueById).mockResolvedValueOnce(
      makeVenueDetail({ id: 6, ownerId: 10, name: 'Sân Cũ', status: VenueStatus.PENDING }),
    )
    vi.mocked(venueRepo.updateVenue).mockResolvedValueOnce(
      makeVenueDetail({ id: 6, ownerId: 10, name: 'Sân Mới', status: VenueStatus.PENDING }),
    )
    vi.mocked(venueRepo.findPendingCounterShopByOwner).mockResolvedValueOnce({ id: 88 })
    vi.mocked(venueRepo.renameShopInTx).mockResolvedValueOnce({ id: 88 } as never)

    await venueService.updateVenue(
      6,
      { name: 'Sân Mới' },
      { userId: 10, role: UserRole.PARTNER },
      fakeReq,
    )

    expect(venueRepo.findPendingCounterShopByOwner).toHaveBeenCalledWith(
      10,
      fakeTx,
      'Sân Cũ',
    )
    expect(venueRepo.renameShopInTx).toHaveBeenCalledWith(
      88,
      'Quầy dịch vụ Sân Mới',
      fakeTx,
    )

    vi.mocked(venueRepo.findVenueById).mockResolvedValueOnce(
      makeVenueDetail({ id: 6, ownerId: 10, name: 'Sân Mới', status: VenueStatus.PENDING }),
    )
    vi.mocked(venueRepo.updateVenueStatus).mockResolvedValueOnce(
      makeVenueDetail({ id: 6, ownerId: 10, name: 'Sân Mới', status: VenueStatus.ACTIVE }),
    )
    vi.mocked(venueRepo.promoteUserToPartnerInTx).mockResolvedValueOnce(0)
    vi.mocked(venueRepo.findPendingCounterShopByOwner).mockResolvedValueOnce(null)

    await venueService.updateVenueStatusByAdmin(
      6,
      { status: VenueStatus.ACTIVE },
      1,
      fakeReq,
    )

    expect(disconnectUserSockets).not.toHaveBeenCalled()
  })
})

describe('venue.service - map endpoints (100% Prisma)', () => {
  it('getMapMeta trả đủ tổng toàn quốc, tổng theo tỉnh và sắp xếp tỉnh/môn giảm dần', async () => {
    vi.mocked(venueRepo.findMapMetaCounts).mockResolvedValueOnce({
      totalActiveVenues: 6,
      totalNationwide: 15,
      totalInSelectedProvince: 10,
      provinceRows: [
        { province: 'TP. Hồ Chí Minh', count: 7 },
        { province: 'Bình Dương', count: 2 },
        { province: 'Bà Rịa - Vũng Tàu', count: 1 },
        { province: 'TP. Hà Nội', count: 5 },
      ],
      sportRows: [
        { sportType: SportType.PICKLEBALL, count: 6 },
        { sportType: SportType.FOOTBALL, count: 4 },
      ],
    })

    const res = await venueService.getMapMeta({
      province: '  TP.   Hồ Chí Minh ',
      sportType: SportType.PICKLEBALL,
    })

    expect(venueRepo.findMapMetaCounts).toHaveBeenCalledWith({
      province: 'TP. Hồ Chí Minh',
      sportType: SportType.PICKLEBALL,
    })
    expect(res.totalActiveVenues).toBe(6)
    expect(res.totalNationwide).toBe(15)
    expect(res.totalInSelectedProvince).toBe(10)
    expect(res.provinces[0]).toMatchObject({
      name: 'TP. Hồ Chí Minh',
      venueCount: 10,
    })
    expect(res.sports[0]).toEqual({
      sportType: SportType.PICKLEBALL,
      venueCount: 6,
    })
  })

  it('listMapVenuePins lọc chính xác bán kính Haversine, tính courtCount/minPrice theo sportType, phân trang và giữ total thật', async () => {
    const now = new Date('2026-12-18T03:00:00.000Z') // 10:00 sáng VN

    vi.mocked(venueRepo.findMapVenuePinCandidates).mockResolvedValueOnce([
      {
        id: 1,
        name: 'Sân 1',
        slug: 'san-1',
        latitude: new Prisma.Decimal('10.7810000'),
        longitude: new Prisma.Decimal('106.7300000'),
        openTime: new Date('1970-01-01T06:00:00.000Z'),
        closeTime: new Date('1970-01-01T22:00:00.000Z'),
        amenities: ['Parking', 'Wifi'],
        averageRating: new Prisma.Decimal('4.60'),
        reviewCount: 10,
        _count: { courts: 2 },
        courts: [
          {
            name: 'Sân 5A',
            surfaceType: 'Cỏ nhân tạo',
            sportType: SportType.FOOTBALL,
            basePricePerHour: 300_000n,
          },
          {
            name: 'Sân Cầu lông 1',
            surfaceType: 'Thảm PVC',
            sportType: SportType.BADMINTON,
            basePricePerHour: 90_000n,
          },
        ],
      },
      {
        id: 2,
        name: 'Sân 2',
        slug: 'san-2',
        latitude: new Prisma.Decimal('10.8040000'),
        longitude: new Prisma.Decimal('106.7300000'),
        openTime: new Date('1970-01-01T06:00:00.000Z'),
        closeTime: new Date('1970-01-01T22:00:00.000Z'),
        amenities: ['Parking', 'Đèn LED'],
        averageRating: new Prisma.Decimal('4.90'),
        reviewCount: 25,
        _count: { courts: 1 },
        courts: [
          {
            name: 'Sân 7A',
            surfaceType: 'Cỏ nhân tạo',
            sportType: SportType.FOOTBALL,
            basePricePerHour: 250_000n,
          },
          {
            name: 'Sân 5B',
            surfaceType: 'Cỏ nhân tạo',
            sportType: SportType.FOOTBALL,
            basePricePerHour: 200_000n,
          },
        ],
      },
      {
        id: 3,
        name: 'Sân 3',
        slug: 'san-3',
        latitude: new Prisma.Decimal('10.9000000'),
        longitude: new Prisma.Decimal('106.8000000'),
        openTime: new Date('1970-01-01T06:00:00.000Z'),
        closeTime: new Date('1970-01-01T22:00:00.000Z'),
        amenities: [],
        averageRating: new Prisma.Decimal('5.00'),
        reviewCount: 5,
        _count: { courts: 1 },
        courts: [
          {
            name: 'Sân 5C',
            surfaceType: 'Cỏ nhân tạo',
            sportType: SportType.FOOTBALL,
            basePricePerHour: 150_000n,
          },
        ],
      },
    ])

    vi.mocked(venueRepo.findMapVenuesByIds).mockResolvedValueOnce([
      {
        id: 2,
        name: 'Sân Bóng Thảo Điền',
        slug: 'san-bong-thao-dien',
        phoneNumber: '0909333444',
        province: 'TP. Hồ Chí Minh',
        district: 'TP. Thủ Đức',
        fullAddress: '20 Thảo Điền',
        latitude: new Prisma.Decimal('10.8040000'),
        longitude: new Prisma.Decimal('106.7300000'),
        openTime: new Date('1970-01-01T06:00:00.000Z'),
        closeTime: new Date('1970-01-01T22:00:00.000Z'),
        imageUrls: ['https://cdn.example.com/v2.jpg'],
        averageRating: new Prisma.Decimal('4.90'),
        reviewCount: 25,
        _count: { venueProducts: 4 },
      },
    ])

    const res = await venueService.listMapVenuePins(
      {
        lat: 10.8,
        lng: 106.73,
        radiusMeters: 5_000,
        sportType: SportType.FOOTBALL,
        page: 1,
        limit: 1,
      },
      now,
    )

    expect(res.total).toBe(2)
    expect(res.totalPages).toBe(2)
    expect(res.sortBy).toBe('distance')
    expect(res.items).toHaveLength(1)
    expect(res.items[0]).toMatchObject({
      id: 2,
      courtCount: 2,
      minPricePerHour: 200_000n,
      venueProductCount: 4,
      isOpenNow: true,
    })
  })

  it('listMapVenuePins trả rỗng ngay mà không truy vấn DB nếu viewport và bán kính GPS không giao nhau', async () => {
    const candidateSpy = vi.mocked(venueRepo.findMapVenuePinCandidates)
    candidateSpy.mockClear()

    const res = await venueService.listMapVenuePins({
      swLat: 20.0,
      swLng: 105.0,
      neLat: 21.5,
      neLng: 106.0,
      lat: 10.77,
      lng: 106.7,
      radiusMeters: 5_000,
      page: 1,
      limit: 50,
    })

    expect(res.total).toBe(0)
    expect(res.items).toEqual([])
    expect(candidateSpy).not.toHaveBeenCalled()
  })

  it('listMapVenuePins hỗ trợ province dạng slug và lọc surfaceType + amenities không phân biệt hoa thường', async () => {
    const now = new Date('2026-12-18T03:00:00.000Z')
    vi.mocked(venueRepo.findMapVenuePinCandidates).mockResolvedValueOnce([
      {
        id: 10,
        name: 'Sân 10',
        slug: 'san-10',
        latitude: new Prisma.Decimal('10.7700000'),
        longitude: new Prisma.Decimal('106.7000000'),
        openTime: new Date('1970-01-01T06:00:00.000Z'),
        closeTime: new Date('1970-01-01T22:00:00.000Z'),
        amenities: ['Parking', 'Đèn LED', 'Wifi'],
        averageRating: new Prisma.Decimal('4.70'),
        reviewCount: 8,
        _count: { courts: 2 },
        courts: [
          {
            name: 'Sân 7A',
            surfaceType: 'Cỏ nhân tạo',
            sportType: SportType.FOOTBALL,
            basePricePerHour: 350_000n,
          },
          {
            name: 'Sân 5A',
            surfaceType: 'Cỏ nhân tạo',
            sportType: SportType.FOOTBALL,
            basePricePerHour: 220_000n,
          },
        ],
      },
      {
        id: 11,
        name: 'Sân 11',
        slug: 'san-11',
        latitude: new Prisma.Decimal('10.7710000'),
        longitude: new Prisma.Decimal('106.7010000'),
        openTime: new Date('1970-01-01T06:00:00.000Z'),
        closeTime: new Date('1970-01-01T22:00:00.000Z'),
        amenities: ['Parking'],
        averageRating: new Prisma.Decimal('4.50'),
        reviewCount: 3,
        _count: { courts: 1 },
        courts: [
          {
            name: 'Sân 7B',
            surfaceType: 'Cỏ nhân tạo',
            sportType: SportType.FOOTBALL,
            basePricePerHour: 320_000n,
          },
        ],
      },
    ])
    vi.mocked(venueRepo.findMapVenuesByIds).mockResolvedValueOnce([
      {
        id: 10,
        name: 'Sân Bóng Q1',
        slug: 'san-bong-q1',
        phoneNumber: '0909000111',
        province: 'TP. Hồ Chí Minh',
        district: 'Quận 1',
        fullAddress: '1 Nguyễn Du',
        latitude: new Prisma.Decimal('10.7700000'),
        longitude: new Prisma.Decimal('106.7000000'),
        openTime: new Date('1970-01-01T06:00:00.000Z'),
        closeTime: new Date('1970-01-01T22:00:00.000Z'),
        imageUrls: [],
        averageRating: new Prisma.Decimal('4.70'),
        reviewCount: 8,
        _count: { venueProducts: 2 },
      },
    ])

    const res = await venueService.listMapVenuePins(
      {
        province: 'ho-chi-minh',
        sportType: SportType.FOOTBALL,
        surfaceType: 'Sân 7',
        amenities: ['wifi', 'đèn led'],
        page: 1,
        limit: 50,
      },
      now,
    )

    expect(venueRepo.findMapVenuePinCandidates).toHaveBeenCalledWith(
      expect.objectContaining({
        province: 'TP. Hồ Chí Minh',
        surfaceType: 'Sân 7',
      }),
    )
    expect(res.total).toBe(1)
    expect(res.items[0]).toMatchObject({
      id: 10,
      courtCount: 1,
      totalCourtCount: 2,
      minPricePerHour: 350_000n,
    })
  })

  it('getMapVenueDetail trả về GPS, link Google Maps và sản phẩm VenueProduct của cụm sân', async () => {
    vi.mocked(venueRepo.findMapVenueDetailById).mockResolvedValueOnce(null)
    await expect(venueService.getMapVenueDetail(404, {})).rejects.toThrow(
      NotFoundError,
    )

    const now = new Date('2026-12-18T03:00:00.000Z')
    vi.mocked(venueRepo.findMapVenueDetailById).mockResolvedValueOnce({
      id: 1,
      ownerId: 10,
      name: 'Sân Cầu Lông Q7',
      slug: 'san-cau-long-q7',
      description: 'Cụm sân thảm PVC cao cấp',
      phoneNumber: '0909123456',
      province: 'TP. Hồ Chí Minh',
      district: 'Quận 7',
      fullAddress: '123 Nguyễn Thị Thập',
      latitude: new Prisma.Decimal('10.7380000'),
      longitude: new Prisma.Decimal('106.7180000'),
      openTime: new Date('1970-01-01T06:00:00.000Z'),
      closeTime: new Date('1970-01-01T22:00:00.000Z'),
      amenities: ['Parking', 'Wifi'],
      imageUrls: ['https://cdn.example.com/venue.jpg'],
      commissionRate: new Prisma.Decimal('10.00'),
      averageRating: new Prisma.Decimal('4.80'),
      reviewCount: 12,
      seoMetadata: {},
      status: VenueStatus.ACTIVE,
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
      owner: { id: 10, fullName: 'Chủ Sân', avatarUrl: null },
      courts: [
        {
          id: 101,
          venueId: 1,
          sportType: SportType.BADMINTON,
          name: 'Sân 1',
          surfaceType: 'Thảm PVC',
          isIndoor: true,
          basePricePerHour: 100_000n,
          pricingRules: [],
          status: CourtStatus.AVAILABLE,
        },
      ],
      venueProducts: [
        {
          id: 50,
          venueId: 1,
          productId: 200,
          venueStockQty: 10,
          rentalStockQty: 4,
          venueSalePrice: 320_000n,
          rentalPricePerSlot: 40_000n,
          isAvailable: true,
          product: {
            id: 200,
            shopId: 5,
            brandName: 'Yonex',
            sportType: SportType.BADMINTON,
            name: 'Vợt Yonex Astrox',
            slug: 'vot-yonex-astrox',
            specs: '4U/G5',
            businessType: ProductBusinessType.BOTH,
            salePrice: 350_000n,
            thumbnailUrl: 'https://cdn.example.com/vot.jpg',
            averageRating: new Prisma.Decimal('4.90'),
            reviewCount: 6,
            category: {
              id: 2,
              name: 'Vợt cầu lông',
              slug: 'vot-cau-long',
              iconUrl: null,
            },
            shop: { id: 5, name: 'Quầy dịch vụ Q7', slug: 'quay-dich-vu-q7' },
          },
        },
      ],
    })

    const detail = await venueService.getMapVenueDetail(
      1,
      { lat: 10.74, lng: 106.72 },
      now,
    )

    expect(detail.googleMapsUrl).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=10.738,106.718',
    )
    expect(detail.distanceKm).toBeGreaterThan(0)
    expect(detail.products[0]).toMatchObject({
      venueProductId: 50,
      shopId: 5,
      effectiveSalePrice: 320_000n,
      rentalPricePerSlot: 40_000n,
      canBuyAtVenue: true,
      canRentAtVenue: true,
    })
    expect(detail.productSummary).toEqual({
      total: 1,
      buyableCount: 1,
      rentableCount: 1,
    })
  })

  it('getMapVenueClusters gom cụm sân gần nhau khi zoom nhỏ và bung thành pin khi zoom >= 14', async () => {
    const now = new Date('2026-12-18T03:00:00.000Z')
    const mockCandidates = [
      {
        id: 1,
        name: 'Sân HCM 1',
        slug: 'san-hcm-1',
        latitude: new Prisma.Decimal('10.7700000'),
        longitude: new Prisma.Decimal('106.7000000'),
        openTime: new Date('1970-01-01T06:00:00.000Z'),
        closeTime: new Date('1970-01-01T22:00:00.000Z'),
        amenities: [],
        averageRating: new Prisma.Decimal('4.80'),
        reviewCount: 5,
        _count: { courts: 1 },
        courts: [
          {
            name: 'Sân 5A',
            surfaceType: 'Cỏ nhân tạo',
            sportType: SportType.FOOTBALL,
            basePricePerHour: 250_000n,
          },
        ],
      },
      {
        id: 2,
        name: 'Sân HCM 2',
        slug: 'san-hcm-2',
        latitude: new Prisma.Decimal('10.7800000'),
        longitude: new Prisma.Decimal('106.7100000'),
        openTime: new Date('1970-01-01T06:00:00.000Z'),
        closeTime: new Date('1970-01-01T22:00:00.000Z'),
        amenities: [],
        averageRating: new Prisma.Decimal('4.50'),
        reviewCount: 3,
        _count: { courts: 1 },
        courts: [
          {
            name: 'Sân 7A',
            surfaceType: 'Cỏ nhân tạo',
            sportType: SportType.FOOTBALL,
            basePricePerHour: 350_000n,
          },
        ],
      },
    ]

    vi.mocked(venueRepo.findMapVenuePinCandidates).mockResolvedValueOnce(
      mockCandidates,
    )
    const zoomedOut = await venueService.getMapVenueClusters({ zoom: 6 }, now)
    expect(zoomedOut.totalVenues).toBe(2)
    expect(zoomedOut.nodes).toHaveLength(1)
    expect(zoomedOut.nodes[0]).toMatchObject({
      kind: 'cluster',
      count: 2,
      totalCourts: 2,
    })

    vi.mocked(venueRepo.findMapVenuePinCandidates).mockResolvedValueOnce(
      mockCandidates,
    )
    const zoomedIn = await venueService.getMapVenueClusters({ zoom: 14 }, now)
    expect(zoomedIn.nodes).toHaveLength(2)
    expect(zoomedIn.nodes[0]).toMatchObject({
      kind: 'venue',
      venueId: 1,
      courtCount: 1,
    })
  })

  it('estimateLocationByIp trả về fallback TP. HCM khi IP là localhost/private', async () => {
    const localReq = {
      headers: {},
      ip: '127.0.0.1',
    } as unknown as Request
    const loc = await venueService.estimateLocationByIp(localReq)
    expect(loc.isFallback).toBe(true)
    expect(loc.province).toBe('TP. Hồ Chí Minh')
  })
})
