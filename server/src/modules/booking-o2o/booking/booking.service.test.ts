import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Request } from 'express'
import {
  BookingStatus,
  CourtStatus,
  DiscountType,
  PaymentMode,
  PaymentStatus,
  Prisma,
  SecurityActionType,
  SportType,
  TimeSlotCategory,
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
    QR_HMAC_SECRET: 'test-qr-secret',
  },
}))

vi.mock('@/database/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}))

const mockEmit = vi.fn()
const mockTo = vi.fn(() => ({ emit: mockEmit }))
vi.mock('@/common/websocket', () => ({
  getIO: vi.fn(() => ({ to: mockTo })),
}))

vi.mock('@/common/helpers/qr.helper', () => ({
  generateQrCheckinToken: vi.fn(() => 'signed-qr-token'),
  verifyQrCheckinToken: vi.fn(),
}))

vi.mock('@/modules/seo-analytics/analytics/analytics.service', () => ({
  recordServerAnalyticsEvent: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/middlewares/interceptors/audit-log.interceptor', () => ({
  recordSecurityAuditLog: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/modules/engage-promo/voucher/voucher.service', () => ({
  evaluateVoucherForUser: vi.fn(),
  applyVoucherInTx: vi.fn().mockResolvedValue({ discountAmount: 20_000n }),
  releaseVoucherInTx: vi.fn().mockResolvedValue(null),
}))

vi.mock('@/modules/match-payment/payment/partner-payout.service', () => ({
  creditBookingPartnerPayoutInTx: vi.fn().mockResolvedValue({
    credited: true,
    providerTransId: 'PAYOUT-BK-50',
    payoutAmount: 90_000n,
    platformVoucherSubsidy: 0n,
    shopVoucherDiscount: 0n,
  }),
}))

vi.mock('@/modules/marketplace/order/order.service', () => ({
  expireAttachedPendingOrdersInTx: vi.fn().mockResolvedValue(0),
}))

vi.mock('@/modules/engage-promo/notification/notification.service', () => ({
  notifyUser: vi.fn(),
}))

vi.mock('@/modules/engage-promo/referral/referral.service', () => ({
  notifyReferralRewardEarned: vi.fn(),
  processReferralRewardOnCompletion: vi.fn().mockResolvedValue(null),
  revertReferralFirstPaymentIfNeededInTx: vi.fn().mockResolvedValue(false),
}))

vi.mock('@/common/helpers/pdf.helper', () => ({
  generateBookingTicketPdf: vi.fn().mockResolvedValue({
    buffer: Buffer.from('%PDF-1.4'),
    signature: 'a'.repeat(64),
    issuedAt: '2026-12-25T00:00:00.000Z',
    filename: 'ticket-BK-20261218-AABBCCDD.pdf',
  }),
}))

vi.mock('./booking.repo')

import { generateBookingTicketPdf } from '@/common/helpers/pdf.helper'

import { prisma } from '@/database/prisma'
import { verifyQrCheckinToken } from '@/common/helpers/qr.helper'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import {
  applyVoucherInTx,
  evaluateVoucherForUser,
  releaseVoucherInTx,
} from '@/modules/engage-promo/voucher/voucher.service'
import { creditBookingPartnerPayoutInTx } from '@/modules/match-payment/payment/partner-payout.service'
import { expireAttachedPendingOrdersInTx } from '@/modules/marketplace/order/order.service'
import { notifyUser } from '@/modules/engage-promo/notification/notification.service'
import {
  notifyReferralRewardEarned,
  processReferralRewardOnCompletion,
  revertReferralFirstPaymentIfNeededInTx,
} from '@/modules/engage-promo/referral/referral.service'
import * as bookingRepo from './booking.repo'
import * as bookingService from './booking.service'

type CourtForBooking = NonNullable<
  Awaited<ReturnType<typeof bookingRepo.findCourtForBooking>>
>
type BookingDetail = NonNullable<
  Awaited<ReturnType<typeof bookingRepo.findBookingById>>
>
type BookingForRental = NonNullable<
  Awaited<ReturnType<typeof bookingRepo.findBookingForRental>>
>

const fakeTx = {
  order: { count: vi.fn().mockResolvedValue(0) },
} as unknown as Prisma.TransactionClient
const fakeReq = {
  method: 'POST',
  originalUrl: '/api/v1/booking-o2o/bookings',
  headers: {},
  ip: '127.0.0.1',
} as unknown as Request

function makeCourtForBooking(
  overrides: Partial<CourtForBooking> = {},
  venueOverrides: Partial<CourtForBooking['venue']> = {},
): CourtForBooking {
  return {
    id: 101,
    venueId: 1,
    sportType: SportType.BADMINTON,
    name: 'Sân 1',
    basePricePerHour: 100_000n,
    pricingRules: [],
    status: CourtStatus.AVAILABLE,
    venue: {
      id: 1,
      ownerId: 10,
      name: 'Sân Cầu Lông Q7',
      status: VenueStatus.ACTIVE,
      district: 'Quận 7',
      commissionRate: new Prisma.Decimal('10.00'),
      openTime: new Date('1970-01-01T06:00:00.000Z'),
      closeTime: new Date('1970-01-01T22:00:00.000Z'),
      ...venueOverrides,
    },
    ...overrides,
  }
}

function makeBookingDetail(overrides: Partial<BookingDetail> = {}): BookingDetail {
  return {
    id: 50,
    bookingCode: 'BK-20261218-AABBCCDD',
    userId: 20,
    courtId: 101,
    voucherCode: null,
    district: 'Quận 7',
    sportType: SportType.BADMINTON,
    bookingDate: new Date('2026-12-18T00:00:00.000Z'),
    startTime: new Date('1970-01-01T17:00:00.000Z'),
    endTime: new Date('1970-01-01T18:00:00.000Z'),
    slotCategory: TimeSlotCategory.STANDARD,
    courtPrice: 100_000n,
    voucherDiscount: 0n,
    platformCommission: 10_000n,
    finalAmount: 100_000n,
    paymentMode: PaymentMode.FULL_PAYMENT,
    paymentStatus: PaymentStatus.PENDING,
    status: BookingStatus.PENDING_HOLD,
    holdExpiresAt: new Date('2026-12-18T08:10:00.000Z'),
    ticketInfo: null,
    sessionId: null,
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
    cancelReason: null,
    customerNote: null,
    createdAt: new Date('2026-12-18T08:00:00.000Z'),
    user: {
      id: 20,
      fullName: 'Người Đặt',
      phoneNumber: '0909123456',
      avatarUrl: null,
    },
    court: {
      id: 101,
      venueId: 1,
      name: 'Sân 1',
      sportType: SportType.BADMINTON,
      surfaceType: 'Thảm PVC',
      isIndoor: true,
      venue: {
        id: 1,
        ownerId: 10,
        name: 'Sân Cầu Lông Q7',
        slug: 'san-cau-long-q7',
        district: 'Quận 7',
        fullAddress: '123 Nguyễn Thị Thập, Quận 7',
      },
    },
    review: null,
    ...overrides,
  }
}

function makeRentalBooking(
  overrides: Partial<BookingForRental> = {},
): BookingForRental {
  return {
    id: 50,
    bookingCode: 'BK-20261218-AABBCCDD',
    userId: 20,
    courtId: 101,
    bookingDate: new Date('2026-12-18T00:00:00.000Z'),
    startTime: new Date('1970-01-01T17:00:00.000Z'),
    endTime: new Date('1970-01-01T19:00:00.000Z'),
    status: BookingStatus.CONFIRMED,
    court: { venueId: 1 },
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(bookingRepo.findExpiredFullPaymentHoldsForCourtDate).mockResolvedValue([])
  vi.mocked(bookingRepo.countNonPendingActiveAttachedOrders).mockResolvedValue(0)
})

describe('booking.service - createBooking', () => {
  const now = new Date('2026-12-18T03:00:00.000Z') // 10:00 sáng VN

  it('tạo giữ chỗ 10 phút thành công, tính hoa hồng, truyền district/sportType và emit sau commit', async () => {
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(bookingRepo.findCourtForBooking).mockResolvedValueOnce(
      makeCourtForBooking(),
    )
    const created = makeBookingDetail()
    vi.mocked(bookingRepo.createBooking).mockResolvedValueOnce(created)

    const res = await bookingService.createBooking(
      20,
      {
        courtId: 101,
        bookingDate: '2026-12-18',
        startTime: '17:00',
        endTime: '18:00',
      },
      fakeReq,
      now,
    )

    expect(bookingRepo.createBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 20,
        courtId: 101,
        district: 'Quận 7',
        sportType: SportType.BADMINTON,
        courtPrice: 100_000n,
        platformCommission: 10_000n,
        finalAmount: 100_000n,
        paymentMode: PaymentMode.FULL_PAYMENT,
        status: BookingStatus.PENDING_HOLD,
        holdExpiresAt: new Date(now.getTime() + 10 * 60_000),
      }),
      fakeTx,
    )
    expect(mockTo).toHaveBeenCalledWith('venue:1:slots')
    expect(mockEmit).toHaveBeenCalledWith(
      'court_slot_updated',
      expect.objectContaining({
        courtId: 101,
        bookingDate: '2026-12-18',
        startTime: '17:00',
        endTime: '18:00',
        status: BookingStatus.PENDING_HOLD,
      }),
    )
    expect(res).toEqual(created)
  })

  it('chặn chủ cụm sân tự đặt lịch trên cụm sân của chính mình', async () => {
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(bookingRepo.findCourtForBooking).mockResolvedValueOnce(
      makeCourtForBooking({}, { ownerId: 20 }),
    )

    await expect(
      bookingService.createBooking(
        20,
        {
          courtId: 101,
          bookingDate: '2026-12-18',
          startTime: '17:00',
          endTime: '18:00',
        },
        fakeReq,
        now,
      ),
    ).rejects.toThrow(BadRequestError)
    expect(bookingRepo.createBooking).not.toHaveBeenCalled()
  })

  it('áp dụng voucher truyền đủ slotStartTime và slotEndTime', async () => {
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(bookingRepo.findCourtForBooking).mockResolvedValueOnce(
      makeCourtForBooking(),
    )
    vi.mocked(evaluateVoucherForUser).mockResolvedValueOnce({
      voucherId: 5,
      code: 'OFFPEAK20',
      discountType: DiscountType.FIXED_AMOUNT,
      discountValue: 20_000n,
      discountAmount: 20_000n,
      finalAmount: 80_000n,
      voucher: {} as never,
    })
    vi.mocked(bookingRepo.createBooking).mockResolvedValueOnce(
      makeBookingDetail({
        id: 51,
        voucherCode: 'OFFPEAK20',
        voucherDiscount: 20_000n,
        finalAmount: 80_000n,
      }),
    )

    await bookingService.createBooking(
      20,
      {
        courtId: 101,
        bookingDate: '2026-12-18',
        startTime: '17:00',
        endTime: '18:00',
        voucherCode: 'OFFPEAK20',
      },
      fakeReq,
      now,
    )

    expect(evaluateVoucherForUser).toHaveBeenCalledWith(
      expect.objectContaining({
        targetType: 'BOOKING',
        orderAmount: 100_000n,
        slotStartTime: '17:00',
        slotEndTime: '18:00',
      }),
      fakeTx,
      fakeReq,
    )
    expect(applyVoucherInTx).toHaveBeenCalledWith(
      fakeTx,
      expect.objectContaining({
        target: { bookingId: 51 },
        slotStartTime: '17:00',
        slotEndTime: '18:00',
      }),
      fakeReq,
    )
  })

  it('chặn sân bảo trì, cụm sân chưa ACTIVE, ngoài giờ mở cửa và giờ quá khứ', async () => {
    vi.mocked(prisma.$transaction).mockImplementation(async (cb) => cb(fakeTx))

    vi.mocked(bookingRepo.findCourtForBooking).mockResolvedValueOnce(
      makeCourtForBooking({ status: CourtStatus.MAINTENANCE }),
    )
    await expect(
      bookingService.createBooking(
        20,
        { courtId: 101, bookingDate: '2026-12-18', startTime: '17:00', endTime: '18:00' },
        fakeReq,
        now,
      ),
    ).rejects.toThrow(BadRequestError)

    vi.mocked(bookingRepo.findCourtForBooking).mockResolvedValueOnce(
      makeCourtForBooking({}, { status: VenueStatus.PENDING }),
    )
    await expect(
      bookingService.createBooking(
        20,
        { courtId: 101, bookingDate: '2026-12-18', startTime: '17:00', endTime: '18:00' },
        fakeReq,
        now,
      ),
    ).rejects.toThrow(BadRequestError)

    vi.mocked(bookingRepo.findCourtForBooking).mockResolvedValueOnce(
      makeCourtForBooking(),
    )
    await expect(
      bookingService.createBooking(
        20,
        { courtId: 101, bookingDate: '2026-12-18', startTime: '22:00', endTime: '23:00' },
        fakeReq,
        now,
      ),
    ).rejects.toThrow(BadRequestError)

    vi.mocked(bookingRepo.findCourtForBooking).mockResolvedValueOnce(
      makeCourtForBooking(),
    )
    await expect(
      bookingService.createBooking(
        20,
        { courtId: 101, bookingDate: '2026-12-18', startTime: '09:00', endTime: '10:00' },
        fakeReq,
        now,
      ),
    ).rejects.toThrow(BadRequestError)
  })

  it('ép voucherDiscount <= courtPrice để khớp booking_amount_chk và giới hạn holdExpiresAt <= slotStart', async () => {
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(bookingRepo.findCourtForBooking).mockResolvedValueOnce(
      makeCourtForBooking({ basePricePerHour: 100_000n }),
    )
    vi.mocked(evaluateVoucherForUser).mockResolvedValueOnce({
      voucherId: 9,
      code: 'BIG200',
      discountType: DiscountType.FIXED_AMOUNT,
      discountValue: 200_000n,
      discountAmount: 200_000n,
      finalAmount: 0n,
      voucher: {} as never,
    })
    vi.mocked(applyVoucherInTx).mockResolvedValueOnce({
      discountAmount: 200_000n,
    } as never)
    vi.mocked(bookingRepo.createBooking).mockResolvedValueOnce(
      makeBookingDetail({
        voucherCode: 'BIG200',
        voucherDiscount: 100_000n,
        finalAmount: 0n,
      }),
    )

    const nearStartNow = new Date('2026-12-18T09:58:00.000Z')
    await bookingService.createBooking(
      20,
      {
        courtId: 101,
        bookingDate: '2026-12-18',
        startTime: '17:00',
        endTime: '18:00',
        voucherCode: 'BIG200',
      },
      fakeReq,
      nearStartNow,
    )

    expect(bookingRepo.createBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        courtPrice: 100_000n,
        voucherDiscount: 100_000n,
        finalAmount: 0n,
        holdExpiresAt: new Date('2026-12-18T10:00:00.000Z'),
      }),
      fakeTx,
    )
  })
})

