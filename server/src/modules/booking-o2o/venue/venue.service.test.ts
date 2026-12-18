import { describe, it, expect, vi } from 'vitest'
import type { Request } from 'express'
import {
  Prisma,
  SecurityActionType,
  SeverityLevel,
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

vi.mock('@/middlewares/interceptors/audit-log.interceptor', () => ({
  recordSecurityAuditLog: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/modules/marketplace/shop/shop.service', () => ({
  ensurePartnerShopInTx: vi.fn().mockResolvedValue({ id: 99 }),
}))

vi.mock('./venue.repo')

import { prisma } from '@/database/prisma'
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
      }),
    )
    expect(res).toEqual(created)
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
    const mockTx = {
      shop: {
        findFirst: vi.fn().mockResolvedValue(null),
        update: vi.fn(),
      },
    } as unknown as Prisma.TransactionClient
    vi.mocked(prisma.$transaction).mockImplementation(async (cb) => cb(mockTx))

    vi.mocked(venueRepo.findVenueById).mockResolvedValueOnce(
      makeVenueDetail({ id: 5, status: VenueStatus.PENDING }),
    )
    vi.mocked(venueRepo.updateVenueStatus).mockResolvedValueOnce(
      makeVenueDetail({ id: 5, status: VenueStatus.ACTIVE }),
    )

    await venueService.updateVenueStatusByAdmin(
      5,
      { status: VenueStatus.ACTIVE },
      1,
      fakeReq,
    )

    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: SecurityActionType.APPROVE_VENUE,
        targetEntity: 'Venue',
        targetId: 5,
        severity: SeverityLevel.INFO,
        userId: 1,
      }),
    )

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

    expect(recordSecurityAuditLog).toHaveBeenLastCalledWith(
      expect.objectContaining({
        actionType: SecurityActionType.SUSPEND_VENUE,
        severity: SeverityLevel.WARNING,
        details: expect.stringContaining('Thiếu giấy phép'),
      }),
    )
  })
})
