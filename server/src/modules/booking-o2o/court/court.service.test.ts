import { describe, it, expect, vi } from 'vitest'
import type { Request } from 'express'
import {
  BookingStatus,
  CourtStatus,
  SecurityActionType,
  SeverityLevel,
  SportType,
  TimeSlotCategory,
  UserRole,
  VenueStatus,
} from '@/generated/prisma/client'
import { BadRequestError, ForbiddenError, NotFoundError } from '@/common/errors'

vi.mock('@/config/env.config', () => ({
  envConfig: {
    NODE_ENV: 'test',
  },
}))

vi.mock('@/middlewares/interceptors/audit-log.interceptor', () => ({
  recordSecurityAuditLog: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('./court.repo')

import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import * as courtRepo from './court.repo'
import * as courtService from './court.service'
import { pricingRulesSchema } from './court.schema'

type VenueBasic = NonNullable<Awaited<ReturnType<typeof courtRepo.findVenueBasicById>>>
type CourtRow = Awaited<ReturnType<typeof courtRepo.createCourt>>
type CourtWithVenue = NonNullable<Awaited<ReturnType<typeof courtRepo.findCourtById>>>

const fakeReq = {
  method: 'POST',
  originalUrl: '/api/v1/booking-o2o/courts',
  headers: {},
  ip: '127.0.0.1',
} as unknown as Request

function makeVenue(overrides: Partial<VenueBasic> = {}): VenueBasic {
  return {
    id: 1,
    ownerId: 10,
    name: 'Sân Cầu Lông Q7',
    status: VenueStatus.ACTIVE,
    openTime: new Date('1970-01-01T06:00:00.000Z'),
    closeTime: new Date('1970-01-01T10:00:00.000Z'),
    ...overrides,
  }
}

function makeCourt(overrides: Partial<CourtRow> = {}): CourtRow {
  return {
    id: 101,
    venueId: 1,
    sportType: SportType.BADMINTON,
    name: 'Sân 1',
    surfaceType: 'Thảm PVC',
    isIndoor: true,
    basePricePerHour: 100_000n,
    pricingRules: [],
    status: CourtStatus.AVAILABLE,
    ...overrides,
  }
}

function makeCourtWithVenue(
  courtOverrides: Partial<CourtRow> = {},
  venueOverrides: Partial<VenueBasic> = {},
): CourtWithVenue {
  return {
    ...makeCourt(courtOverrides),
    venue: makeVenue(venueOverrides),
  }
}

describe('court.schema - pricingRulesSchema', () => {
  it('cho phép các khung giờ liền kề không chồng lấn hoặc cùng giờ nhưng khác dayOfWeek', () => {
    const valid = pricingRulesSchema.safeParse([
      {
        category: TimeSlotCategory.OFF_PEAK,
        dayOfWeek: [1, 2, 3, 4, 5],
        startTime: '06:00',
        endTime: '11:00',
        pricePerHour: '80000',
      },
      {
        category: TimeSlotCategory.PEAK_HOUR,
        dayOfWeek: [1, 2, 3, 4, 5],
        startTime: '11:00',
        endTime: '17:00',
        pricePerHour: '150000',
      },
      {
        category: TimeSlotCategory.PEAK_HOUR,
        dayOfWeek: [0, 6],
        startTime: '06:00',
        endTime: '11:00',
        pricePerHour: '160000',
      },
    ])

    expect(valid.success).toBe(true)
  })

  it('chặn startTime >= endTime', () => {
    const invalid = pricingRulesSchema.safeParse([
      {
        category: TimeSlotCategory.STANDARD,
        startTime: '18:00',
        endTime: '18:00',
        pricePerHour: '100000',
      },
    ])

    expect(invalid.success).toBe(false)
  })

  it('chặn khung giờ chồng lấn trong cùng ngày (kể cả rule áp dụng mọi ngày)', () => {
    const overlapping = pricingRulesSchema.safeParse([
      {
        category: TimeSlotCategory.STANDARD,
        startTime: '08:00',
        endTime: '12:00',
        pricePerHour: '100000',
      },
      {
        category: TimeSlotCategory.PEAK_HOUR,
        dayOfWeek: [6],
        startTime: '11:30',
        endTime: '14:00',
        pricePerHour: '150000',
      },
    ])

    expect(overlapping.success).toBe(false)
  })
})

describe('court.service - calculateCourtPrice', () => {
  const sampleRules = [
    {
      category: TimeSlotCategory.OFF_PEAK,
      dayOfWeek: [1, 2, 3, 4, 5],
      startTime: '06:00',
      endTime: '09:00',
      pricePerHour: '80000',
    },
    {
      category: TimeSlotCategory.PEAK_HOUR,
      startTime: '17:00',
      endTime: '21:00',
      pricePerHour: '180000',
    },
    {
      category: TimeSlotCategory.PEAK_HOUR,
      dayOfWeek: [0, 6],
      startTime: '06:00',
      endTime: '12:00',
      pricePerHour: '160000',
    },
  ]

  it('tính giá trọn 1 khung giờ PEAK_HOUR', () => {
    const res = courtService.calculateCourtPrice({
      basePricePerHour: 100_000n,
      pricingRules: sampleRules,
      bookingDate: '2026-12-18', // Thứ 6 (5)
      startTime: '17:00',
      endTime: '19:00',
    })

    expect(res).toEqual({
      courtPrice: 360_000n,
      slotCategory: TimeSlotCategory.PEAK_HOUR,
    })
  })

  it('tính giá vắt qua khoảng trống (STANDARD) và PEAK_HOUR bằng phút, hòa ưu tiên PEAK_HOUR', () => {
    const res = courtService.calculateCourtPrice({
      basePricePerHour: 100_000n,
      pricingRules: sampleRules,
      bookingDate: '2026-12-18',
      startTime: '16:00',
      endTime: '18:00',
    })

    expect(res).toEqual({
      courtPrice: 280_000n,
      slotCategory: TimeSlotCategory.PEAK_HOUR,
    })
  })

  it('lấy slotCategory chiếm nhiều phút hơn khi vắt qua nhiều khung giờ', () => {
    const res = courtService.calculateCourtPrice({
      basePricePerHour: 100_000n,
      pricingRules: [
        {
          category: TimeSlotCategory.OFF_PEAK,
          startTime: '06:00',
          endTime: '07:30',
          pricePerHour: '80000',
        },
        {
          category: TimeSlotCategory.PEAK_HOUR,
          startTime: '07:30',
          endTime: '09:00',
          pricePerHour: '180000',
        },
      ],
      bookingDate: '2026-12-18',
      startTime: '06:00',
      endTime: '08:00',
    })

    // 90p OFF_PEAK (120_000) + 30p PEAK_HOUR (90_000) = 210_000
    expect(res).toEqual({
      courtPrice: 210_000n,
      slotCategory: TimeSlotCategory.OFF_PEAK,
    })
  })

  it('áp dụng đúng rule cuối tuần theo dayOfWeek', () => {
    const res = courtService.calculateCourtPrice({
      basePricePerHour: 100_000n,
      pricingRules: sampleRules,
      bookingDate: '2026-12-19', // Thứ 7 (6)
      startTime: '07:00',
      endTime: '08:00',
    })

    expect(res).toEqual({
      courtPrice: 160_000n,
      slotCategory: TimeSlotCategory.PEAK_HOUR,
    })
  })

  it('fallback về basePricePerHour khi pricingRules rỗng hoặc không hợp lệ và làm tròn BigInt đúng', () => {
    const res = courtService.calculateCourtPrice({
      basePricePerHour: 100_001n,
      pricingRules: {},
      bookingDate: '2026-12-18',
      startTime: '10:00',
      endTime: '10:45',
    })

    // 100_001 * 45 / 60 = 75_000.75 -> 75_001n
    expect(res).toEqual({
      courtPrice: 75_001n,
      slotCategory: TimeSlotCategory.STANDARD,
    })
  })

  it('ném BadRequestError khi basePricePerHour âm hoặc khung giờ không hợp lệ', () => {
    expect(() =>
      courtService.calculateCourtPrice({
        basePricePerHour: -1n,
        pricingRules: [],
        bookingDate: '2026-12-18',
        startTime: '08:00',
        endTime: '09:00',
      }),
    ).toThrow(BadRequestError)

    expect(() =>
      courtService.calculateCourtPrice({
        basePricePerHour: 100_000n,
        pricingRules: [],
        bookingDate: '2026-12-18',
        startTime: '10:00',
        endTime: '09:00',
      }),
    ).toThrow(BadRequestError)
  })
})

describe('court.service - CRUD & ABAC', () => {
  it('createCourt thành công cho chủ sân và ADMIN, ném NotFoundError nếu venue không tồn tại', async () => {
    vi.mocked(courtRepo.findVenueBasicById).mockResolvedValueOnce(null)
    await expect(
      courtService.createCourt(
        {
          venueId: 999,
          sportType: SportType.BADMINTON,
          name: 'Sân 1',
          surfaceType: 'Thảm PVC',
          isIndoor: true,
          basePricePerHour: 100_000n,
          pricingRules: [],
        },
        { userId: 10, role: UserRole.PARTNER },
        fakeReq,
      ),
    ).rejects.toThrow(NotFoundError)

    vi.mocked(courtRepo.findVenueBasicById).mockResolvedValueOnce(makeVenue({ ownerId: 10 }))
    const created = makeCourt()
    vi.mocked(courtRepo.createCourt).mockResolvedValueOnce(created)

    const res = await courtService.createCourt(
      {
        venueId: 1,
        sportType: SportType.BADMINTON,
        name: 'Sân 1',
        surfaceType: 'Thảm PVC',
        isIndoor: true,
        basePricePerHour: 100_000n,
        pricingRules: [],
      },
      { userId: 10, role: UserRole.PARTNER },
      fakeReq,
    )
    expect(res).toEqual(created)
  })

  it('chặn Partner không sở hữu cụm sân kèm ghi SecurityAuditLog ABAC_DENIED', async () => {
    vi.mocked(courtRepo.findVenueBasicById).mockResolvedValueOnce(makeVenue({ ownerId: 10 }))

    await expect(
      courtService.createCourt(
        {
          venueId: 1,
          sportType: SportType.BADMINTON,
          name: 'Sân 2',
          surfaceType: 'Gỗ',
          isIndoor: true,
          basePricePerHour: 120_000n,
          pricingRules: [],
        },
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

  it('updateCourt cho phép ADMIN cập nhật sân của Partner khác và ném NotFoundError nếu thiếu', async () => {
    vi.mocked(courtRepo.findCourtById).mockResolvedValueOnce(null)
    await expect(
      courtService.updateCourt(
        404,
        { status: CourtStatus.MAINTENANCE },
        { userId: 1, role: UserRole.ADMIN },
        fakeReq,
      ),
    ).rejects.toThrow(NotFoundError)

    vi.mocked(courtRepo.findCourtById).mockResolvedValueOnce(
      makeCourtWithVenue({ id: 101 }, { ownerId: 10 }),
    )
    const updated = makeCourt({ id: 101, status: CourtStatus.MAINTENANCE })
    vi.mocked(courtRepo.updateCourt).mockResolvedValueOnce(updated)

    const res = await courtService.updateCourt(
      101,
      { status: CourtStatus.MAINTENANCE },
      { userId: 1, role: UserRole.ADMIN },
      fakeReq,
    )
    expect(res.status).toBe(CourtStatus.MAINTENANCE)
  })
})

describe('court.service - listCourtsOfVenue & getVenueAvailability', () => {
  it('listCourtsOfVenue ẩn cụm sân chưa ACTIVE với khách nhưng cho chủ sân/ADMIN xem kèm includeInactive', async () => {
    vi.mocked(courtRepo.findVenueBasicById).mockResolvedValueOnce(
      makeVenue({ ownerId: 10, status: VenueStatus.PENDING }),
    )

    await expect(
      courtService.listCourtsOfVenue(1, {}, { userId: 99, role: UserRole.USER }),
    ).rejects.toThrow(NotFoundError)

    vi.mocked(courtRepo.findVenueBasicById).mockResolvedValueOnce(
      makeVenue({ ownerId: 10, status: VenueStatus.PENDING }),
    )
    vi.mocked(courtRepo.listCourtsByVenue).mockResolvedValueOnce([
      makeCourt({ status: CourtStatus.MAINTENANCE }),
    ])

    const ownerRes = await courtService.listCourtsOfVenue(
      1,
      { includeInactive: true },
      { userId: 10, role: UserRole.PARTNER },
    )
    expect(courtRepo.listCourtsByVenue).toHaveBeenCalledWith({
      venueId: 1,
      sportType: undefined,
      onlyAvailable: false,
    })
    expect(ownerRes).toHaveLength(1)
  })

  it('getVenueAvailability tính giá động và đánh dấu đúng ca đã đặt vs trống', async () => {
    const now = new Date('2026-12-18T00:00:00.000Z')
    vi.mocked(courtRepo.findVenueBasicById).mockResolvedValueOnce(
      makeVenue({
        openTime: new Date('1970-01-01T06:00:00.000Z'),
        closeTime: new Date('1970-01-01T09:00:00.000Z'),
      }),
    )
    vi.mocked(courtRepo.listCourtsByVenue).mockResolvedValueOnce([
      makeCourt({
        id: 101,
        basePricePerHour: 100_000n,
        pricingRules: [
          {
            category: TimeSlotCategory.PEAK_HOUR,
            startTime: '07:00',
            endTime: '08:00',
            pricePerHour: '150000',
          },
        ],
      }),
    ])
    vi.mocked(courtRepo.findActiveBookingsOfCourtsOnDate).mockResolvedValueOnce([
      {
        id: 50,
        courtId: 101,
        startTime: new Date('1970-01-01T07:00:00.000Z'),
        endTime: new Date('1970-01-01T08:00:00.000Z'),
        status: BookingStatus.PENDING_HOLD,
        holdExpiresAt: new Date('2026-12-18T00:05:00.000Z'),
      },
    ])

    const availability = await courtService.getVenueAvailability(
      1,
      { date: '2026-12-18', slotDurationMinutes: 60 },
      now,
    )

    expect(courtRepo.findActiveBookingsOfCourtsOnDate).toHaveBeenCalledWith(
      [101],
      new Date('2026-12-18T00:00:00.000Z'),
      now,
    )
    expect(availability.courts[0].slots).toEqual([
      {
        startTime: '06:00',
        endTime: '07:00',
        isBooked: false,
        isPast: true,
        price: 100_000n,
        slotCategory: TimeSlotCategory.STANDARD,
      },
      {
        startTime: '07:00',
        endTime: '08:00',
        isBooked: true,
        isPast: true,
        price: 150_000n,
        slotCategory: TimeSlotCategory.PEAK_HOUR,
      },
      {
        startTime: '08:00',
        endTime: '09:00',
        isBooked: false,
        isPast: false,
        price: 100_000n,
        slotCategory: TimeSlotCategory.STANDARD,
      },
    ])
  })

  it('getVenueAvailability ném NotFoundError nếu cụm sân không tồn tại hoặc chưa ACTIVE', async () => {
    vi.mocked(courtRepo.findVenueBasicById).mockResolvedValueOnce(
      makeVenue({ status: VenueStatus.PENDING }),
    )

    await expect(
      courtService.getVenueAvailability(1, { date: '2026-12-18', slotDurationMinutes: 60 }),
    ).rejects.toThrow(NotFoundError)
  })
})
