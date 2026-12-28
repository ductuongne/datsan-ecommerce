import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Request } from 'express'
import {
  BookingStatus,
  EventType,
  OrderStatus,
  PaymentMode,
  PaymentStatus,
  Prisma,
  SecurityActionType,
  UserRole,
} from '@/generated/prisma/client'
import {
  BadRequestError,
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

vi.mock('@/middlewares/interceptors/audit-log.interceptor', () => ({
  recordSecurityAuditLog: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/modules/seo-analytics/analytics/analytics.service', () => ({
  recordServerAnalyticsEvent: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/modules/booking-o2o/booking/booking.service', () => ({
  confirmBookingPaidInTx: vi.fn().mockResolvedValue({ updated: true, booking: {} }),
}))

vi.mock('@/modules/engage-promo/referral/referral.service', () => ({
  markReferralFirstPaymentInTx: vi.fn().mockResolvedValue(false),
}))

vi.mock('@/modules/engage-promo/notification/notification.service', () => ({
  notifyAdmins: vi.fn(),
}))

vi.mock('@/modules/match-payment/team-match/team-match.service', () => ({
  markSplitSharePaidInTx: vi.fn().mockResolvedValue({
    updated: true,
    bookingConfirmed: false,
    extendedHoldUntil: null,
  }),
  markRemainingSharesPaidByHostInTx: vi.fn().mockResolvedValue({
    bookingId: 50,
    paidShareCount: 2,
    totalCoveredAmount: 100_000n,
  }),
}))

vi.mock('@/common/helpers/pdf.helper', () => ({
  verifyDocumentSignature: vi.fn(),
}))

vi.mock('./payment.repo')

import { envConfig } from '@/config/env.config'
import { prisma } from '@/database/prisma'
import { verifyDocumentSignature } from '@/common/helpers/pdf.helper'
import { recordServerAnalyticsEvent } from '@/modules/seo-analytics/analytics/analytics.service'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import { confirmBookingPaidInTx } from '@/modules/booking-o2o/booking/booking.service'
import { markReferralFirstPaymentInTx } from '@/modules/engage-promo/referral/referral.service'
import { notifyAdmins } from '@/modules/engage-promo/notification/notification.service'
import {
  markRemainingSharesPaidByHostInTx,
  markSplitSharePaidInTx,
} from '@/modules/match-payment/team-match/team-match.service'
import * as paymentRepo from './payment.repo'
import * as paymentService from './payment.service'

const fakeTx = {} as unknown as Prisma.TransactionClient
const fakeReq = {
  method: 'POST',
  originalUrl: '/api/v1/match-payment/payments/wallet',
  headers: {},
  ip: '127.0.0.1',
} as unknown as Request

beforeEach(() => {
  vi.clearAllMocks()
})

describe('payment.service - parseTransferContent', () => {
  it('nhận diện đúng BK/ORD (kể cả mất dấu -), SPS, SPSA, GOPB, NAPVI và bỏ qua nội dung lạ', () => {
    expect(paymentService.parseTransferContent('Thanh toan BK-20261218-AABB1122')).toEqual({
      kind: 'BOOKING',
      bookingCode: 'BK-20261218-AABB1122',
    })
    expect(paymentService.parseTransferContent('BK20261218AABB1122')).toEqual({
      kind: 'BOOKING',
      bookingCode: 'BK-20261218-AABB1122',
    })
    expect(paymentService.parseTransferContent('ORD20261218CCDD3344')).toEqual({
      kind: 'ORDER',
      orderCode: 'ORD-20261218-CCDD3344',
    })
    expect(paymentService.parseTransferContent('SPS50U12AB34')).toEqual({
      kind: 'SPLIT_SHARE',
      transferContent: 'SPS50U12AB34',
    })
    expect(paymentService.parseTransferContent('CK CHIASEED01G')).toEqual({
      kind: 'SPLIT_SHARE',
      transferContent: 'CHIASEED01G',
    })
    expect(paymentService.parseTransferContent('SPSA50FF00')).toEqual({
      kind: 'COVER_REMAINING',
      bookingId: 50,
    })
    expect(paymentService.parseTransferContent('GOPB50O88')).toEqual({
      kind: 'COMBINED',
      bookingId: 50,
      orderId: 88,
    })
    expect(paymentService.parseTransferContent('NAPVI20XA1B2C3')).toEqual({
      kind: 'WALLET_TOPUP',
      userId: 20,
    })
    expect(paymentService.parseTransferContent('BK26SEED01')).toEqual({
      kind: 'BOOKING',
      bookingCode: 'BK26SEED01',
    })
    expect(paymentService.parseTransferContent('DH26SEED01')).toEqual({
      kind: 'ORDER',
      orderCode: 'DH26SEED01',
    })
    expect(paymentService.parseTransferContent('Chuyen khoan cafe')).toBeNull()
  })
})

describe('payment.service - payWithWallet', () => {
  const now = new Date('2026-12-18T08:00:00.000Z')

  it('thanh toán Booking thành công, trừ ví atomic, thưởng giới thiệu, ghi audit và emit sau commit', async () => {
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(paymentRepo.findBookingForPayment).mockResolvedValueOnce({
      id: 50,
      bookingCode: 'BK-20261218-AABB1122',
      userId: 20,
      courtId: 101,
      bookingDate: new Date('2026-12-18T00:00:00.000Z'),
      startTime: new Date('1970-01-01T18:00:00.000Z'),
      endTime: new Date('1970-01-01T19:00:00.000Z'),
      finalAmount: 100_000n,
      paymentMode: PaymentMode.FULL_PAYMENT,
      paymentStatus: PaymentStatus.PENDING,
      status: BookingStatus.PENDING_HOLD,
      holdExpiresAt: new Date(now.getTime() + 5 * 60_000),
      user: { email: 'user20@test.com', fullName: 'User 20' },
      court: { venueId: 1, name: 'Sân 1', venue: { name: 'Cụm Sân A' } },
    })
    vi.mocked(paymentRepo.deductWalletAtomic).mockResolvedValueOnce(1)
    vi.mocked(paymentRepo.createPaymentTransaction).mockResolvedValueOnce({
      id: 901,
    } as never)

    await paymentService.payWithWallet(20, { bookingId: 50 }, fakeReq, now)

    expect(paymentRepo.deductWalletAtomic).toHaveBeenCalledWith(20, 100_000n, fakeTx)
    expect(confirmBookingPaidInTx).toHaveBeenCalledWith(fakeTx, 50, now)
    expect(markReferralFirstPaymentInTx).toHaveBeenCalledWith(20, 100_000n, fakeTx)
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ actionType: SecurityActionType.WALLET_DEDUCT }),
    )
    expect(mockEmit).toHaveBeenCalledWith(
      'payment_success',
      expect.objectContaining({ transactionId: 901, bookingId: 50 }),
    )
  })

  it('hỗ trợ đơn 0đ không trừ ví, chặn thiếu số dư, chặn ABAC, chặn SPLIT_MATCH booking', async () => {
    vi.mocked(prisma.$transaction).mockImplementation(async (cb) => cb(fakeTx))

    vi.mocked(paymentRepo.findOrderForPayment).mockResolvedValueOnce({
      id: 88,
      orderCode: 'ORD-20261218-CCDD3344',
      userId: 20,
      shopId: 5,
      bookingId: null,
      shippingDistrict: 'Quận 1',
      finalTotal: 0n,
      paymentStatus: PaymentStatus.PENDING,
      status: OrderStatus.PENDING,
      sessionId: null,
      utmSource: null,
      utmMedium: null,
      utmCampaign: null,
      user: { email: 'user20@test.com', fullName: 'User 20' },
      venue: null,
      booking: null,
      items: [],
    })
    vi.mocked(paymentRepo.createPaymentTransaction).mockResolvedValueOnce({
      id: 902,
    } as never)
    vi.mocked(paymentRepo.markOrderPaymentPaid).mockResolvedValueOnce(1)
    await paymentService.payWithWallet(20, { orderId: 88 }, fakeReq, now)
    expect(paymentRepo.deductWalletAtomic).not.toHaveBeenCalled()
    expect(paymentRepo.markOrderPaymentPaid).toHaveBeenCalledWith(88, fakeTx)

    vi.mocked(paymentRepo.findOrderForPayment).mockResolvedValueOnce({
      id: 88,
      orderCode: 'ORD-20261218-CCDD3344',
      userId: 99,
      shopId: 5,
      bookingId: null,
      shippingDistrict: 'Quận 1',
      finalTotal: 50_000n,
      paymentStatus: PaymentStatus.PENDING,
      status: OrderStatus.PENDING,
      sessionId: null,
      utmSource: null,
      utmMedium: null,
      utmCampaign: null,
      user: { email: 'user99@test.com', fullName: 'User 99' },
      venue: null,
      booking: null,
      items: [],
    })
    await expect(
      paymentService.payWithWallet(20, { orderId: 88 }, fakeReq, now),
    ).rejects.toThrow(ForbiddenError)
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ actionType: SecurityActionType.ABAC_DENIED }),
    )

    vi.mocked(paymentRepo.findBookingForPayment).mockResolvedValueOnce({
      id: 50,
      bookingCode: 'BK-20261218-AABB1122',
      userId: 20,
      courtId: 101,
      bookingDate: new Date('2026-12-18T00:00:00.000Z'),
      startTime: new Date('1970-01-01T18:00:00.000Z'),
      endTime: new Date('1970-01-01T19:00:00.000Z'),
      finalAmount: 100_000n,
      paymentMode: PaymentMode.SPLIT_MATCH,
      paymentStatus: PaymentStatus.PENDING,
      status: BookingStatus.PENDING_HOLD,
      holdExpiresAt: new Date(now.getTime() + 5 * 60_000),
      user: { email: 'user20@test.com', fullName: 'User 20' },
      court: { venueId: 1, name: 'Sân 1', venue: { name: 'Cụm Sân A' } },
    })
    await expect(
      paymentService.payWithWallet(20, { bookingId: 50 }, fakeReq, now),
    ).rejects.toThrow(BadRequestError)

    vi.mocked(paymentRepo.findOrderForPayment).mockResolvedValueOnce({
      id: 88,
      orderCode: 'ORD-20261218-CCDD3344',
      userId: 20,
      shopId: 5,
      bookingId: null,
      shippingDistrict: 'Quận 1',
      finalTotal: 50_000n,
      paymentStatus: PaymentStatus.PENDING,
      status: OrderStatus.PENDING,
      sessionId: null,
      utmSource: null,
      utmMedium: null,
      utmCampaign: null,
      user: { email: 'user20@test.com', fullName: 'User 20' },
      venue: null,
      booking: null,
      items: [],
    })
    vi.mocked(paymentRepo.markOrderPaymentPaid).mockResolvedValueOnce(1)
    vi.mocked(paymentRepo.deductWalletAtomic).mockResolvedValueOnce(0)
    await expect(
      paymentService.payWithWallet(20, { orderId: 88 }, fakeReq, now),
    ).rejects.toThrow(BadRequestError)
  })

  it('xử lý splitShareId kích hoạt match_hold_extended và coverRemainingMatchId', async () => {
    vi.mocked(prisma.$transaction).mockImplementation(async (cb) => cb(fakeTx))

    vi.mocked(paymentRepo.findShareForPayment).mockResolvedValueOnce({
      id: 501,
      userId: 1,
      bookingId: 50,
      shareAmount: 100_000n,
      discountAmount: 0n,
      transferContent: 'SPS50U1AAAA',
      status: PaymentStatus.PENDING,
      expiresAt: new Date(now.getTime() + 5 * 60_000),
      booking: {
        id: 50,
        courtId: 101,
        status: BookingStatus.PENDING_HOLD,
        holdExpiresAt: new Date(now.getTime() + 5 * 60_000),
        court: { venueId: 1 },
      },
      teamMatch: { id: 10, hostUserId: 1, bookingId: 50 },
    } as never)
    vi.mocked(paymentRepo.deductWalletAtomic).mockResolvedValueOnce(1)
    vi.mocked(paymentRepo.createPaymentTransaction).mockResolvedValueOnce({ id: 903 } as never)
    const extendedUntil = new Date(now.getTime() + 120 * 60_000)
    vi.mocked(markSplitSharePaidInTx).mockResolvedValueOnce({
      updated: true,
      bookingConfirmed: false,
      extendedHoldUntil: extendedUntil,
    })

    await paymentService.payWithWallet(1, { splitShareId: 501 }, fakeReq, now)
    expect(mockEmit).toHaveBeenCalledWith('match_hold_extended', {
      bookingId: 50,
      holdExpiresAt: extendedUntil,
    })

    vi.mocked(paymentRepo.findRemainingSharesOfMatchForHost).mockResolvedValueOnce({
      id: 10,
      hostUserId: 1,
      bookingId: 50,
      booking: {
        id: 50,
        courtId: 101,
        status: BookingStatus.PENDING_HOLD,
        holdExpiresAt: new Date(now.getTime() + 5 * 60_000),
        court: { venueId: 1 },
        splitShares: [
          {
            id: 502,
            status: PaymentStatus.PENDING,
            shareAmount: 100_000n,
            discountAmount: 0n,
            expiresAt: extendedUntil,
          },
        ],
      },
    } as never)
    vi.mocked(paymentRepo.deductWalletAtomic).mockResolvedValueOnce(1)
    vi.mocked(paymentRepo.createPaymentTransaction).mockResolvedValueOnce({ id: 904 } as never)

    await paymentService.payWithWallet(1, { coverRemainingMatchId: 10 }, fakeReq, now)
    expect(markRemainingSharesPaidByHostInTx).toHaveBeenCalledWith(fakeTx, 10, 1, now)
  })
})