describe('booking.service - cancelBooking', () => {
  it('chặn hủy khi không phải chủ, là SPLIT_MATCH (D8), hoặc quá thời hạn / không rõ paidAt', async () => {
    vi.mocked(prisma.$transaction).mockImplementation(async (cb) => cb(fakeTx))

    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({ userId: 99 }),
    )
    await expect(
      bookingService.cancelBooking(50, 20, {}, fakeReq),
    ).rejects.toThrow(ForbiddenError)
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ actionType: SecurityActionType.ABAC_DENIED }),
    )

    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({ paymentMode: PaymentMode.SPLIT_MATCH }),
    )
    await expect(
      bookingService.cancelBooking(50, 20, {}, fakeReq),
    ).rejects.toThrow(BadRequestError)

    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({
        status: BookingStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        ticketInfo: null,
      }),
    )
    vi.mocked(bookingRepo.findBookingPaidAt).mockResolvedValueOnce(null)
    await expect(
      bookingService.cancelBooking(50, 20, {}, fakeReq),
    ).rejects.toThrow(BadRequestError)
  })

  it('hủy lịch đã thanh toán trong vòng 60 phút sẽ hoàn tiền ví, nhả voucher và đổi REFUNDED', async () => {
    const paidAt = new Date('2026-12-18T03:00:00.000Z')
    const nowWithinWindow = new Date('2026-12-18T03:45:00.000Z') // sau 45 phút

    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({
        status: BookingStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        bookingDate: new Date('2026-12-19T00:00:00.000Z'),
        startTime: new Date('1970-01-01T18:00:00.000Z'),
        finalAmount: 250_000n,
      }),
    )
    vi.mocked(bookingRepo.findBookingPaidAt).mockResolvedValueOnce(paidAt)
    vi.mocked(bookingRepo.countActiveAttachedOrders).mockResolvedValueOnce(0)
    vi.mocked(bookingRepo.updateBookingStatusConditional).mockResolvedValueOnce(1)
    vi.mocked(bookingRepo.refundBookingToWalletInTx).mockResolvedValueOnce(
      undefined,
    )

    const res = await bookingService.cancelBooking(
      50,
      20,
      { reason: 'Bận đột xuất' },
      fakeReq,
      nowWithinWindow,
    )

    expect(bookingRepo.updateBookingStatusConditional).toHaveBeenCalledWith(
      50,
      {
        status: BookingStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
      },
      expect.objectContaining({
        status: BookingStatus.CANCELLED,
        paymentStatus: PaymentStatus.REFUNDED,
      }),
      fakeTx,
    )
    expect(releaseVoucherInTx).toHaveBeenCalledWith(fakeTx, { bookingId: 50 })
    expect(revertReferralFirstPaymentIfNeededInTx).toHaveBeenCalledWith(
      20,
      { bookingId: 50 },
      fakeTx,
    )
    expect(bookingRepo.refundBookingToWalletInTx).toHaveBeenCalledWith(
      {
        bookingId: 50,
        userId: 20,
        refundAmount: 250_000n,
        reason: 'Bận đột xuất',
        ipAddress: '127.0.0.1',
        userAgent: 'unknown',
      },
      fakeTx,
    )
    expect(res.status).toBe(BookingStatus.CANCELLED)
    expect(res.paymentStatus).toBe(PaymentStatus.REFUNDED)
  })

  it('chặn hủy lịch đã thanh toán khi quá 60 phút hoặc đã tới giờ đá', async () => {
    vi.mocked(prisma.$transaction).mockImplementation(async (cb) => cb(fakeTx))

    const paidAt = new Date('2026-12-18T03:00:00.000Z')
    const afterWindow = new Date('2026-12-18T04:01:00.000Z') // 61 phút sau
    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({
        status: BookingStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        bookingDate: new Date('2026-12-19T00:00:00.000Z'),
        startTime: new Date('1970-01-01T18:00:00.000Z'),
      }),
    )
    vi.mocked(bookingRepo.findBookingPaidAt).mockResolvedValueOnce(paidAt)
    await expect(
      bookingService.cancelBooking(50, 20, {}, fakeReq, afterWindow),
    ).rejects.toThrow(BadRequestError)

    const paidNearStart = new Date('2026-12-19T10:50:00.000Z') // 17:50 VN
    const atStart = new Date('2026-12-19T11:00:00.000Z') // 18:00 VN
    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({
        status: BookingStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        bookingDate: new Date('2026-12-19T00:00:00.000Z'),
        startTime: new Date('1970-01-01T18:00:00.000Z'),
      }),
    )
    vi.mocked(bookingRepo.findBookingPaidAt).mockResolvedValueOnce(paidNearStart)
    await expect(
      bookingService.cancelBooking(50, 20, {}, fakeReq, atStart),
    ).rejects.toThrow(BadRequestError)
  })

  it('hủy giữ chỗ thành công, nhả voucher, hủy đơn PENDING đi kèm và emit court_slot_updated sau commit', async () => {
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({ status: BookingStatus.PENDING_HOLD, paymentStatus: PaymentStatus.PENDING }),
    )
    vi.mocked(bookingRepo.updateBookingStatusConditional).mockResolvedValueOnce(1)

    const res = await bookingService.cancelBooking(
      50,
      20,
      { reason: 'Đổi lịch' },
      fakeReq,
    )

    expect(releaseVoucherInTx).toHaveBeenCalledWith(fakeTx, { bookingId: 50 })
    expect(expireAttachedPendingOrdersInTx).toHaveBeenCalledWith(
      fakeTx,
      50,
      expect.any(Date),
    )
    expect(mockEmit).toHaveBeenCalledWith(
      'court_slot_updated',
      expect.objectContaining({ status: BookingStatus.CANCELLED }),
    )
    expect(res.status).toBe(BookingStatus.CANCELLED)
  })

  it('chặn hủy giữ chỗ PENDING_HOLD nếu có đơn dịch vụ đi kèm đã thanh toán hoặc đang xử lý', async () => {
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({ status: BookingStatus.PENDING_HOLD, paymentStatus: PaymentStatus.PENDING }),
    )
    vi.mocked(bookingRepo.countNonPendingActiveAttachedOrders).mockResolvedValueOnce(1)

    await expect(
      bookingService.cancelBooking(50, 20, { reason: 'Đổi lịch' }, fakeReq),
    ).rejects.toThrow(BadRequestError)
    expect(bookingRepo.updateBookingStatusConditional).not.toHaveBeenCalled()
    expect(expireAttachedPendingOrdersInTx).not.toHaveBeenCalled()
  })
})

