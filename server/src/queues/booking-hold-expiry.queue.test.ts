import { describe, it, expect, vi, beforeEach } from 'vitest'
import { BookingStatus, PaymentMode, Prisma } from '@/generated/prisma/client'

const { scheduleMock } = vi.hoisted(() => ({
  scheduleMock: vi.fn(),
}))

vi.mock('node-cron', () => ({
  default: { schedule: scheduleMock },
}))

vi.mock('@/common/logger', () => ({
  createLogger: () => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}))

vi.mock('@/database/redis', () => ({
  setNxWithTtl: vi.fn(),
  releaseLockIfMatch: vi.fn().mockResolvedValue(true),
}))

vi.mock('@/database/prisma', () => ({
  prisma: { $transaction: vi.fn() },
}))

const mockEmit = vi.fn()
const mockTo = vi.fn(() => ({ emit: mockEmit }))
vi.mock('@/common/websocket', () => ({
  getIO: vi.fn(() => ({ to: mockTo })),
}))

vi.mock('@/modules/booking-o2o/booking/booking.repo', () => ({
  findExpiredHolds: vi.fn(),
}))

vi.mock('@/modules/booking-o2o/booking/booking.service', () => ({
  expireBookingHoldInTx: vi.fn(),
}))

vi.mock('@/modules/match-payment/team-match/team-match.repo', () => ({
  findMatchesByBookingIds: vi.fn().mockResolvedValue([]),
  lockMatchForUpdate: vi.fn().mockResolvedValue(null),
}))

vi.mock('@/modules/marketplace/order/order.repo', () => ({
  findAttachedPendingOrdersByBooking: vi.fn().mockResolvedValue([]),
}))

vi.mock('@/modules/match-payment/team-match/team-match.service', () => ({
  releaseMatchBookingInTx: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/modules/marketplace/order/order.service', () => ({
  expireUnpaidOrderInTx: vi.fn().mockResolvedValue({ expired: false }),
}))

import { prisma } from '@/database/prisma'
import { releaseLockIfMatch, setNxWithTtl } from '@/database/redis'
import { findExpiredHolds } from '@/modules/booking-o2o/booking/booking.repo'
import { expireBookingHoldInTx } from '@/modules/booking-o2o/booking/booking.service'
import { findMatchesByBookingIds } from '@/modules/match-payment/team-match/team-match.repo'
import { releaseMatchBookingInTx } from '@/modules/match-payment/team-match/team-match.service'
import {
  runBookingHoldExpiryJob,
  startBookingHoldExpiryCron,
} from './booking-hold-expiry.queue'

const fakeTx = {
  order: { findMany: vi.fn().mockResolvedValue([]) },
} as unknown as Prisma.TransactionClient

beforeEach(() => {
  vi.clearAllMocks()
})

describe('booking-hold-expiry.queue', () => {
  it('bỏ qua nếu không lấy được khóa Redis hoặc Redis lỗi', async () => {
    vi.mocked(setNxWithTtl).mockResolvedValueOnce(false)
    expect(await runBookingHoldExpiryJob()).toEqual({
      skipped: true,
      scannedCount: 0,
      expiredCount: 0,
      failedCount: 0,
    })

    vi.mocked(setNxWithTtl).mockRejectedValueOnce(new Error('Redis down'))
    expect((await runBookingHoldExpiryJob()).skipped).toBe(true)
    expect(releaseLockIfMatch).not.toHaveBeenCalled()
  })

  it('hủy giữ chỗ FULL_PAYMENT & SPLIT_MATCH (gọi releaseMatchBookingInTx), emit và cô lập lỗi', async () => {
    const now = new Date('2026-12-18T10:00:00.000Z')
    vi.mocked(setNxWithTtl).mockResolvedValueOnce(true)
    vi.mocked(findExpiredHolds).mockResolvedValueOnce([
      {
        id: 1,
        bookingCode: 'BK-1',
        userId: 10,
        courtId: 101,
        bookingDate: new Date('2026-12-18T00:00:00.000Z'),
        startTime: new Date('1970-01-01T17:00:00.000Z'),
        endTime: new Date('1970-01-01T18:00:00.000Z'),
        paymentMode: PaymentMode.FULL_PAYMENT,
        court: { venueId: 5 },
      },
      {
        id: 2,
        bookingCode: 'BK-2',
        userId: 20,
        courtId: 102,
        bookingDate: new Date('2026-12-18T00:00:00.000Z'),
        startTime: new Date('1970-01-01T19:00:00.000Z'),
        endTime: new Date('1970-01-01T20:00:00.000Z'),
        paymentMode: PaymentMode.SPLIT_MATCH,
        court: { venueId: 5 },
      },
      {
        id: 3,
        bookingCode: 'BK-3',
        userId: 30,
        courtId: 103,
        bookingDate: new Date('2026-12-18T00:00:00.000Z'),
        startTime: new Date('1970-01-01T20:00:00.000Z'),
        endTime: new Date('1970-01-01T21:00:00.000Z'),
        paymentMode: PaymentMode.FULL_PAYMENT,
        court: { venueId: 5 },
      },
    ])

    vi.mocked(findMatchesByBookingIds).mockResolvedValueOnce([
      {
        id: 99,
        bookingId: 2,
        hostUserId: 20,
        members: [{ userId: 21 }],
      },
    ])

    vi.mocked(prisma.$transaction)
      .mockImplementationOnce(async (cb) => cb(fakeTx))
      .mockImplementationOnce(async (cb) => cb(fakeTx))
      .mockRejectedValueOnce(new Error('DB error'))

    vi.mocked(expireBookingHoldInTx)
      .mockResolvedValueOnce({ expired: true })
      .mockResolvedValueOnce({ expired: true })

    const summary = await runBookingHoldExpiryJob(now)

    expect(summary).toEqual({
      skipped: false,
      scannedCount: 3,
      expiredCount: 2,
      failedCount: 1,
    })
    expect(releaseMatchBookingInTx).toHaveBeenCalledWith(
      fakeTx,
      2,
      'Hết thời gian giữ chỗ thanh toán',
    )
    expect(mockEmit).toHaveBeenCalledWith(
      'court_slot_updated',
      expect.objectContaining({ status: BookingStatus.CANCELLED }),
    )
    expect(mockTo).toHaveBeenCalledWith('user:21')
    expect(releaseLockIfMatch).toHaveBeenCalledWith(
      'cron:lock:booking-hold-expiry',
      expect.any(String),
    )
  })

  it('startBookingHoldExpiryCron đăng ký lịch * * * * *', () => {
    const fakeTask = { stop: vi.fn() }
    scheduleMock.mockReturnValue(fakeTask)
    const task = startBookingHoldExpiryCron()
    expect(scheduleMock).toHaveBeenCalledWith('* * * * *', expect.any(Function))
    expect(task).toBe(fakeTask)
  })
})