describe('payment.service - VietQR & handleSepayWebhook', () => {
  const now = new Date('2026-12-18T08:00:00.000Z')

  it('createWalletTopup sinh mã NAPVI<userId>X<rand6>', async () => {
    const res = await paymentService.createWalletTopup(20, { amount: 50_000n })
    expect(res.transferContent).toMatch(/^NAPVI20X[0-9A-F]{6}$/)
    expect(res.qrCodeUrl).toContain('amount=50000')
  })

  it('handleSepayWebhook bỏ qua transferType!=in, trùng providerTransId và nội dung lạ không ghi DB', async () => {
    const outRes = await paymentService.handleSepayWebhook(
      { id: '1', transferType: 'out', transferAmount: 100_000n, content: 'BK20261218AABB1122' },
      fakeReq,
      now,
    )
    expect(outRes).toEqual({ ignored: true, reason: 'NON_INBOUND_TRANSFER' })

    vi.mocked(paymentRepo.findTransactionByProviderTransId).mockResolvedValueOnce({ id: 1 } as never)
    const dupRes = await paymentService.handleSepayWebhook(
      { id: '2', transferType: 'in', transferAmount: 100_000n, content: 'BK20261218AABB1122' },
      fakeReq,
      now,
    )
    expect(dupRes).toEqual({ ignored: true, reason: 'DUPLICATE_TRANSACTION' })

    vi.mocked(paymentRepo.findTransactionByProviderTransId).mockResolvedValueOnce(null)
    const unknownRes = await paymentService.handleSepayWebhook(
      { id: '3', transferType: 'in', transferAmount: 100_000n, content: 'cafe sang' },
      fakeReq,
      now,
    )
    expect(unknownRes).toEqual({ ignored: true, reason: 'UNMATCHED_CONTENT' })
    expect(paymentRepo.createPaymentTransaction).not.toHaveBeenCalled()
  })

  it('handleSepayWebhook ghi FAILED khi thiếu tiền và nạp ví thành công + audit WALLET_TOPUP', async () => {
    vi.mocked(paymentRepo.findTransactionByProviderTransId).mockResolvedValueOnce(null)
    vi.mocked(paymentRepo.findBookingByCode).mockResolvedValueOnce({
      id: 50,
      bookingCode: 'BK-20261218-AABB1122',
      userId: 20,
      courtId: 101,
      bookingDate: new Date('2026-12-18T00:00:00.000Z'),
      startTime: new Date('1970-01-01T18:00:00.000Z'),
      endTime: new Date('1970-01-01T19:00:00.000Z'),
      finalAmount: 100_000n,
      paymentMode: PaymentMode.FULL_PAYMENT,
      paymentStatus: PaymentStatus.PENDING,
      status: BookingStatus.PENDING_HOLD,
      holdExpiresAt: new Date(now.getTime() + 5 * 60_000),
      user: { email: 'user20@test.com', fullName: 'User 20' },
      court: { venueId: 1, name: 'Sân 1', venue: { name: 'Cụm Sân A' } },
    })

    const underpaid = await paymentService.handleSepayWebhook(
      { id: '4', transferType: 'in', transferAmount: 50_000n, content: 'BK-20261218-AABB1122' },
      fakeReq,
      now,
    )
    expect(underpaid).toEqual({
      processed: false,
      status: PaymentStatus.FAILED,
      errorCode: 'UNDERPAID_AMOUNT',
    })
    expect(paymentRepo.createPaymentTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ status: PaymentStatus.FAILED, errorCode: 'UNDERPAID_AMOUNT' }),
    )

    vi.mocked(paymentRepo.findTransactionByProviderTransId).mockResolvedValueOnce(null)
    vi.mocked(paymentRepo.findUserById).mockResolvedValueOnce({
      id: 20,
      walletBalance: 0n,
      status: 'ACTIVE' as never,
    })
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(paymentRepo.createPaymentTransaction).mockResolvedValueOnce({ id: 905 } as never)

    const topupRes = await paymentService.handleSepayWebhook(
      { id: '5', transferType: 'in', transferAmount: 200_000n, content: 'NAPVI20XA1B2C3' },
      fakeReq,
      now,
    )
    expect(topupRes).toEqual({
      processed: true,
      status: PaymentStatus.PAID,
      transactionId: 905,
    })
    expect(paymentRepo.creditWallet).toHaveBeenCalledWith(20, 200_000n, fakeTx)
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: SecurityActionType.WALLET_TOPUP,
        userId: 20,
      }),
    )
    expect(mockEmit).toHaveBeenCalledWith(
      'payment_success',
      expect.objectContaining({ kind: 'WALLET_TOPUP', amount: '200000' }),
    )
  })
})