describe('booking.service - checkInBooking, completeBooking & getBookingDetail', () => {
  const vnTodayNow = new Date('2026-12-18T05:00:00.000Z') // 12:00 trưa 2026-12-18 VN

  it('checkInBooking chặn QR sai, sai sân, sai chủ sân (audit), sai trạng thái, sai ngày', async () => {
    vi.mocked(verifyQrCheckinToken).mockReturnValueOnce(null)
    await expect(
      bookingService.checkInBooking(
        { qrToken: 'bad-token-12345' },
        { userId: 10, role: UserRole.PARTNER },
        fakeReq,
        vnTodayNow,
      ),
    ).rejects.toThrow(BadRequestError)

    vi.mocked(verifyQrCheckinToken).mockReturnValueOnce({
      bookingCode: 'BK-20261218-AABBCCDD',
      courtId: 999,
      issuedAt: Date.now(),
    })
    vi.mocked(bookingRepo.findBookingByCode).mockResolvedValueOnce(
      makeBookingDetail({ status: BookingStatus.CONFIRMED }),
    )
    await expect(
      bookingService.checkInBooking(
        { qrToken: 'valid-token-12345' },
        { userId: 10, role: UserRole.PARTNER },
        fakeReq,
        vnTodayNow,
      ),
    ).rejects.toThrow(BadRequestError)

    vi.mocked(verifyQrCheckinToken).mockReturnValueOnce({
      bookingCode: 'BK-20261218-AABBCCDD',
      courtId: 101,
      issuedAt: Date.now(),
    })
    vi.mocked(bookingRepo.findBookingByCode).mockResolvedValueOnce(
      makeBookingDetail({ status: BookingStatus.CONFIRMED }),
    )
    await expect(
      bookingService.checkInBooking(
        { qrToken: 'valid-token-12345' },
        { userId: 99, role: UserRole.PARTNER },
        fakeReq,
        vnTodayNow,
      ),
    ).rejects.toThrow(ForbiddenError)
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ actionType: SecurityActionType.ABAC_DENIED }),
    )

    vi.mocked(verifyQrCheckinToken).mockReturnValueOnce({
      bookingCode: 'BK-20261218-AABBCCDD',
      courtId: 101,
      issuedAt: Date.now(),
    })
    vi.mocked(bookingRepo.findBookingByCode).mockResolvedValueOnce(
      makeBookingDetail({
        status: BookingStatus.CONFIRMED,
        bookingDate: new Date('2026-12-19T00:00:00.000Z'),
      }),
    )
    await expect(
      bookingService.checkInBooking(
        { qrToken: 'valid-token-12345' },
        { userId: 10, role: UserRole.PARTNER },
        fakeReq,
        vnTodayNow,
      ),
    ).rejects.toThrow(BadRequestError)
  })

  it('checkInBooking và completeBooking chuyển trạng thái thành công', async () => {
    vi.mocked(verifyQrCheckinToken).mockReturnValueOnce({
      bookingCode: 'BK-20261218-AABBCCDD',
      courtId: 101,
      issuedAt: Date.now(),
    })
    vi.mocked(bookingRepo.findBookingByCode).mockResolvedValueOnce(
      makeBookingDetail({ status: BookingStatus.CONFIRMED }),
    )
    vi.mocked(bookingRepo.updateBookingStatusConditional).mockResolvedValueOnce(1)

    const checkedIn = await bookingService.checkInBooking(
      { qrToken: 'valid-token-12345' },
      { userId: 10, role: UserRole.PARTNER },
      fakeReq,
      vnTodayNow,
    )
    expect(checkedIn.status).toBe(BookingStatus.CHECKED_IN)

    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(bookingRepo.findBookingById)
      .mockResolvedValueOnce(
        makeBookingDetail({
          status: BookingStatus.CHECKED_IN,
          paymentStatus: PaymentStatus.PAID,
          courtPrice: 100_000n,
          voucherDiscount: 20_000n,
          platformCommission: 10_000n,
          finalAmount: 80_000n,
        }),
      )
      .mockResolvedValueOnce(
        makeBookingDetail({
          status: BookingStatus.CHECKED_IN,
          paymentStatus: PaymentStatus.PAID,
          courtPrice: 100_000n,
          voucherDiscount: 20_000n,
          platformCommission: 10_000n,
          finalAmount: 80_000n,
        }),
      )
    vi.mocked(bookingRepo.lockBookingForUpdate).mockResolvedValueOnce(true)
    vi.mocked(bookingRepo.updateBookingStatusConditional).mockResolvedValueOnce(1)
    const mintedVoucher = { id: 777, code: 'REWARD-BK50', ownerUserId: 99 }
    vi.mocked(processReferralRewardOnCompletion).mockResolvedValueOnce(mintedVoucher as never)

    const completed = await bookingService.completeBooking(
      50,
      { userId: 10, role: UserRole.PARTNER },
      fakeReq,
    )
    expect(completed.status).toBe(BookingStatus.COMPLETED)
    expect(creditBookingPartnerPayoutInTx).toHaveBeenCalledWith(fakeTx, {
      bookingId: 50,
      bookingCode: 'BK-20261218-AABBCCDD',
      partnerUserId: 10,
      courtPrice: 100_000n,
      voucherDiscount: 20_000n,
      platformCommission: 10_000n,
      req: fakeReq,
    })
    expect(processReferralRewardOnCompletion).toHaveBeenCalledWith(20, 80_000n, fakeTx)
    expect(notifyReferralRewardEarned).toHaveBeenCalledWith(mintedVoucher)
  })

  it('completeBooking không cộng ví khi chưa PAID và ném ConflictError khi xung đột trạng thái', async () => {
    vi.mocked(creditBookingPartnerPayoutInTx).mockClear()
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(bookingRepo.findBookingById)
      .mockResolvedValueOnce(
        makeBookingDetail({
          status: BookingStatus.CHECKED_IN,
          paymentStatus: PaymentStatus.PENDING,
        }),
      )
      .mockResolvedValueOnce(
        makeBookingDetail({
          status: BookingStatus.CHECKED_IN,
          paymentStatus: PaymentStatus.PENDING,
        }),
      )
    vi.mocked(bookingRepo.lockBookingForUpdate).mockResolvedValueOnce(true)
    vi.mocked(bookingRepo.updateBookingStatusConditional).mockResolvedValueOnce(1)

    const unpaidCompleted = await bookingService.completeBooking(
      50,
      { userId: 10, role: UserRole.PARTNER },
      fakeReq,
    )
    expect(unpaidCompleted.status).toBe(BookingStatus.COMPLETED)
    expect(creditBookingPartnerPayoutInTx).not.toHaveBeenCalled()

    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(bookingRepo.findBookingById)
      .mockResolvedValueOnce(
        makeBookingDetail({
          status: BookingStatus.CHECKED_IN,
          paymentStatus: PaymentStatus.PAID,
        }),
      )
      .mockResolvedValueOnce(
        makeBookingDetail({
          status: BookingStatus.CHECKED_IN,
          paymentStatus: PaymentStatus.PAID,
        }),
      )
    vi.mocked(bookingRepo.lockBookingForUpdate).mockResolvedValueOnce(true)
    vi.mocked(bookingRepo.updateBookingStatusConditional).mockResolvedValueOnce(0)

    await expect(
      bookingService.completeBooking(
        50,
        { userId: 10, role: UserRole.PARTNER },
        fakeReq,
      ),
    ).rejects.toThrow(ConflictError)
    expect(creditBookingPartnerPayoutInTx).not.toHaveBeenCalled()
  })

  it('getBookingDetail đính kèm qrToken cho người đặt/ADMIN và ẩn ticketInfo với chủ sân', async () => {
    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({ status: BookingStatus.CONFIRMED, ticketInfo: null }),
    )
    const userDetail = await bookingService.getBookingDetail(
      50,
      { userId: 20, role: UserRole.USER },
      fakeReq,
    )
    expect(userDetail.ticketInfo).toEqual({ qrToken: 'signed-qr-token' })

    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({
        status: BookingStatus.CONFIRMED,
        ticketInfo: { qrToken: 'db-qr-token' },
      }),
    )
    const ownerDetail = await bookingService.getBookingDetail(
      50,
      { userId: 10, role: UserRole.PARTNER },
      fakeReq,
    )
    expect(ownerDetail.ticketInfo).toBeNull()

    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({
        status: BookingStatus.CONFIRMED,
        ticketInfo: { qrToken: 'db-qr-token' },
      }),
    )
    const adminDetail = await bookingService.getBookingDetail(
      50,
      { userId: 1, role: UserRole.ADMIN },
      fakeReq,
    )
    expect(adminDetail.ticketInfo).toEqual({ qrToken: 'db-qr-token' })
  })

  it('listVenueBookings ẩn ticketInfo với chủ sân nhưng giữ nguyên với ADMIN', async () => {
    vi.mocked(bookingRepo.listBookingsByVenue).mockResolvedValueOnce({
      totalItems: 1,
      items: [
        makeBookingDetail({
          status: BookingStatus.CONFIRMED,
          ticketInfo: { qrToken: 'secret-qr' },
        }),
      ],
    })
    const partnerList = await bookingService.listVenueBookings(
      1,
      { page: 1, limit: 12 },
      { userId: 10, role: UserRole.PARTNER },
    )
    expect(partnerList.items[0].ticketInfo).toBeNull()

    vi.mocked(bookingRepo.listBookingsByVenue).mockResolvedValueOnce({
      totalItems: 1,
      items: [
        makeBookingDetail({
          status: BookingStatus.CONFIRMED,
          ticketInfo: { qrToken: 'secret-qr' },
        }),
      ],
    })
    const adminList = await bookingService.listVenueBookings(
      1,
      { page: 1, limit: 12 },
      { userId: 1, role: UserRole.ADMIN },
    )
    expect(adminList.items[0].ticketInfo).toEqual({ qrToken: 'secret-qr' })
  })
})

