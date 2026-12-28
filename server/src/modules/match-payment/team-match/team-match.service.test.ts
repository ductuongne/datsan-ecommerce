import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Request } from 'express'
import {
  BookingStatus,
  MatchStatus,
  PaymentMode,
  PaymentStatus,
  Prisma,
  SkillLevel,
  SportType,
  TeamSide,
} from '@/generated/prisma/client'
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
} from '@/common/errors'

vi.mock('@/config/env.config', () => ({
  envConfig: {
    NODE_ENV: 'test',
    SEPAY_ACCOUNT_NUMBER: '123456',
    SEPAY_BANK_CODE: 'MB',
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

vi.mock('@/modules/booking-o2o/booking/booking.service', () => ({
  createBookingInTx: vi.fn(),
  confirmBookingPaidInTx: vi.fn().mockResolvedValue({ updated: true, booking: {} }),
  extendBookingHoldInTx: vi.fn().mockResolvedValue(true),
}))

vi.mock('@/modules/engage-promo/voucher/voucher.service', () => ({
  applyVoucherInTx: vi.fn(),
  releaseVoucherInTx: vi.fn().mockResolvedValue(null),
}))

vi.mock('@/modules/marketplace/order/order.service', () => ({
  expireAttachedPendingOrdersInTx: vi.fn().mockResolvedValue(0),
}))

vi.mock('@/modules/seo-analytics/analytics/analytics.service', () => ({
  recordServerAnalyticsEvent: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('./team-match.repo')

import { prisma } from '@/database/prisma'
import {
  confirmBookingPaidInTx,
  createBookingInTx,
  extendBookingHoldInTx,
} from '@/modules/booking-o2o/booking/booking.service'
import {
  applyVoucherInTx,
  releaseVoucherInTx,
} from '@/modules/engage-promo/voucher/voucher.service'
import { expireAttachedPendingOrdersInTx } from '@/modules/marketplace/order/order.service'
import * as teamMatchRepo from './team-match.repo'
import * as teamMatchService from './team-match.service'
import { createTeamMatchBodySchema } from './team-match.schema'

type MatchDetail = NonNullable<Awaited<ReturnType<typeof teamMatchRepo.findMatchById>>>
type ShareWithContext = NonNullable<Awaited<ReturnType<typeof teamMatchRepo.findShareById>>>

const fakeTx = {
  booking: { updateMany: vi.fn().mockResolvedValue({ count: 1 }), findUnique: vi.fn() },
} as unknown as Prisma.TransactionClient

const fakeReq = {
  method: 'POST',
  originalUrl: '/api/v1/match-payment/team-matches',
  headers: {},
  ip: '127.0.0.1',
} as unknown as Request

function makeMatchDetail(overrides: Partial<MatchDetail> = {}): MatchDetail {
  return {
    id: 10,
    bookingId: null,
    hostUserId: 1,
    hostTeamName: 'FC Q7',
    sportType: SportType.FOOTBALL,
    skillLevel: SkillLevel.INTERMEDIATE,
    province: 'TP. Hồ Chí Minh',
    district: 'Quận 7',
    matchDate: new Date('2026-12-20T00:00:00.000Z'),
    preferredStartTime: new Date('1970-01-01T19:00:00.000Z'),
    preferredEndTime: new Date('1970-01-01T20:00:00.000Z'),
    hostSlots: 4,
    targetSlots: 10,
    currentSlots: 4,
    inviteCode: 'MATCH-20261217-AABBCCDD',
    isPublic: true,
    matchDeadline: new Date('2026-12-20T10:00:00.000Z'),
    status: MatchStatus.WAITING_OPPONENT,
    createdAt: new Date('2026-12-17T08:00:00.000Z'),
    host: { id: 1, fullName: 'Host', avatarUrl: null },
    members: [],
    booking: null,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('team-match.schema & pure helpers', () => {
  it('chặn targetSlots <= hostSlots, tỉnh không hợp lệ và preferredEndTime <= preferredStartTime', () => {
    expect(
      createTeamMatchBodySchema.safeParse({
        hostTeamName: 'FC A',
        sportType: SportType.FOOTBALL,
        skillLevel: SkillLevel.ALL_LEVELS,
        province: 'TP. Hồ Chí Minh',
        district: 'Quận 7',
        matchDate: '2026-12-20',
        preferredStartTime: '19:00',
        preferredEndTime: '20:00',
        hostSlots: 5,
        targetSlots: 5,
        matchDeadline: '2026-12-20T10:00:00.000Z',
      }).success,
    ).toBe(false)

    expect(
      createTeamMatchBodySchema.safeParse({
        hostTeamName: 'FC A',
        sportType: SportType.FOOTBALL,
        skillLevel: SkillLevel.ALL_LEVELS,
        province: 'Tỉnh Ảo',
        district: 'Quận 7',
        matchDate: '2026-12-20',
        preferredStartTime: '19:00',
        preferredEndTime: '18:00',
        hostSlots: 2,
        targetSlots: 6,
        matchDeadline: '2026-12-20T10:00:00.000Z',
      }).success,
    ).toBe(false)
  })

  it('computeSplitShareAmounts chia tiền N người khớp tổng BigInt tuyệt đối', () => {
    const shares = teamMatchService.computeSplitShareAmounts({
      totalAmount: 100_000n,
      targetSlots: 3,
      hostUserId: 1,
      hostSlots: 1,
      members: [
        { userId: 2, slots: 1 },
        { userId: 3, slots: 1 },
      ],
    })

    const sum = shares.reduce((acc, s) => acc + s.shareAmount, 0n)
    expect(sum).toBe(100_000n)
    expect(shares[0]).toMatchObject({ userId: 1, teamSide: TeamSide.HOST_TEAM, shareAmount: 33_334n })
    expect(shares[1]).toMatchObject({ userId: 2, teamSide: TeamSide.GUEST_TEAM, shareAmount: 33_333n })
  })

  it('computeExtendedSplitHoldDeadline gia hạn 2h và chặn trần trước giờ đá 2h (hoặc fallback 15p)', () => {
    const bookingDate = new Date('2026-12-20T00:00:00.000Z')
    const startTime = new Date('1970-01-01T19:00:00.000Z') // 19:00 VN = 12:00 UTC

    // Còn sớm (07:00 UTC = 14:00 VN): gia hạn đúng +2h = 09:00 UTC
    const early = teamMatchService.computeExtendedSplitHoldDeadline(
      new Date('2026-12-20T07:00:00.000Z'),
      bookingDate,
      startTime,
    )
    expect(early?.toISOString()).toBe('2026-12-20T09:00:00.000Z')

    // Gần giờ đá (09:30 UTC, trần 10:00 UTC): chặn trần 10:00 UTC
    const capped = teamMatchService.computeExtendedSplitHoldDeadline(
      new Date('2026-12-20T09:30:00.000Z'),
      bookingDate,
      startTime,
    )
    expect(capped?.toISOString()).toBe('2026-12-20T10:00:00.000Z')

    // Sát giờ đá (< 2h10p, vd 11:00 UTC): fallback min(now + 15p, start - 15p) = 11:15 UTC
    const lastMinute = teamMatchService.computeExtendedSplitHoldDeadline(
      new Date('2026-12-20T11:00:00.000Z'),
      bookingDate,
      startTime,
    )
    expect(lastMinute?.toISOString()).toBe('2026-12-20T11:15:00.000Z')
  })
})

describe('team-match.service - joinMatch & leaveMatch', () => {
  const now = new Date('2026-12-18T00:00:00.000Z')

  it('joinMatch chặn Host tự join, vượt suất, join trùng (P2002) và chuyển MATCHED khi đủ người', async () => {
    vi.mocked(teamMatchRepo.findMatchByInviteCode).mockResolvedValue(makeMatchDetail())
    vi.mocked(prisma.$transaction).mockImplementation(async (cb) => cb(fakeTx))

    vi.mocked(teamMatchRepo.lockMatchForUpdate).mockResolvedValueOnce({
      id: 10,
      bookingId: null,
      hostUserId: 1,
      hostSlots: 4,
      targetSlots: 10,
      currentSlots: 4,
      status: MatchStatus.WAITING_OPPONENT,
      matchDeadline: new Date('2026-12-20T10:00:00.000Z'),
      matchDate: new Date('2026-12-20T00:00:00.000Z'),
    })
    await expect(
      teamMatchService.joinMatch('MATCH-1', 1, { slots: 2 }, now),
    ).rejects.toThrow(BadRequestError)

    vi.mocked(teamMatchRepo.lockMatchForUpdate).mockResolvedValueOnce({
      id: 10,
      bookingId: null,
      hostUserId: 1,
      hostSlots: 4,
      targetSlots: 10,
      currentSlots: 8,
      status: MatchStatus.WAITING_OPPONENT,
      matchDeadline: new Date('2026-12-20T10:00:00.000Z'),
      matchDate: new Date('2026-12-20T00:00:00.000Z'),
    })
    await expect(
      teamMatchService.joinMatch('MATCH-1', 2, { slots: 3 }, now),
    ).rejects.toThrow(BadRequestError)

    vi.mocked(teamMatchRepo.lockMatchForUpdate).mockResolvedValueOnce({
      id: 10,
      bookingId: null,
      hostUserId: 1,
      hostSlots: 4,
      targetSlots: 10,
      currentSlots: 8,
      status: MatchStatus.WAITING_OPPONENT,
      matchDeadline: new Date('2026-12-20T10:00:00.000Z'),
      matchDate: new Date('2026-12-20T00:00:00.000Z'),
    })
    vi.mocked(teamMatchRepo.addMatchMember).mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: '7.10.1',
      }),
    )
    await expect(
      teamMatchService.joinMatch('MATCH-1', 2, { slots: 2 }, now),
    ).rejects.toThrow(ConflictError)

    vi.mocked(teamMatchRepo.lockMatchForUpdate).mockResolvedValueOnce({
      id: 10,
      bookingId: null,
      hostUserId: 1,
      hostSlots: 4,
      targetSlots: 10,
      currentSlots: 8,
      status: MatchStatus.WAITING_OPPONENT,
      matchDeadline: new Date('2026-12-20T10:00:00.000Z'),
      matchDate: new Date('2026-12-20T00:00:00.000Z'),
    })
    vi.mocked(teamMatchRepo.addMatchMember).mockResolvedValueOnce({} as never)
    vi.mocked(teamMatchRepo.updateMatchSlotsAndStatus).mockResolvedValueOnce(
      makeMatchDetail({ currentSlots: 10, status: MatchStatus.MATCHED }),
    )

    const matched = await teamMatchService.joinMatch('MATCH-1', 3, { slots: 2 }, now)
    expect(matched.status).toBe(MatchStatus.MATCHED)
    expect(mockTo).toHaveBeenCalledWith('user:1')
    expect(mockEmit).toHaveBeenCalledWith(
      'match_joined',
      expect.objectContaining({ matchId: 10, currentSlots: 10, status: MatchStatus.MATCHED }),
    )
  })

  it('leaveMatch chặn khi đã có sân và mở lại WAITING_OPPONENT khi rời phòng MATCHED', async () => {
    vi.mocked(prisma.$transaction).mockImplementation(async (cb) => cb(fakeTx))

    vi.mocked(teamMatchRepo.lockMatchForUpdate).mockResolvedValueOnce({
      id: 10,
      bookingId: 50,
      hostUserId: 1,
      hostSlots: 4,
      targetSlots: 10,
      currentSlots: 10,
      status: MatchStatus.MATCHED,
      matchDeadline: new Date('2026-12-20T10:00:00.000Z'),
      matchDate: new Date('2026-12-20T00:00:00.000Z'),
    })
    await expect(teamMatchService.leaveMatch(10, 2, now)).rejects.toThrow(
      BadRequestError,
    )

    vi.mocked(teamMatchRepo.lockMatchForUpdate).mockResolvedValueOnce({
      id: 10,
      bookingId: null,
      hostUserId: 1,
      hostSlots: 4,
      targetSlots: 10,
      currentSlots: 10,
      status: MatchStatus.MATCHED,
      matchDeadline: new Date('2026-12-20T10:00:00.000Z'),
      matchDate: new Date('2026-12-20T00:00:00.000Z'),
    })
    vi.mocked(teamMatchRepo.findMatchMember).mockResolvedValueOnce({
      id: 1,
      teamMatchId: 10,
      userId: 2,
      slots: 3,
      joinedAt: now,
    })
    vi.mocked(teamMatchRepo.updateMatchSlotsAndStatus).mockResolvedValueOnce(
      makeMatchDetail({ currentSlots: 7, status: MatchStatus.WAITING_OPPONENT }),
    )

    const left = await teamMatchService.leaveMatch(10, 2, now)
    expect(left.status).toBe(MatchStatus.WAITING_OPPONENT)
    expect(left.currentSlots).toBe(7)
    expect(mockEmit).toHaveBeenCalledWith(
      'match_left',
      expect.objectContaining({ matchId: 10, userId: 2, currentSlots: 7 }),
    )
  })

  it('cancelMatch emit match_cancelled tới tất cả thành viên sau khi đóng phòng', async () => {
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(teamMatchRepo.lockMatchForUpdate).mockResolvedValueOnce({
      id: 10,
      bookingId: null,
      hostUserId: 1,
      hostSlots: 4,
      targetSlots: 10,
      currentSlots: 6,
      status: MatchStatus.WAITING_OPPONENT,
      matchDeadline: new Date('2026-12-20T10:00:00.000Z'),
      matchDate: new Date('2026-12-20T00:00:00.000Z'),
    })
    vi.mocked(teamMatchRepo.updateMatchSlotsAndStatus).mockResolvedValueOnce(
      makeMatchDetail({
        status: MatchStatus.CANCELLED,
        members: [
          {
            id: 1,
            teamMatchId: 10,
            userId: 2,
            slots: 2,
            joinedAt: now,
            user: { id: 2, fullName: 'Mem 2', avatarUrl: null },
          },
        ],
      }),
    )

    const res = await teamMatchService.cancelMatch(10, 1)
    expect(res.status).toBe(MatchStatus.CANCELLED)
    expect(mockTo).toHaveBeenCalledWith('user:1')
    expect(mockTo).toHaveBeenCalledWith('user:2')
    expect(mockEmit).toHaveBeenCalledWith('match_cancelled', { matchId: 10 })
  })

  it('expireMatchInTx gọi expireAttachedPendingOrdersInTx khi hủy booking PENDING_HOLD', async () => {
    vi.mocked(teamMatchRepo.lockMatchForUpdate).mockResolvedValueOnce({
      id: 10,
      bookingId: 50,
      hostUserId: 1,
      hostSlots: 4,
      targetSlots: 10,
      currentSlots: 10,
      status: MatchStatus.MATCHED,
      matchDeadline: new Date('2026-12-17T00:00:00.000Z'),
      matchDate: new Date('2026-12-20T00:00:00.000Z'),
    })
    vi.mocked(teamMatchRepo.lockBookingForUpdate).mockResolvedValueOnce({
      id: 50,
      status: BookingStatus.PENDING_HOLD,
      holdExpiresAt: new Date('2026-12-17T00:00:00.000Z'),
      bookingDate: new Date('2026-12-20T00:00:00.000Z'),
      startTime: new Date('1970-01-01T19:00:00.000Z'),
    })
    vi.mocked(teamMatchRepo.cancelPendingHoldBookingInTx).mockResolvedValueOnce(1)
    vi.mocked(teamMatchRepo.findMatchByBookingId).mockResolvedValueOnce(
      makeMatchDetail({ id: 10, bookingId: 50 }),
    )
    vi.mocked(teamMatchRepo.findSharesByBooking).mockResolvedValueOnce([])
    vi.mocked(teamMatchRepo.findPaidBookingPaymentsInTx).mockResolvedValueOnce([])

    const res = await teamMatchService.expireMatchInTx(fakeTx, 10, now)
    expect(res).toEqual({ expired: true, cancelledBooking: true })
    expect(expireAttachedPendingOrdersInTx).toHaveBeenCalledWith(fakeTx, 50, now)
  })
})

describe('team-match.service - attachBookingToMatch & split payment hooks', () => {
  const now = new Date('2026-12-20T07:00:00.000Z')

  it('attachBookingToMatch tạo Booking SPLIT_MATCH, sinh N+1 SplitPaymentShare và áp hostVoucherCode', async () => {
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(teamMatchRepo.lockMatchForUpdate).mockResolvedValueOnce({
      id: 10,
      bookingId: null,
      hostUserId: 1,
      hostSlots: 5,
      targetSlots: 10,
      currentSlots: 10,
      status: MatchStatus.MATCHED,
      matchDeadline: new Date('2026-12-20T10:00:00.000Z'),
      matchDate: new Date('2026-12-20T00:00:00.000Z'),
    })
    vi.mocked(teamMatchRepo.findMatchById).mockResolvedValueOnce(
      makeMatchDetail({
        status: MatchStatus.MATCHED,
        hostSlots: 5,
        targetSlots: 10,
        currentSlots: 10,
        members: [
          {
            id: 1,
            teamMatchId: 10,
            userId: 2,
            slots: 5,
            joinedAt: now,
            user: { id: 2, fullName: 'Mem 2', avatarUrl: null },
          },
        ],
      }),
    )
    vi.mocked(createBookingInTx).mockResolvedValueOnce({
      booking: {
        id: 50,
        bookingCode: 'BK-20261220-11223344',
        courtId: 101,
        sportType: SportType.FOOTBALL,
        finalAmount: 200_000n,
        holdExpiresAt: new Date(now.getTime() + 10 * 60_000),
        court: { venue: { ownerId: 99 } },
      } as never,
      venueId: 1,
    })
    vi.mocked(teamMatchRepo.attachBookingConditional).mockResolvedValueOnce(1)
    vi.mocked(teamMatchRepo.createSplitShares).mockResolvedValueOnce([
      {
        id: 501,
        userId: 1,
        shareAmount: 100_000n,
        transferContent: 'SPS50U1AAAA',
      } as never,
      {
        id: 502,
        userId: 2,
        shareAmount: 100_000n,
        transferContent: 'SPS50U2BBBB',
      } as never,
    ])
    vi.mocked(applyVoucherInTx).mockResolvedValueOnce({
      voucherId: 9,
      code: 'HOST20',
      discountAmount: 20_000n,
      finalAmount: 80_000n,
      redemption: {} as never,
    })
    vi.mocked(teamMatchRepo.findMatchById).mockResolvedValueOnce(
      makeMatchDetail({ bookingId: 50, status: MatchStatus.MATCHED }),
    )

    await teamMatchService.attachBookingToMatch(
      10,
      1,
      { courtId: 101, startTime: '19:00', endTime: '20:00', hostVoucherCode: 'HOST20' },
      fakeReq,
      now,
    )

    expect(createBookingInTx).toHaveBeenCalledWith(
      fakeTx,
      expect.objectContaining({ paymentMode: PaymentMode.SPLIT_MATCH }),
      fakeReq,
    )
    expect(applyVoucherInTx).toHaveBeenCalledWith(
      fakeTx,
      expect.objectContaining({
        targetType: 'SPLIT_SHARE',
        slotStartTime: '19:00',
        slotEndTime: '20:00',
        target: { splitShareId: 501 },
      }),
      fakeReq,
    )
    expect(mockEmit).toHaveBeenCalledWith(
      'match_booking_attached',
      expect.objectContaining({ matchId: 10, bookingId: 50 }),
    )
  })

  it('attachBookingToMatch chặn gắn cụm sân thuộc sở hữu của thành viên trong phòng ghép đội', async () => {
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(teamMatchRepo.lockMatchForUpdate).mockResolvedValueOnce({
      id: 10,
      bookingId: null,
      hostUserId: 1,
      hostSlots: 5,
      targetSlots: 10,
      currentSlots: 10,
      status: MatchStatus.MATCHED,
      matchDeadline: new Date('2026-12-20T10:00:00.000Z'),
      matchDate: new Date('2026-12-20T00:00:00.000Z'),
    })
    vi.mocked(teamMatchRepo.findMatchById).mockResolvedValueOnce(
      makeMatchDetail({
        status: MatchStatus.MATCHED,
        hostSlots: 5,
        targetSlots: 10,
        currentSlots: 10,
        members: [
          {
            id: 1,
            teamMatchId: 10,
            userId: 2,
            slots: 5,
            joinedAt: now,
            user: { id: 2, fullName: 'Mem 2', avatarUrl: null },
          },
        ],
      }),
    )
    vi.mocked(createBookingInTx).mockResolvedValueOnce({
      booking: {
        id: 50,
        bookingCode: 'BK-20261220-11223344',
        courtId: 101,
        sportType: SportType.FOOTBALL,
        finalAmount: 200_000n,
        holdExpiresAt: new Date(now.getTime() + 10 * 60_000),
        court: { venue: { ownerId: 2 } },
      } as never,
      venueId: 1,
    })

    await expect(
      teamMatchService.attachBookingToMatch(
        10,
        1,
        { courtId: 101, startTime: '19:00', endTime: '20:00' },
        fakeReq,
        now,
      ),
    ).rejects.toThrow(BadRequestError)
    expect(teamMatchRepo.attachBookingConditional).not.toHaveBeenCalled()
  })

  it('markSplitSharePaidInTx: Host đóng kích hoạt gia hạn 2h; người cuối đóng confirmBookingPaidInTx', async () => {
    const shareHost = {
      id: 501,
      bookingId: 50,
      teamSide: TeamSide.HOST_TEAM,
      booking: {
        id: 50,
        bookingDate: new Date('2026-12-20T00:00:00.000Z'),
        startTime: new Date('1970-01-01T19:00:00.000Z'),
        status: BookingStatus.PENDING_HOLD,
        holdExpiresAt: new Date('2026-12-20T07:10:00.000Z'),
      },
    } as unknown as ShareWithContext

    vi.mocked(teamMatchRepo.findShareById).mockResolvedValueOnce(shareHost)
    vi.mocked(teamMatchRepo.lockBookingForUpdate).mockResolvedValueOnce({
      id: 50,
      status: BookingStatus.PENDING_HOLD,
      holdExpiresAt: new Date('2026-12-20T07:10:00.000Z'),
      bookingDate: new Date('2026-12-20T00:00:00.000Z'),
      startTime: new Date('1970-01-01T19:00:00.000Z'),
    })
    vi.mocked(teamMatchRepo.updateShareConditional).mockResolvedValueOnce(1)
    vi.mocked(teamMatchRepo.findSharesByBooking).mockResolvedValueOnce([
      { id: 501, status: PaymentStatus.PAID } as never,
      { id: 502, status: PaymentStatus.PENDING } as never,
    ])

    const hostPaid = await teamMatchService.markSplitSharePaidInTx(fakeTx, 501, now)
    expect(hostPaid.bookingConfirmed).toBe(false)
    expect(hostPaid.extendedHoldUntil).toEqual(new Date('2026-12-20T09:00:00.000Z'))
    expect(extendBookingHoldInTx).toHaveBeenCalledWith(
      fakeTx,
      50,
      new Date('2026-12-20T09:00:00.000Z'),
    )

    vi.mocked(teamMatchRepo.findShareById).mockResolvedValueOnce({
      ...shareHost,
      id: 502,
      teamSide: TeamSide.GUEST_TEAM,
    })
    vi.mocked(teamMatchRepo.lockBookingForUpdate).mockResolvedValueOnce({
      id: 50,
      status: BookingStatus.PENDING_HOLD,
      holdExpiresAt: new Date('2026-12-20T07:10:00.000Z'),
      bookingDate: new Date('2026-12-20T00:00:00.000Z'),
      startTime: new Date('1970-01-01T19:00:00.000Z'),
    })
    vi.mocked(teamMatchRepo.updateShareConditional).mockResolvedValueOnce(1)
    vi.mocked(teamMatchRepo.findSharesByBooking).mockResolvedValueOnce([
      { id: 501, status: PaymentStatus.PAID } as never,
      { id: 502, status: PaymentStatus.PAID } as never,
    ])

    const lastPaid = await teamMatchService.markSplitSharePaidInTx(fakeTx, 502, now)
    expect(lastPaid.bookingConfirmed).toBe(true)
    expect(confirmBookingPaidInTx).toHaveBeenCalledWith(fakeTx, 50, now)
  })

  it('markRemainingSharesPaidByHostInTx chốt sân ngay và từ chối nếu không phải Host', async () => {
    vi.mocked(teamMatchRepo.findMatchById).mockResolvedValueOnce(
      makeMatchDetail({ id: 10, hostUserId: 1, bookingId: 50, booking: {} as never }),
    )
    await expect(
      teamMatchService.markRemainingSharesPaidByHostInTx(fakeTx, 10, 99, now),
    ).rejects.toThrow(ForbiddenError)

    vi.mocked(teamMatchRepo.findMatchById).mockResolvedValueOnce(
      makeMatchDetail({ id: 10, hostUserId: 1, bookingId: 50, booking: {} as never }),
    )
    vi.mocked(teamMatchRepo.lockBookingForUpdate).mockResolvedValueOnce({
      id: 50,
      status: BookingStatus.PENDING_HOLD,
      holdExpiresAt: new Date('2026-12-20T07:10:00.000Z'),
      bookingDate: new Date('2026-12-20T00:00:00.000Z'),
      startTime: new Date('1970-01-01T19:00:00.000Z'),
    })
    vi.mocked(teamMatchRepo.findSharesByBooking).mockResolvedValueOnce([
      {
        id: 502,
        userId: 2,
        status: PaymentStatus.PENDING,
        shareAmount: 100_000n,
        discountAmount: 0n,
        expiresAt: new Date(now.getTime() + 10 * 60_000),
      } as never,
    ])
    vi.mocked(teamMatchRepo.markSharesPaidBatchInTx).mockResolvedValueOnce(1)

    const res = await teamMatchService.markRemainingSharesPaidByHostInTx(fakeTx, 10, 1, now)
    expect(teamMatchRepo.markSharesPaidBatchInTx).toHaveBeenCalledWith([502], now, fakeTx)
    expect(res).toEqual({
      bookingId: 50,
      paidShareCount: 1,
      totalCoveredAmount: 100_000n,
      participantIds: [2],
    })
    expect(confirmBookingPaidInTx).toHaveBeenCalledWith(fakeTx, 50, now)
  })

  it('markRemainingSharesPaidByHostInTx chặn khi có share FAILED/REFUNDED hoặc hết hạn', async () => {
    vi.mocked(teamMatchRepo.findMatchById).mockResolvedValueOnce(
      makeMatchDetail({ id: 10, hostUserId: 1, bookingId: 50, booking: {} as never }),
    )
    vi.mocked(teamMatchRepo.lockBookingForUpdate).mockResolvedValueOnce({
      id: 50,
      status: BookingStatus.PENDING_HOLD,
      holdExpiresAt: new Date(now.getTime() + 10 * 60_000),
      bookingDate: new Date('2026-12-20T00:00:00.000Z'),
      startTime: new Date('1970-01-01T19:00:00.000Z'),
    })
    vi.mocked(teamMatchRepo.findSharesByBooking).mockResolvedValueOnce([
      {
        id: 501,
        userId: 1,
        status: PaymentStatus.FAILED,
        shareAmount: 100_000n,
        discountAmount: 0n,
        expiresAt: new Date(now.getTime() + 10 * 60_000),
      } as never,
      {
        id: 502,
        userId: 2,
        status: PaymentStatus.PENDING,
        shareAmount: 100_000n,
        discountAmount: 0n,
        expiresAt: new Date(now.getTime() + 10 * 60_000),
      } as never,
    ])
    await expect(
      teamMatchService.markRemainingSharesPaidByHostInTx(fakeTx, 10, 1, now),
    ).rejects.toThrow(ConflictError)

    vi.mocked(teamMatchRepo.findMatchById).mockResolvedValueOnce(
      makeMatchDetail({ id: 10, hostUserId: 1, bookingId: 50, booking: {} as never }),
    )
    vi.mocked(teamMatchRepo.lockBookingForUpdate).mockResolvedValueOnce({
      id: 50,
      status: BookingStatus.PENDING_HOLD,
      holdExpiresAt: new Date(now.getTime() + 10 * 60_000),
      bookingDate: new Date('2026-12-20T00:00:00.000Z'),
      startTime: new Date('1970-01-01T19:00:00.000Z'),
    })
    vi.mocked(teamMatchRepo.findSharesByBooking).mockResolvedValueOnce([
      {
        id: 502,
        userId: 2,
        status: PaymentStatus.PENDING,
        shareAmount: 100_000n,
        discountAmount: 0n,
        expiresAt: new Date(now.getTime() - 1000),
      } as never,
    ])
    await expect(
      teamMatchService.markRemainingSharesPaidByHostInTx(fakeTx, 10, 1, now),
    ).rejects.toThrow(ConflictError)
  })

  it('expireSplitShareInTx khóa Booking trước khi update share và bỏ qua khi booking đã CONFIRMED', async () => {
    vi.mocked(teamMatchRepo.lockBookingForUpdate).mockClear()
    vi.mocked(teamMatchRepo.updateShareConditional).mockClear()

    vi.mocked(teamMatchRepo.findShareById).mockResolvedValueOnce({
      id: 502,
      bookingId: 50,
      status: PaymentStatus.PENDING,
    } as never)
    vi.mocked(teamMatchRepo.lockBookingForUpdate).mockResolvedValueOnce({
      id: 50,
      status: BookingStatus.CONFIRMED,
      holdExpiresAt: null,
      bookingDate: new Date('2026-12-20T00:00:00.000Z'),
      startTime: new Date('1970-01-01T19:00:00.000Z'),
    })
    expect(await teamMatchService.expireSplitShareInTx(fakeTx, 502, now)).toEqual({
      expired: false,
    })
    expect(teamMatchRepo.updateShareConditional).not.toHaveBeenCalled()

    vi.mocked(teamMatchRepo.findShareById).mockResolvedValueOnce({
      id: 502,
      bookingId: 50,
      status: PaymentStatus.PENDING,
    } as never)
    vi.mocked(teamMatchRepo.lockBookingForUpdate).mockResolvedValueOnce({
      id: 50,
      status: BookingStatus.PENDING_HOLD,
      holdExpiresAt: new Date(now.getTime() + 10 * 60_000),
      bookingDate: new Date('2026-12-20T00:00:00.000Z'),
      startTime: new Date('1970-01-01T19:00:00.000Z'),
    })
    vi.mocked(teamMatchRepo.updateShareConditional).mockResolvedValueOnce(1)
    expect(await teamMatchService.expireSplitShareInTx(fakeTx, 502, now)).toEqual({
      expired: true,
    })
    const lockOrder = vi.mocked(teamMatchRepo.lockBookingForUpdate).mock.invocationCallOrder[1]
    const updateOrder = vi.mocked(teamMatchRepo.updateShareConditional).mock.invocationCallOrder[0]
    expect(lockOrder).toBeLessThan(updateOrder)
  })

  it('releaseMatchBookingInTx hoàn ví phần đã đóng, hủy phần PENDING, nhả voucher và gỡ bookingId', async () => {
    vi.mocked(teamMatchRepo.findMatchByBookingId).mockResolvedValueOnce(
      makeMatchDetail({ id: 10, bookingId: 50 }),
    )
    vi.mocked(teamMatchRepo.findSharesByBooking).mockResolvedValueOnce([
      {
        id: 501,
        userId: 1,
        shareAmount: 100_000n,
        discountAmount: 20_000n,
        status: PaymentStatus.PAID,
      } as never,
      {
        id: 502,
        userId: 2,
        shareAmount: 100_000n,
        discountAmount: 0n,
        status: PaymentStatus.PENDING,
      } as never,
    ])
    vi.mocked(teamMatchRepo.findPaidBookingPaymentsInTx).mockResolvedValueOnce([
      { userId: 1, splitShareId: 501 },
    ])
    vi.mocked(teamMatchRepo.updateShareConditional).mockResolvedValue(1)

    await teamMatchService.releaseMatchBookingInTx(fakeTx, 50, 'Hết hạn giữ chỗ')

    expect(teamMatchRepo.refundShareToWalletInTx).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 1, shareId: 501, refundAmount: 80_000n }),
      fakeTx,
    )
    expect(releaseVoucherInTx).toHaveBeenCalledTimes(2)
    expect(teamMatchRepo.detachBooking).toHaveBeenCalledWith(10, 50, fakeTx)
  })

  it('releaseMatchBookingInTx hoàn ví về người trả bù từ PaymentTransaction (splitShareId = null)', async () => {
    vi.mocked(teamMatchRepo.findMatchByBookingId).mockResolvedValueOnce(
      makeMatchDetail({ id: 10, bookingId: 50 }),
    )
    vi.mocked(teamMatchRepo.findSharesByBooking).mockResolvedValueOnce([
      { id: 501, userId: 2, shareAmount: 100_000n, discountAmount: 0n, status: PaymentStatus.PAID } as never,
      { id: 502, userId: 3, shareAmount: 100_000n, discountAmount: 10_000n, status: PaymentStatus.PAID } as never,
    ])
    vi.mocked(teamMatchRepo.findPaidBookingPaymentsInTx).mockResolvedValueOnce([
      { userId: 1, splitShareId: null },
    ])
    vi.mocked(teamMatchRepo.updateShareConditional).mockResolvedValue(1)

    await teamMatchService.releaseMatchBookingInTx(fakeTx, 50, 'Hết hạn giữ chỗ')

    expect(teamMatchRepo.refundShareToWalletInTx).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ userId: 1, shareId: 501, refundAmount: 100_000n }),
      fakeTx,
    )
    expect(teamMatchRepo.refundShareToWalletInTx).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ userId: 1, shareId: 502, refundAmount: 90_000n }),
      fakeTx,
    )
  })

  it('releaseMatchBookingInTx fallback về share.userId khi không tìm thấy giao dịch PaymentTransaction', async () => {
    vi.mocked(teamMatchRepo.findMatchByBookingId).mockResolvedValueOnce(
      makeMatchDetail({ id: 10, bookingId: 50 }),
    )
    vi.mocked(teamMatchRepo.findSharesByBooking).mockResolvedValueOnce([
      { id: 501, userId: 2, shareAmount: 100_000n, discountAmount: 0n, status: PaymentStatus.PAID } as never,
    ])
    vi.mocked(teamMatchRepo.findPaidBookingPaymentsInTx).mockResolvedValueOnce([])
    vi.mocked(teamMatchRepo.updateShareConditional).mockResolvedValue(1)

    await teamMatchService.releaseMatchBookingInTx(fakeTx, 50, 'Hết hạn giữ chỗ')

    expect(teamMatchRepo.refundShareToWalletInTx).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 2, shareId: 501, refundAmount: 100_000n }),
      fakeTx,
    )
  })
})