describe('payment.service - Sandbox ABAC, Verify Document & PURCHASE UTM tracking', () => {
  it('payWithWallet cho Order truyền đầy đủ sessionId, UTM và searchDistrict sang recordServerAnalyticsEvent', async () => {
    const now = new Date('2026-12-18T08:00:00.000Z')
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(paymentRepo.findOrderForPayment).mockResolvedValueOnce({
      id: 88,
      orderCode: 'ORD-20261218-CCDD3344',
      userId: 20,
      shopId: 5,
      bookingId: null,
      shippingDistrict: 'Quận 7',
      finalTotal: 100_000n,
      paymentStatus: PaymentStatus.PENDING,
      status: OrderStatus.PENDING,
      sessionId: 'sess-utm-123',
      utmSource: 'facebook',
      utmMedium: 'cpc',
      utmCampaign: 'winter-sale',
      user: { email: 'user20@test.com', fullName: 'User 20' },
      venue: null,
      booking: null,
      items: [],
    })
    vi.mocked(paymentRepo.markOrderPaymentPaid).mockResolvedValueOnce(1)
    vi.mocked(paymentRepo.deductWalletAtomic).mockResolvedValueOnce(1)
    vi.mocked(paymentRepo.createPaymentTransaction).mockResolvedValueOnce({ id: 910 } as never)

    await paymentService.payWithWallet(20, { orderId: 88 }, fakeReq, now)
    expect(recordServerAnalyticsEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: EventType.PURCHASE,
        sessionId: 'sess-utm-123',
        utmSource: 'facebook',
        utmMedium: 'cpc',
        utmCampaign: 'winter-sale',
        searchDistrict: 'Quận 7',
      }),
    )
  })

  it('simulateSandboxVietQrPayment chặn USER xác nhận hộ người khác (ghi ABAC_DENIED)', async () => {
    vi.mocked(paymentRepo.findBookingByCode).mockResolvedValueOnce({
      id: 50,
      bookingCode: 'BK-20261218-AABB1122',
      userId: 99,
      courtId: 101,
      bookingDate: new Date('2026-12-18T00:00:00.000Z'),
      startTime: new Date('1970-01-01T18:00:00.000Z'),
      endTime: new Date('1970-01-01T19:00:00.000Z'),
      finalAmount: 100_000n,
      paymentMode: PaymentMode.FULL_PAYMENT,
      paymentStatus: PaymentStatus.PENDING,
      status: BookingStatus.PENDING_HOLD,
      holdExpiresAt: new Date(Date.now() + 600_000),
      user: { email: 'u99@test.com', fullName: 'U99' },
      court: { venueId: 1, name: 'Sân 1', venue: { name: 'Cụm Sân A' } },
    })

    await expect(
      paymentService.simulateSandboxVietQrPayment(
        { userId: 20, role: UserRole.USER },
        { transferContent: 'BK-20261218-AABB1122', amount: 100_000n },
        fakeReq,
      ),
    ).rejects.toThrow(ForbiddenError)
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ actionType: SecurityActionType.ABAC_DENIED, targetEntity: 'Booking' }),
    )
  })

  it('chặn thanh toán lẻ đơn PICKUP_AT_VENUE qua ví và webhook khi booking đi kèm vẫn là PENDING_HOLD', async () => {
    const futureHold = new Date(Date.now() + 10 * 60_000)
    const pendingOrder = {
      id: 88,
      orderCode: 'ORD-20261218-CCDD3344',
      userId: 20,
      shopId: 5,
      bookingId: 50,
      shippingDistrict: 'Quận 7',
      finalTotal: 100_000n,
      paymentStatus: PaymentStatus.PENDING,
      status: OrderStatus.PENDING,
      sessionId: null,
      utmSource: null,
      utmMedium: null,
      utmCampaign: null,
      user: { email: 'user20@test.com', fullName: 'User 20' },
      venue: null,
      booking: {
        id: 50,
        status: BookingStatus.PENDING_HOLD,
        holdExpiresAt: futureHold,
      },
      items: [],
    }

    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(paymentRepo.findOrderForPayment).mockResolvedValueOnce(pendingOrder as never)
    await expect(
      paymentService.payWithWallet(20, { orderId: 88 }, fakeReq, new Date()),
    ).rejects.toThrow(BadRequestError)

    vi.mocked(paymentRepo.findTransactionByProviderTransId).mockResolvedValueOnce(null)
    vi.mocked(paymentRepo.findOrderByCode).mockResolvedValueOnce(pendingOrder as never)
    const webhookRes = await paymentService.handleSepayWebhook(
      { id: 'wh-ord-hold', transferType: 'in', transferAmount: 100_000n, content: 'ORD-20261218-CCDD3344' },
      fakeReq,
      new Date(),
    )
    expect(webhookRes).toEqual({
      processed: false,
      status: PaymentStatus.FAILED,
      errorCode: 'ORDER_NOT_PAYABLE',
    })
  })

  it('listMyTransactions truyền đúng bộ lọc onlyPayouts xuống paymentRepo', async () => {
    vi.mocked(paymentRepo.listTransactionsByUser).mockResolvedValueOnce({
      totalItems: 1,
      items: [{ id: 1, providerTransId: 'PAYOUT-BK-50' } as never],
    })
    const res = await paymentService.listMyTransactions(10, {
      page: 1,
      limit: 10,
      onlyPayouts: true,
    })
    expect(paymentRepo.listTransactionsByUser).toHaveBeenCalledWith(
      10,
      { transactionType: undefined, status: undefined, onlyPayouts: true },
      0,
      10,
    )
    expect(res.pagination.totalItems).toBe(1)
  })

  it('verifySignedDocument trả về đúng kết quả xác thực HMAC-SHA256', () => {
    vi.mocked(verifyDocumentSignature).mockReturnValueOnce(true).mockReturnValueOnce(false)
    const input = {
      docType: 'BOOKING_TICKET' as const,
      code: 'BK-20261225-AABBCCDD',
      amount: '250000',
      paymentStatus: 'PAID',
      issuedAt: '2026-12-25T00:00:00.000Z',
      signature: 'a'.repeat(64),
    }
    expect(paymentService.verifySignedDocument(input)).toEqual({
      valid: true,
      docType: 'BOOKING_TICKET',
      code: 'BK-20261225-AABBCCDD',
      algorithm: 'HMAC-SHA256',
    })
    expect(paymentService.verifySignedDocument(input).valid).toBe(false)
  })

  it('handleSepayWebhook cho SPLIT_SHARE hoàn tiền thừa theo netPayableAmount mới nhất sau khi áp voucher', async () => {
    const now = new Date('2026-12-18T08:00:00.000Z')
    vi.mocked(paymentRepo.findTransactionByProviderTransId).mockResolvedValueOnce(null)
    vi.mocked(paymentRepo.findShareByTransferContent).mockResolvedValueOnce({
      id: 501,
      userId: 20,
      bookingId: 50,
      shareAmount: 100_000n,
      discountAmount: 0n,
      transferContent: 'SPS50U20AAAA',
      status: PaymentStatus.PENDING,
      expiresAt: new Date(now.getTime() + 10 * 60_000),
      booking: {
        id: 50,
        courtId: 101,
        status: BookingStatus.PENDING_HOLD,
        holdExpiresAt: new Date(now.getTime() + 10 * 60_000),
        court: { venueId: 1 },
      },
    } as never)
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(paymentRepo.createPaymentTransaction).mockResolvedValueOnce({ id: 920 } as never)
    vi.mocked(markSplitSharePaidInTx).mockResolvedValueOnce({
      updated: true,
      bookingConfirmed: false,
      extendedHoldUntil: null,
      participantIds: [20],
      netPayableAmount: 80_000n,
    } as never)

    const res = await paymentService.handleSepayWebhook(
      { id: 'wh-share-overpay', transferType: 'in', transferAmount: 100_000n, content: 'SPS50U20AAAA' },
      fakeReq,
      now,
    )

    expect(res).toEqual({
      processed: true,
      status: PaymentStatus.PAID,
      transactionId: 920,
    })
    expect(paymentRepo.creditWallet).toHaveBeenCalledWith(20, 20_000n, fakeTx)
    expect(markReferralFirstPaymentInTx).toHaveBeenCalledWith(20, 80_000n, fakeTx)
  })

  it('handleSepayWebhook cập nhật target trước khi tạo PaymentTransaction và không notifyAdmins khi duplicate failed tx', async () => {
    const now = new Date('2026-12-18T08:00:00.000Z')
    vi.mocked(confirmBookingPaidInTx).mockClear()
    vi.mocked(paymentRepo.createPaymentTransaction).mockClear()
    vi.mocked(notifyAdmins).mockClear()

    vi.mocked(paymentRepo.findTransactionByProviderTransId).mockResolvedValueOnce(null)
    vi.mocked(paymentRepo.findBookingByCode).mockResolvedValueOnce({
      id: 50,
      userId: 20,
      bookingCode: 'BK-20261218-AABBCCDD',
      paymentMode: PaymentMode.FULL_PAYMENT,
      status: BookingStatus.PENDING_HOLD,
      paymentStatus: PaymentStatus.PENDING,
      finalAmount: 100_000n,
      holdExpiresAt: new Date(now.getTime() + 10 * 60_000),
      court: { venueId: 1 },
    } as never)
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(confirmBookingPaidInTx).mockResolvedValueOnce({
      updated: true,
      booking: null,
    } as never)
    vi.mocked(paymentRepo.createPaymentTransaction).mockResolvedValueOnce({ id: 930 } as never)

    await paymentService.handleSepayWebhook(
      { id: 'wh-lock-order', transferType: 'in', transferAmount: 100_000n, content: 'BK20261218AABBCCDD' },
      fakeReq,
      now,
    )
    const confirmOrder = vi.mocked(confirmBookingPaidInTx).mock.invocationCallOrder[0]
    const createTxOrder = vi.mocked(paymentRepo.createPaymentTransaction).mock.invocationCallOrder[0]
    expect(confirmOrder).toBeLessThan(createTxOrder)

    // Case xung đột nhưng recordFailedWebhookTx bị P2002 trùng providerTransId -> không notifyAdmins
    vi.mocked(paymentRepo.findTransactionByProviderTransId).mockResolvedValueOnce(null)
    vi.mocked(paymentRepo.findBookingByCode).mockResolvedValueOnce({
      id: 50,
      userId: 20,
      bookingCode: 'BK-20261218-AABBCCDD',
      paymentMode: PaymentMode.FULL_PAYMENT,
      status: BookingStatus.PENDING_HOLD,
      paymentStatus: PaymentStatus.PENDING,
      finalAmount: 100_000n,
      holdExpiresAt: new Date(now.getTime() + 10 * 60_000),
      court: { venueId: 1 },
    } as never)
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(fakeTx))
    vi.mocked(confirmBookingPaidInTx).mockResolvedValueOnce({
      updated: false,
      booking: null,
    } as never)
    vi.mocked(paymentRepo.createPaymentTransaction).mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: '7.0.0',
      }),
    )

    const dupRes = await paymentService.handleSepayWebhook(
      { id: 'wh-dup-conflict', transferType: 'in', transferAmount: 100_000n, content: 'BK20261218AABBCCDD' },
      fakeReq,
      now,
    )
    expect(dupRes).toEqual({ ignored: true, reason: 'DUPLICATE_TRANSACTION' })
    expect(notifyAdmins).not.toHaveBeenCalled()
  })

  it('simulateSandboxVietQrPayment chặn cả ADMIN khi NODE_ENV=production hoặc ENABLE_SANDBOX_PAYMENT=false', async () => {
    const mutableEnv = envConfig as { NODE_ENV: string; ENABLE_SANDBOX_PAYMENT?: boolean }
    const origEnv = mutableEnv.NODE_ENV
    const origFlag = mutableEnv.ENABLE_SANDBOX_PAYMENT

    try {
      mutableEnv.NODE_ENV = 'production'
      await expect(
        paymentService.simulateSandboxVietQrPayment(
          { userId: 1, role: UserRole.ADMIN },
          { transferContent: 'NAPVI1XABCDEF', amount: 50_000n },
          fakeReq,
        ),
      ).rejects.toThrow(ForbiddenError)

      mutableEnv.NODE_ENV = 'development'
      mutableEnv.ENABLE_SANDBOX_PAYMENT = false
      await expect(
        paymentService.simulateSandboxVietQrPayment(
          { userId: 1, role: UserRole.ADMIN },
          { transferContent: 'NAPVI1XABCDEF', amount: 50_000n },
          fakeReq,
        ),
      ).rejects.toThrow(ForbiddenError)
    } finally {
      mutableEnv.NODE_ENV = origEnv
      mutableEnv.ENABLE_SANDBOX_PAYMENT = origFlag
    }
  })

  it('getWalletTopupStatus chặn ABAC khi sai userId và trả đúng trạng thái giao dịch', async () => {
    await expect(
      paymentService.getWalletTopupStatus(
        20,
        { transferContent: 'NAPVI99XA1B2C3' },
        fakeReq,
      ),
    ).rejects.toThrow(ForbiddenError)
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'User',
        targetId: 99,
        userId: 20,
      }),
    )

    const paidAt = new Date('2026-12-28T10:00:00.000Z')
    vi.mocked(paymentRepo.findPaidWalletTopupByContent).mockResolvedValueOnce({
      id: 777,
      amount: 200_000n,
      createdAt: paidAt,
    })
    await expect(
      paymentService.getWalletTopupStatus(
        20,
        { transferContent: 'NAPVI20XA1B2C3' },
        fakeReq,
      ),
    ).resolves.toEqual({
      paid: true,
      transactionId: 777,
      amount: 200_000n,
      paidAt,
    })

    vi.mocked(paymentRepo.findPaidWalletTopupByContent).mockResolvedValueOnce(null)
    await expect(
      paymentService.getWalletTopupStatus(
        20,
        { transferContent: 'NAPVI20XA1B2C3' },
        fakeReq,
      ),
    ).resolves.toEqual({
      paid: false,
      transactionId: null,
      amount: null,
      paidAt: null,
    })
  })
})