describe('booking.service - exported contracts & verifyBookingForRental', () => {
  it('confirmBookingPaidInTx, extendBookingHoldInTx, expireBookingHoldInTx hoạt động đúng', async () => {
    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(makeBookingDetail())
    vi.mocked(bookingRepo.updateBookingStatusConditional).mockResolvedValueOnce(1)
    const paid = await bookingService.confirmBookingPaidInTx(fakeTx, 50)
    expect(paid.updated).toBe(true)
    expect(paid.booking?.status).toBe(BookingStatus.CONFIRMED)

    vi.mocked(bookingRepo.updateBookingHoldExpiryInTx).mockResolvedValueOnce(1)
    expect(await bookingService.extendBookingHoldInTx(fakeTx, 50, new Date())).toBe(true)

    vi.mocked(bookingRepo.updateBookingStatusConditional).mockResolvedValueOnce(1)
    const exp = await bookingService.expireBookingHoldInTx(fakeTx, 50)
    expect(exp.expired).toBe(true)
    expect(releaseVoucherInTx).toHaveBeenCalledWith(fakeTx, { bookingId: 50 })
    expect(expireAttachedPendingOrdersInTx).toHaveBeenCalledWith(
      fakeTx,
      50,
      expect.any(Date),
    )
  })

  it('verifyBookingForRental kiểm tra đủ tồn tại, chủ sở hữu, venueId, trạng thái và trả durationSlots', async () => {
    vi.mocked(bookingRepo.findBookingForRental).mockResolvedValueOnce(null)
    await expect(bookingService.verifyBookingForRental(50, 20, 1)).rejects.toThrow(
      NotFoundError,
    )

    vi.mocked(bookingRepo.findBookingForRental).mockResolvedValueOnce(
      makeRentalBooking({ userId: 99 }),
    )
    await expect(bookingService.verifyBookingForRental(50, 20, 1)).rejects.toThrow(
      ForbiddenError,
    )

    vi.mocked(bookingRepo.findBookingForRental).mockResolvedValueOnce(
      makeRentalBooking({ court: { venueId: 2 } }),
    )
    await expect(bookingService.verifyBookingForRental(50, 20, 1)).rejects.toThrow(
      BadRequestError,
    )

    vi.mocked(bookingRepo.findBookingForRental).mockResolvedValueOnce(
      makeRentalBooking({ status: BookingStatus.PENDING_HOLD }),
    )
    await expect(bookingService.verifyBookingForRental(50, 20, 1)).rejects.toThrow(
      BadRequestError,
    )

    vi.mocked(bookingRepo.findBookingForRental).mockResolvedValueOnce(
      makeRentalBooking({ status: BookingStatus.CONFIRMED }),
    )
    const valid = await bookingService.verifyBookingForRental(50, 20, 1, fakeTx)
    expect(valid).toEqual({
      bookingId: 50,
      bookingCode: 'BK-20261218-AABBCCDD',
      venueId: 1,
      courtId: 101,
      status: BookingStatus.CONFIRMED,
      durationSlots: 2,
    })
  })
})

describe('booking.service - forceCancelBooking (Partner/Admin)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('chặn Partner không sở hữu cụm sân và ghi SecurityAuditLog ABAC_DENIED', async () => {
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(makeBookingDetail())
    await expect(
      bookingService.forceCancelBooking(
        50,
        { userId: 99, role: UserRole.PARTNER },
        { reason: 'Sân bảo trì đột xuất' },
        fakeReq,
      ),
    ).rejects.toThrow(ForbiddenError)
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'Booking',
        targetId: 50,
      }),
    )
  })

  it('chặn hủy khi trạng thái là COMPLETED hoặc đang có đơn dịch vụ đi kèm chưa hủy', async () => {
    vi.mocked(prisma.$transaction).mockImplementation(async (cb) => cb(fakeTx))
    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({ status: BookingStatus.COMPLETED }),
    )
    await expect(
      bookingService.forceCancelBooking(
        50,
        { userId: 1, role: UserRole.ADMIN },
        { reason: 'Hủy thử' },
        fakeReq,
      ),
    ).rejects.toThrow(BadRequestError)

    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({ status: BookingStatus.CONFIRMED, paymentStatus: PaymentStatus.PAID }),
    )
    vi.mocked(bookingRepo.countActiveAttachedOrders).mockResolvedValueOnce(1)
    await expect(
      bookingService.forceCancelBooking(
        50,
        { userId: 10, role: UserRole.PARTNER },
        { reason: 'Mưa lớn ngập sân' },
        fakeReq,
      ),
    ).rejects.toThrow(BadRequestError)
  })

  it('Partner hủy booking FULL_PAYMENT đã thanh toán: hoàn ví, nhả voucher, emit socket và báo khách', async () => {
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({
        status: BookingStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        finalAmount: 250_000n,
      }),
    )
    vi.mocked(bookingRepo.countActiveAttachedOrders).mockResolvedValueOnce(0)
    vi.mocked(bookingRepo.updateBookingStatusConditional).mockResolvedValueOnce(1)

    const res = await bookingService.forceCancelBooking(
      50,
      { userId: 10, role: UserRole.PARTNER },
      { reason: 'Mưa lớn mất điện' },
      fakeReq,
    )
    expect(res.status).toBe(BookingStatus.CANCELLED)
    expect(res.paymentStatus).toBe(PaymentStatus.REFUNDED)
    expect(releaseVoucherInTx).toHaveBeenCalledWith(fakeTx, { bookingId: 50 })
    expect(revertReferralFirstPaymentIfNeededInTx).toHaveBeenCalledWith(
      20,
      { bookingId: 50 },
      fakeTx,
    )
    expect(bookingRepo.refundBookingToWalletInTx).toHaveBeenCalledWith(
      expect.objectContaining({ bookingId: 50, userId: 20, refundAmount: 250_000n }),
      fakeTx,
    )
    expect(mockEmit).toHaveBeenCalledWith(
      'court_slot_updated',
      expect.objectContaining({ status: BookingStatus.CANCELLED }),
    )
  })

  it('checkInBooking tách được qrToken từ chuỗi JSON in trên mã QR vé PDF', async () => {
    vi.mocked(verifyQrCheckinToken).mockReturnValueOnce({
      bookingCode: 'BK-20261218-AABBCCDD',
      courtId: 101,
      issuedAt: Date.now(),
    })
    vi.mocked(bookingRepo.findBookingByCode).mockResolvedValueOnce(
      makeBookingDetail({ status: BookingStatus.CONFIRMED }),
    )
    vi.mocked(bookingRepo.updateBookingStatusConditional).mockResolvedValueOnce(1)

    const pdfQrJson = JSON.stringify({
      type: 'BOOKING_TICKET',
      bookingCode: 'BK-20261218-AABBCCDD',
      qrToken: 'extracted-pdf-qr-token',
      sig: 'a'.repeat(64),
    })
    const res = await bookingService.checkInBooking(
      { qrToken: pdfQrJson },
      { userId: 10, role: UserRole.PARTNER },
      fakeReq,
      new Date('2026-12-18T05:00:00.000Z'),
    )
    expect(verifyQrCheckinToken).toHaveBeenCalledWith('extracted-pdf-qr-token')
    expect(res.status).toBe(BookingStatus.CHECKED_IN)
  })

  it('getBookingTicketPdf chặn lịch chưa có qrToken và xuất PDF khi hợp lệ', async () => {
    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({ status: BookingStatus.PENDING_HOLD, ticketInfo: null }),
    )
    await expect(
      bookingService.getBookingTicketPdf(50, { userId: 20, role: UserRole.USER }, fakeReq),
    ).rejects.toThrow(BadRequestError)

    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({ status: BookingStatus.CONFIRMED, ticketInfo: { qrToken: 'valid-qr' } }),
    )
    const pdf = await bookingService.getBookingTicketPdf(
      50,
      { userId: 20, role: UserRole.USER },
      fakeReq,
    )
    expect(generateBookingTicketPdf).toHaveBeenCalledWith(
      expect.objectContaining({ bookingCode: 'BK-20261218-AABBCCDD', qrToken: 'valid-qr' }),
    )
    expect(pdf.filename).toBe('ticket-BK-20261218-AABBCCDD.pdf')
  })

  it('forceCancelBooking với SPLIT_MATCH: khóa TeamMatch trước Booking, tính refundAmount, nhả voucher và báo mọi thành viên', async () => {
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({
        paymentMode: PaymentMode.SPLIT_MATCH,
        status: BookingStatus.PENDING_HOLD,
        paymentStatus: PaymentStatus.PENDING,
      }),
    )
    vi.mocked(bookingRepo.countActiveAttachedOrders).mockResolvedValueOnce(0)
    vi.mocked(bookingRepo.updateBookingStatusConditional).mockResolvedValueOnce(1)
    vi.mocked(bookingRepo.findMatchAndSharesByBookingInTx).mockResolvedValueOnce({
      match: { id: 77 },
      shares: [
        { id: 501, userId: 20, shareAmount: 100_000n, discountAmount: 20_000n, status: PaymentStatus.PAID },
        { id: 502, userId: 21, shareAmount: 100_000n, discountAmount: 0n, status: PaymentStatus.PENDING },
      ],
    })
    vi.mocked(bookingRepo.findPaidBookingPaymentsInTx).mockResolvedValueOnce([
      { userId: 20, splitShareId: 501 },
    ])

    await bookingService.forceCancelBooking(
      50,
      { userId: 10, role: UserRole.PARTNER },
      { reason: 'Sân gặp sự cố điện' },
      fakeReq,
    )

    const lockMatchOrder = vi.mocked(bookingRepo.lockTeamMatchByBookingIdInTx).mock.invocationCallOrder[0]
    const lockBookingOrder = vi.mocked(bookingRepo.lockBookingForUpdate).mock.invocationCallOrder[0]
    expect(lockMatchOrder).toBeLessThan(lockBookingOrder)

    expect(bookingRepo.applyMatchSharesReleaseInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingId: 50,
        matchId: 77,
        pendingShareIds: [502],
        paidRefunds: [{ shareId: 501, userId: 20, refundAmount: 80_000n }],
      }),
      fakeTx,
    )
    expect(releaseVoucherInTx).toHaveBeenCalledWith(fakeTx, { splitShareId: 501 })
    expect(releaseVoucherInTx).toHaveBeenCalledWith(fakeTx, { splitShareId: 502 })
    expect(notifyUser).toHaveBeenCalledWith(
      20,
      expect.objectContaining({
        message: expect.stringContaining('Tiền đã được hoàn vào ví nội bộ của bạn'),
      }),
    )
    expect(notifyUser).toHaveBeenCalledWith(
      21,
      expect.objectContaining({
        message: expect.not.stringContaining('hoàn vào ví nội bộ'),
      }),
    )
  })

  it('forceCancelBooking với SPLIT_MATCH đã trả bù: hoàn tiền về ví người trả bù qua PaymentTransaction và không báo nhầm hoàn tiền cho thành viên chưa đóng', async () => {
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({
        paymentMode: PaymentMode.SPLIT_MATCH,
        status: BookingStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        userId: 20,
      }),
    )
    vi.mocked(bookingRepo.countActiveAttachedOrders).mockResolvedValueOnce(0)
    vi.mocked(bookingRepo.updateBookingStatusConditional).mockResolvedValueOnce(1)
    vi.mocked(bookingRepo.findMatchAndSharesByBookingInTx).mockResolvedValueOnce({
      match: { id: 77 },
      shares: [
        { id: 501, userId: 20, shareAmount: 100_000n, discountAmount: 0n, status: PaymentStatus.PAID },
        { id: 502, userId: 21, shareAmount: 100_000n, discountAmount: 0n, status: PaymentStatus.PAID },
        { id: 503, userId: 22, shareAmount: 100_000n, discountAmount: 0n, status: PaymentStatus.PAID },
      ],
    })
    vi.mocked(bookingRepo.findPaidBookingPaymentsInTx).mockResolvedValueOnce([
      { userId: 20, splitShareId: 501 },
      { userId: 21, splitShareId: 502 },
      { userId: 20, splitShareId: null },
    ])

    await bookingService.forceCancelBooking(
      50,
      { userId: 10, role: UserRole.PARTNER },
      { reason: 'Mưa lớn ngập sân' },
      fakeReq,
    )

    expect(bookingRepo.applyMatchSharesReleaseInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingId: 50,
        matchId: 77,
        pendingShareIds: [],
        paidRefunds: [
          { shareId: 501, userId: 20, refundAmount: 100_000n },
          { shareId: 502, userId: 21, refundAmount: 100_000n },
          { shareId: 503, userId: 20, refundAmount: 100_000n },
        ],
      }),
      fakeTx,
    )
    expect(notifyUser).toHaveBeenCalledWith(
      20,
      expect.objectContaining({
        message: expect.stringContaining('Tiền đã được hoàn vào ví nội bộ của bạn'),
      }),
    )
    expect(notifyUser).toHaveBeenCalledWith(
      21,
      expect.objectContaining({
        message: expect.stringContaining('Tiền đã được hoàn vào ví nội bộ của bạn'),
      }),
    )
    expect(notifyUser).toHaveBeenCalledWith(
      22,
      expect.objectContaining({
        message: expect.not.stringContaining('hoàn vào ví nội bộ'),
      }),
    )
  })

  it('cho phép thành viên phòng ghép kèo SPLIT_MATCH xem ticketInfo và tải vé PDF khi share PAID, chặn người ngoài phòng', async () => {
    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({
        userId: 20,
        paymentMode: PaymentMode.SPLIT_MATCH,
        status: BookingStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        ticketInfo: { qrToken: 'match-qr-token' },
      }),
    )
    vi.mocked(bookingRepo.findMatchParticipantSummaryByBookingId).mockResolvedValueOnce({
      id: 77,
      inviteCode: 'KEO-TEST77',
      hostUserId: 20,
      shares: [
        { userId: 20, status: PaymentStatus.PAID },
        { userId: 35, status: PaymentStatus.PAID },
      ],
    })

    const detail = await bookingService.getBookingDetail(
      50,
      { userId: 35, role: UserRole.USER },
      fakeReq,
    )
    expect(detail.ticketInfo).toEqual({ qrToken: 'match-qr-token' })
    expect(detail.matchInviteCode).toBe('KEO-TEST77')
    expect(detail.user?.phoneNumber).toBeNull()
    expect(detail.platformCommission).toBe(0n)

    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({
        userId: 20,
        paymentMode: PaymentMode.SPLIT_MATCH,
        status: BookingStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        ticketInfo: { qrToken: 'match-qr-token' },
      }),
    )
    vi.mocked(bookingRepo.findMatchParticipantSummaryByBookingId).mockResolvedValueOnce({
      id: 77,
      inviteCode: 'KEO-TEST77',
      hostUserId: 20,
      shares: [
        { userId: 20, status: PaymentStatus.PAID },
        { userId: 35, status: PaymentStatus.PAID },
      ],
    })

    const pdf = await bookingService.getBookingTicketPdf(
      50,
      { userId: 35, role: UserRole.USER },
      fakeReq,
    )
    expect(pdf.filename).toBe('ticket-BK-20261218-AABBCCDD.pdf')

    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({
        userId: 20,
        paymentMode: PaymentMode.SPLIT_MATCH,
        status: BookingStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        ticketInfo: { qrToken: 'match-qr-token' },
      }),
    )
    vi.mocked(bookingRepo.findMatchParticipantSummaryByBookingId).mockResolvedValueOnce({
      id: 77,
      inviteCode: 'KEO-TEST77',
      hostUserId: 20,
      shares: [
        { userId: 20, status: PaymentStatus.PAID },
        { userId: 35, status: PaymentStatus.PAID },
      ],
    })

    await expect(
      bookingService.getBookingDetail(50, { userId: 999, role: UserRole.USER }, fakeReq),
    ).rejects.toThrow(ForbiddenError)
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'Booking',
        targetId: 50,
        userId: 999,
      }),
    )
  })

  it('completeBooking SPLIT_MATCH chỉ thưởng referral cho thành viên tự thanh toán (chặn COVER_REMAINING farming)', async () => {
    vi.mocked(processReferralRewardOnCompletion).mockClear()
    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({
        id: 50,
        userId: 20,
        paymentMode: PaymentMode.SPLIT_MATCH,
        status: BookingStatus.CHECKED_IN,
        paymentStatus: PaymentStatus.PAID,
      }),
    )
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(bookingRepo.lockBookingForUpdate).mockResolvedValueOnce(true)
    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({
        id: 50,
        userId: 20,
        paymentMode: PaymentMode.SPLIT_MATCH,
        status: BookingStatus.CHECKED_IN,
        paymentStatus: PaymentStatus.PAID,
      }),
    )
    vi.mocked(bookingRepo.updateBookingStatusConditional).mockResolvedValueOnce(1)
    vi.mocked(bookingRepo.findMatchAndSharesByBookingInTx).mockResolvedValueOnce({
      match: { id: 77 },
      shares: [
        { id: 501, userId: 20, shareAmount: 100_000n, discountAmount: 0n, status: PaymentStatus.PAID },
        { id: 502, userId: 35, shareAmount: 100_000n, discountAmount: 0n, status: PaymentStatus.PAID },
        { id: 503, userId: 36, shareAmount: 100_000n, discountAmount: 0n, status: PaymentStatus.PAID },
      ],
    })
    // 20 tự trả share 501, 35 tự trả share 502, 20 trả bù (splitShareId=null) cho 36 (share 503)
    vi.mocked(bookingRepo.findPaidBookingPaymentsInTx).mockResolvedValueOnce([
      { userId: 20, splitShareId: 501 },
      { userId: 35, splitShareId: 502 },
      { userId: 20, splitShareId: null },
    ])

    await bookingService.completeBooking(
      50,
      { userId: 10, role: UserRole.PARTNER },
      fakeReq,
    )

    expect(processReferralRewardOnCompletion).toHaveBeenCalledTimes(2)
    expect(processReferralRewardOnCompletion).toHaveBeenCalledWith(20, 100_000n, fakeTx)
    expect(processReferralRewardOnCompletion).toHaveBeenCalledWith(35, 100_000n, fakeTx)
    expect(processReferralRewardOnCompletion).not.toHaveBeenCalledWith(36, expect.anything(), expect.anything())
  })

  it('getMyBookings ẩn ticketInfo và mask PII/tracking của chủ booking cho thành viên SPLIT_MATCH', async () => {
    vi.mocked(bookingRepo.listBookingsByUser).mockResolvedValueOnce({
      totalItems: 2,
      items: [
        makeBookingDetail({
          id: 50,
          userId: 20,
          status: BookingStatus.CONFIRMED,
          ticketInfo: { qrToken: 'secret-owner-qr' },
          voucherCode: 'HOSTVOUCHER',
          sessionId: 'sess-owner',
          utmSource: 'facebook',
          customerNote: 'Ghi chu chu phong',
        }),
        makeBookingDetail({
          id: 51,
          userId: 99,
          status: BookingStatus.CONFIRMED,
          ticketInfo: { qrToken: 'secret-other-qr' },
          voucherCode: 'OTHERVOUCHER',
          platformCommission: 15_000n,
          sessionId: 'sess-other',
          utmSource: 'google',
          utmMedium: 'cpc',
          utmCampaign: 'summer',
          customerNote: 'Ghi chu rieng tu',
        }),
      ],
    })

    const res = await bookingService.getMyBookings(20, { page: 1, limit: 10 })
    expect(bookingRepo.listBookingsByUser).toHaveBeenCalledWith(
      20,
      { status: undefined, search: undefined },
      0,
      10,
    )
    expect(res.items[0].ticketInfo).toBeNull()
    expect(res.items[0].voucherCode).toBe('HOSTVOUCHER')
    expect(res.items[1].ticketInfo).toBeNull()
    expect(res.items[1].user?.phoneNumber).toBeNull()
    expect(res.items[1].voucherCode).toBeNull()
    expect(res.items[1].platformCommission).toBe(0n)
    expect(res.items[1].sessionId).toBeNull()
    expect(res.items[1].utmSource).toBeNull()
    expect(res.items[1].utmMedium).toBeNull()
    expect(res.items[1].utmCampaign).toBeNull()
    expect(res.items[1].customerNote).toBeNull()
  })

  it('getBookingDetail cho thành viên REFUNDED xem chi tiết không kèm qrToken và chặn thành viên FAILED', async () => {
    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({
        userId: 20,
        paymentMode: PaymentMode.SPLIT_MATCH,
        status: BookingStatus.CANCELLED,
        paymentStatus: PaymentStatus.REFUNDED,
        ticketInfo: { qrToken: 'old-qr-token' },
        voucherCode: 'PRIVATE',
        sessionId: 'sess-private',
      }),
    )
    vi.mocked(bookingRepo.findMatchParticipantSummaryByBookingId).mockResolvedValueOnce({
      id: 77,
      inviteCode: 'KEO-TEST77',
      hostUserId: 20,
      shares: [{ userId: 35, status: PaymentStatus.REFUNDED }],
    })

    const refundedDetail = await bookingService.getBookingDetail(
      50,
      { userId: 35, role: UserRole.USER },
      fakeReq,
    )
    expect(refundedDetail.ticketInfo).toBeNull()
    expect(refundedDetail.user?.phoneNumber).toBeNull()
    expect(refundedDetail.voucherCode).toBeNull()
    expect(refundedDetail.sessionId).toBeNull()

    vi.mocked(bookingRepo.findBookingById).mockResolvedValueOnce(
      makeBookingDetail({
        userId: 20,
        paymentMode: PaymentMode.SPLIT_MATCH,
        status: BookingStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        ticketInfo: { qrToken: 'secret-qr-token' },
      }),
    )
    vi.mocked(bookingRepo.findMatchParticipantSummaryByBookingId).mockResolvedValueOnce({
      id: 77,
      inviteCode: 'KEO-TEST77',
      hostUserId: 20,
      shares: [{ userId: 35, status: PaymentStatus.FAILED }],
    })

    await expect(
      bookingService.getBookingDetail(50, { userId: 35, role: UserRole.USER }, fakeReq),
    ).rejects.toThrow(ForbiddenError)
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'Booking',
        targetId: 50,
        userId: 35,
      }),
    )
  })

  it('listVenueBookings truyền search xuống bookingRepo.listBookingsByVenue', async () => {
    vi.mocked(bookingRepo.listBookingsByVenue).mockResolvedValueOnce({
      totalItems: 0,
      items: [],
    })

    const result = await bookingService.listVenueBookings(
      5,
      { page: 1, limit: 15, search: 'BK-2026' },
      { userId: 10, role: UserRole.PARTNER },
    )

    expect(bookingRepo.listBookingsByVenue).toHaveBeenCalledWith(
      5,
      {
        bookingDate: undefined,
        status: undefined,
        courtId: undefined,
        search: 'BK-2026',
      },
      0,
      15,
    )
    expect(result.items).toEqual([])
  })
})
