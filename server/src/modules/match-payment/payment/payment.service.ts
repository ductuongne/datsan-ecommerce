import { createHash, randomBytes } from 'node:crypto'
import type { Request } from 'express'
import {
  BookingStatus,
  EventType,
  OrderStatus,
  PaymentMode,
  PaymentProvider,
  PaymentStatus,
  Prisma,
  SecurityActionType,
  SeverityLevel,
  TransactionType,
  UserRole,
  UserStatus,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  isUniqueConstraintPrismaError,
  NotFoundError,
} from '@/common/errors'
import { buildVietQrUrl } from '@/common/helpers'
import {
  verifyDocumentSignature,
  type DocumentSignaturePayload,
} from '@/common/helpers/pdf.helper'
import { createLogger } from '@/common/logger'
import {
  sendBookingConfirmationEmail,
  sendOrderConfirmationEmail,
} from '@/common/service/mail.service'
import { getIO } from '@/common/websocket'
import { envConfig } from '@/config/env.config'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import { confirmBookingPaidInTx } from '@/modules/booking-o2o/booking/booking.service'
import { markReferralFirstPaymentInTx } from '@/modules/engage-promo/referral/referral.service'
import { notifyAdmins } from '@/modules/engage-promo/notification/notification.service'
import { recordServerAnalyticsEvent } from '@/modules/seo-analytics/analytics/analytics.service'
import {
  markRemainingSharesPaidByHostInTx,
  markSplitSharePaidInTx,
} from '@/modules/match-payment/team-match/team-match.service'
import * as paymentRepo from './payment.repo'
import type {
  ListAdminTransactionsQueryInput,
  ListMyTransactionsQueryInput,
  PaymentTargetInput,
  SandboxVietQrBodyInput,
  SepayWebhookBodyInput,
  VerifyDocumentBodyInput,
  WalletTopupBodyInput,
  WalletTopupStatusQueryInput,
} from './payment.schema'

const logger = createLogger('PaymentService')

class WebhookTargetConflictError extends Error {
  constructor(public readonly errorCode: string) {
    super(errorCode)
    this.name = 'WebhookTargetConflictError'
  }
}

type DbClient = Prisma.TransactionClient | typeof prisma

export type ParsedTransferTarget =
  | { kind: 'COMBINED'; bookingId: number; orderId: number }
  | { kind: 'COVER_REMAINING'; bookingId: number }
  | { kind: 'SPLIT_SHARE'; transferContent: string }
  | { kind: 'WALLET_TOPUP'; userId: number }
  | { kind: 'BOOKING'; bookingCode: string }
  | { kind: 'ORDER'; orderCode: string }

interface OrderAnalyticsMeta {
  sessionId: string | null
  utmSource: string | null
  utmMedium: string | null
  utmCampaign: string | null
  searchDistrict: string | null
}

interface ResolvedPayableTarget {
  userId: number
  amount: bigint
  bookingId?: number
  orderId?: number
  splitShareId?: number
  coverRemainingMatchId?: number
  venueId?: number
  shopId?: number
  transferContent: string
  orderMeta?: OrderAnalyticsMeta
}

function safeJsonStringify(value: unknown): string {
  return JSON.stringify(value, (_key, val) =>
    typeof val === 'bigint' ? val.toString() : val,
  )
}

function safeEmitToUser(userId: number, event: string, payload: unknown): void {
  try {
    getIO().to(`user:${userId}`).emit(event, payload)
  } catch {
    // WebSocket server might not be initialized in unit tests
  }
}

function safeEmitToRoom(room: string, event: string, payload: unknown): void {
  try {
    getIO().to(room).emit(event, payload)
  } catch {
    // WebSocket server might not be initialized in unit tests
  }
}

function formatBookingDateUtc(d: Date): string {
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d)
}

function formatTimeUtc(d: Date): string {
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}

async function recordPaidBookingAnalyticsEvent(
  bookingId: number,
  req?: Request,
  isWebhook = false,
): Promise<void> {
  const b = await paymentRepo.findBookingAnalyticsMeta(bookingId)
  if (!b) return
  void recordServerAnalyticsEvent({
    eventType: EventType.BOOKING_CREATED,
    userId: b.userId,
    sessionId: b.sessionId,
    pageUrl: b.paymentMode === PaymentMode.SPLIT_MATCH ? '/keo' : '/san',
    targetEntityType: 'Booking',
    targetEntityId: b.id,
    utmSource: b.utmSource,
    utmMedium: b.utmMedium,
    utmCampaign: b.utmCampaign,
    searchDistrict: b.district,
    skipUserAgentDeviceFallback: isWebhook,
    req,
  })
}

async function notifyPaymentConfirmationEmails(params: {
  bookingId?: number | null
  orderId?: number | null
  bookingConfirmed: boolean
}) {
  const clientBase = (envConfig.CLIENT_URL || 'http://localhost:3000').replace(
    /\/$/,
    '',
  )
  if (params.bookingConfirmed && params.bookingId) {
    const b = await paymentRepo.findBookingForPayment(params.bookingId)
    if (b?.user?.email && b.court?.venue?.name) {
      void sendBookingConfirmationEmail({
        to: b.user.email,
        fullName: b.user.fullName,
        bookingCode: b.bookingCode,
        venueName: b.court.venue.name,
        courtName: b.court.name,
        bookingDateLabel: formatBookingDateUtc(b.bookingDate),
        timeRangeLabel: `${formatTimeUtc(b.startTime)} - ${formatTimeUtc(b.endTime)}`,
        finalAmount: b.finalAmount,
        ticketUrl: `${clientBase}/tai-khoan/bookings/${b.bookingCode}`,
      }).catch((err) => {
        logger.warn({ err, bookingId: b.id }, 'Gửi email xác nhận đặt sân thất bại')
      })
    }
  }
  if (params.orderId) {
    const o = await paymentRepo.findOrderForPayment(params.orderId)
    if (o?.user?.email) {
      void sendOrderConfirmationEmail({
        to: o.user.email,
        fullName: o.user.fullName,
        orderCode: o.orderCode,
        finalTotal: o.finalTotal,
        orderUrl: `${clientBase}/tai-khoan/orders/${o.orderCode}`,
      }).catch((err) => {
        logger.warn({ err, orderId: o.id }, 'Gửi email xác nhận đơn hàng thất bại')
      })
    }
  }
}

function computeWebhookChecksum(req: Request, rawText: string): string {
  const sig = req.headers['x-sepay-signature']
  if (typeof sig === 'string' && sig.trim().length > 0) {
    return sig.trim()
  }
  return createHash('sha256').update(rawText).digest('hex')
}

const MAX_PG_INT4 = 2_147_483_647

function parsePositiveInt4(raw: string): number | null {
  const num = Number(raw)
  if (!Number.isInteger(num) || num <= 0 || num > MAX_PG_INT4) return null
  return num
}

export function parseTransferContent(content: string): ParsedTransferTarget | null {
  const text = content.trim()
  if (!text) return null

  const combinedMatch = text.match(/GOPB(\d+)O(\d+)(?!\d)/i)
  if (combinedMatch) {
    const bookingId = parsePositiveInt4(combinedMatch[1])
    const orderId = parsePositiveInt4(combinedMatch[2])
    if (bookingId && orderId) {
      return {
        kind: 'COMBINED',
        bookingId,
        orderId,
      }
    }
  }

  const coverMatch = text.match(/SPSA(\d+)[0-9A-F]{4}/i)
  if (coverMatch) {
    const bookingId = parsePositiveInt4(coverMatch[1])
    if (bookingId) {
      return {
        kind: 'COVER_REMAINING',
        bookingId,
      }
    }
  }

  const shareMatch = text.match(/(SPS\d+U\d+[0-9A-F]{4})/i)
  if (shareMatch) {
    return {
      kind: 'SPLIT_SHARE',
      transferContent: shareMatch[1].toUpperCase(),
    }
  }

  // Fallback for legacy seeded split share codes before re-seed
  const seedShareMatch = text.match(/\b(CHIA(?:SEED|H)[A-Z0-9]{2,12})\b/i)
  if (seedShareMatch) {
    return {
      kind: 'SPLIT_SHARE',
      transferContent: seedShareMatch[1].toUpperCase(),
    }
  }

  const topupMatch = text.match(/NAPVI(\d+)X[0-9A-F]{6}/i)
  if (topupMatch) {
    const userId = parsePositiveInt4(topupMatch[1])
    if (userId) {
      return {
        kind: 'WALLET_TOPUP',
        userId,
      }
    }
  }

  const bkMatch = text.match(/BK[-\s]?(\d{8})[-\s]?([0-9A-F]{8})/i)
  if (bkMatch) {
    return {
      kind: 'BOOKING',
      bookingCode: `BK-${bkMatch[1]}-${bkMatch[2].toUpperCase()}`,
    }
  }

  const ordMatch = text.match(/ORD[-\s]?(\d{8})[-\s]?([0-9A-F]{8})/i)
  if (ordMatch) {
    return {
      kind: 'ORDER',
      orderCode: `ORD-${ordMatch[1]}-${ordMatch[2].toUpperCase()}`,
    }
  }

  const seedBkMatch = text.match(/\b(BK\d{2}[A-Z0-9]{4,10})\b/i)
  if (seedBkMatch) {
    return { kind: 'BOOKING', bookingCode: seedBkMatch[1].toUpperCase() }
  }

  const seedOrdMatch = text.match(/\b(DH\d{2}[A-Z0-9]{4,10})\b/i)
  if (seedOrdMatch) {
    return { kind: 'ORDER', orderCode: seedOrdMatch[1].toUpperCase() }
  }

  return null
}

async function assertAbacOwnership(
  actorUserId: number,
  ownerUserId: number,
  targetEntity: string,
  targetId: number,
  req?: Request,
): Promise<void> {
  if (actorUserId === ownerUserId) {
    return
  }
  if (req) {
    await recordSecurityAuditLog({
      req,
      actionType: SecurityActionType.ABAC_DENIED,
      targetEntity,
      targetId,
      details: `User #${actorUserId} attempted unauthorized payment on ${targetEntity} #${targetId} owned by User #${ownerUserId}`,
      severity: SeverityLevel.WARNING,
      userId: actorUserId,
    })
  }
  throw new ForbiddenError('Bạn không có quyền thanh toán mục tiêu này')
}

function validateBookingPayable(
  booking: NonNullable<Awaited<ReturnType<typeof paymentRepo.findBookingForPayment>>>,
  now: Date,
): void {
  if (booking.paymentMode === PaymentMode.SPLIT_MATCH) {
    throw new BadRequestError(
      'Lịch đặt sân ghép đội cần thanh toán theo từng phần chia tiền (splitShareId)',
    )
  }
  if (booking.status === BookingStatus.CANCELLED) {
    throw new BadRequestError('Lịch đặt sân đã bị hủy')
  }
  if (booking.paymentStatus === PaymentStatus.PAID) {
    throw new BadRequestError('Lịch đặt sân này đã được thanh toán')
  }
  if (booking.holdExpiresAt && booking.holdExpiresAt <= now) {
    throw new BadRequestError('Lịch đặt sân đã hết thời gian giữ chỗ')
  }
}

function validateOrderPayable(
  order: NonNullable<Awaited<ReturnType<typeof paymentRepo.findOrderForPayment>>>,
  now: Date = new Date(),
  allowPendingHoldBooking = false,
): void {
  if (order.status === OrderStatus.CANCELLED) {
    throw new BadRequestError('Đơn hàng đã bị hủy')
  }
  if (order.paymentStatus === PaymentStatus.PAID) {
    throw new BadRequestError('Đơn hàng này đã được thanh toán')
  }
  if (order.booking) {
    if (order.booking.status === BookingStatus.CANCELLED) {
      throw new BadRequestError('Lịch đặt sân gắn kèm đơn hàng đã bị hủy')
    }
    if (
      order.booking.status === BookingStatus.PENDING_HOLD &&
      order.booking.holdExpiresAt &&
      order.booking.holdExpiresAt <= now
    ) {
      throw new BadRequestError('Lịch giữ chỗ sân gắn kèm đơn hàng đã hết hạn')
    }
    if (
      !allowPendingHoldBooking &&
      order.booking.status === BookingStatus.PENDING_HOLD
    ) {
      throw new BadRequestError(
        'Lịch đặt sân gắn kèm chưa thanh toán. Vui lòng thanh toán gộp cả lịch sân và đơn dịch vụ',
      )
    }
  }
}

async function resolvePayableTarget(
  actorUserId: number,
  input: PaymentTargetInput,
  db: DbClient,
  req?: Request,
  now: Date = new Date(),
): Promise<ResolvedPayableTarget> {
  if (input.bookingId !== undefined && input.orderId !== undefined) {
    const [booking, order] = await Promise.all([
      paymentRepo.findBookingForPayment(input.bookingId, db),
      paymentRepo.findOrderForPayment(input.orderId, db),
    ])
    if (!booking) throw new NotFoundError('Lịch đặt sân không tồn tại')
    if (!order) throw new NotFoundError('Đơn hàng không tồn tại')

    await assertAbacOwnership(actorUserId, booking.userId, 'Booking', booking.id, req)
    await assertAbacOwnership(actorUserId, order.userId, 'Order', order.id, req)
    if (order.bookingId !== null && order.bookingId !== booking.id) {
      throw new BadRequestError('Đơn hàng không gắn với lịch đặt sân này')
    }
    validateBookingPayable(booking, now)
    validateOrderPayable(order, now, true)

    return {
      userId: actorUserId,
      amount: booking.finalAmount + order.finalTotal,
      bookingId: booking.id,
      orderId: order.id,
      venueId: booking.court.venueId,
      shopId: order.shopId,
      transferContent: `GOPB${booking.id}O${order.id}`,
      orderMeta: {
        sessionId: order.sessionId,
        utmSource: order.utmSource,
        utmMedium: order.utmMedium,
        utmCampaign: order.utmCampaign,
        searchDistrict: order.shippingDistrict ?? order.venue?.district ?? null,
      },
    }
  }

  if (input.bookingId !== undefined) {
    const booking = await paymentRepo.findBookingForPayment(input.bookingId, db)
    if (!booking) throw new NotFoundError('Lịch đặt sân không tồn tại')
    await assertAbacOwnership(actorUserId, booking.userId, 'Booking', booking.id, req)
    validateBookingPayable(booking, now)

    return {
      userId: actorUserId,
      amount: booking.finalAmount,
      bookingId: booking.id,
      venueId: booking.court.venueId,
      transferContent: booking.bookingCode,
    }
  }

  if (input.orderId !== undefined) {
    const order = await paymentRepo.findOrderForPayment(input.orderId, db)
    if (!order) throw new NotFoundError('Đơn hàng không tồn tại')
    await assertAbacOwnership(actorUserId, order.userId, 'Order', order.id, req)
    validateOrderPayable(order, now)

    return {
      userId: actorUserId,
      amount: order.finalTotal,
      orderId: order.id,
      shopId: order.shopId,
      transferContent: order.orderCode,
      orderMeta: {
        sessionId: order.sessionId,
        utmSource: order.utmSource,
        utmMedium: order.utmMedium,
        utmCampaign: order.utmCampaign,
        searchDistrict: order.shippingDistrict ?? order.venue?.district ?? null,
      },
    }
  }

  if (input.splitShareId !== undefined) {
    const share = await paymentRepo.findShareForPayment(input.splitShareId, db)
    if (!share) throw new NotFoundError('Phần chia tiền không tồn tại')
    await assertAbacOwnership(
      actorUserId,
      share.userId,
      'SplitPaymentShare',
      share.id,
      req,
    )

    if (share.status !== PaymentStatus.PENDING) {
      throw new BadRequestError('Phần chia tiền không ở trạng thái chờ thanh toán')
    }
    if (
      share.expiresAt <= now ||
      share.booking.status !== BookingStatus.PENDING_HOLD ||
      (share.booking.holdExpiresAt && share.booking.holdExpiresAt <= now)
    ) {
      throw new BadRequestError('Phần chia tiền hoặc lịch giữ sân đã hết hạn')
    }

    const payable =
      share.shareAmount > share.discountAmount
        ? share.shareAmount - share.discountAmount
        : 0n

    return {
      userId: actorUserId,
      amount: payable,
      bookingId: share.bookingId,
      splitShareId: share.id,
      venueId: share.booking.court.venueId,
      transferContent: share.transferContent,
    }
  }

  const matchId = input.coverRemainingMatchId!
  const match = await paymentRepo.findRemainingSharesOfMatchForHost(matchId, db)
  if (!match || !match.bookingId || !match.booking) {
    throw new NotFoundError('Phòng ghép đội chưa có lịch giữ sân')
  }
  await assertAbacOwnership(actorUserId, match.hostUserId, 'TeamMatch', match.id, req)

  if (match.booking.status !== BookingStatus.PENDING_HOLD) {
    throw new BadRequestError('Lịch giữ sân không ở trạng thái chờ thanh toán')
  }
  if (match.booking.holdExpiresAt && match.booking.holdExpiresAt <= now) {
    throw new BadRequestError('Lịch giữ sân đã hết hạn')
  }
  const allShares = match.booking.splitShares
  const hasInvalidShare = allShares.some(
    (s) =>
      (s.status !== PaymentStatus.PAID &&
        s.status !== PaymentStatus.PENDING) ||
      (s.status === PaymentStatus.PENDING && s.expiresAt <= now),
  )
  if (hasInvalidShare) {
    throw new BadRequestError(
      'Có phần chia tiền đã hết hạn hoặc bị hủy, không thể trả bù',
    )
  }
  const pendingShares = allShares.filter(
    (s) => s.status === PaymentStatus.PENDING,
  )
  if (pendingShares.length === 0) {
    throw new BadRequestError('Không còn phần chia tiền nào cần thanh toán')
  }

  const totalRemaining = pendingShares.reduce((sum, s) => {
    const net =
      s.shareAmount > s.discountAmount ? s.shareAmount - s.discountAmount : 0n
    return sum + net
  }, 0n)

  const rand4 = randomBytes(2).toString('hex').toUpperCase()
  return {
    userId: actorUserId,
    amount: totalRemaining,
    bookingId: match.bookingId,
    coverRemainingMatchId: match.id,
    venueId: match.booking.court.venueId,
    transferContent: `SPSA${match.bookingId}${rand4}`,
  }
}

export async function payWithWallet(
  userId: number,
  input: PaymentTargetInput,
  req?: Request,
  now: Date = new Date(),
) {
  const result = await prisma.$transaction(async (tx) => {
    const target = await resolvePayableTarget(userId, input, tx, req, now)

    let extendedHoldUntil: Date | null = null
    let bookingConfirmed = false
    let participantIds: number[] = []

    // 1. Khóa & chuyển trạng thái đích TRƯỚC (đồng bộ thứ tự khóa TeamMatch -> Booking/Order -> User)
    if (target.coverRemainingMatchId !== undefined) {
      const coverRes: {
        bookingId: number
        paidShareCount: number
        totalCoveredAmount?: bigint
        participantIds?: number[]
      } = await markRemainingSharesPaidByHostInTx(
        tx,
        target.coverRemainingMatchId,
        userId,
        now,
      )
      if (
        coverRes.totalCoveredAmount !== undefined &&
        coverRes.totalCoveredAmount !== target.amount
      ) {
        throw new ConflictError(
          'Số tiền trả bù vừa thay đổi do có thành viên mới thanh toán, vui lòng thử lại',
        )
      }
      bookingConfirmed = true
      participantIds = coverRes.participantIds ?? []
    } else if (target.splitShareId !== undefined) {
      const shareRes = await markSplitSharePaidInTx(tx, target.splitShareId, now)
      if (!shareRes.updated) {
        throw new ConflictError(
          'Phần chia tiền đã được thanh toán hoặc lịch giữ sân đã hết hạn',
        )
      }
      if (
        shareRes.netPayableAmount !== undefined &&
        shareRes.netPayableAmount !== target.amount
      ) {
        throw new ConflictError(
          'Số tiền phần chia vừa thay đổi do áp dụng mã giảm giá, vui lòng thử lại',
        )
      }
      extendedHoldUntil = shareRes.extendedHoldUntil
      bookingConfirmed = shareRes.bookingConfirmed
      participantIds = shareRes.participantIds ?? []
    } else {
      if (target.bookingId !== undefined) {
        const bookingRes = await confirmBookingPaidInTx(tx, target.bookingId, now)
        if (!bookingRes.updated) {
          throw new ConflictError(
            'Lịch đặt sân đã được thanh toán, bị hủy hoặc hết thời gian giữ chỗ',
          )
        }
        bookingConfirmed = true
      }
      if (target.orderId !== undefined) {
        const orderUpdatedCount = await paymentRepo.markOrderPaymentPaid(
          target.orderId,
          tx,
        )
        if (orderUpdatedCount !== 1) {
          throw new ConflictError(
            'Đơn hàng đã được thanh toán hoặc đã bị hủy trước đó',
          )
        }
      }
    }

    // 2. Sau khi đã giữ khóa Booking/Order mới khóa dòng User để trừ ví
    if (target.amount > 0n) {
      const deducted = await paymentRepo.deductWalletAtomic(
        userId,
        target.amount,
        tx,
      )
      if (deducted !== 1) {
        throw new BadRequestError('Số dư ví không đủ để thanh toán')
      }
    }

    // 3. Tạo bản ghi PaymentTransaction & xét thưởng giới thiệu
    const txRecord = await paymentRepo.createPaymentTransaction(
      {
        userId,
        bookingId: target.bookingId ?? null,
        orderId: target.orderId ?? null,
        splitShareId: target.splitShareId ?? null,
        transactionType: TransactionType.PAYMENT,
        provider: PaymentProvider.INTERNAL_WALLET,
        providerTransId: `WALLET-${Date.now()}-${randomBytes(4).toString('hex').toUpperCase()}`,
        amount: target.amount,
        checksumSignature: createHash('sha256')
          .update(`wallet:${userId}:${target.transferContent}:${target.amount.toString()}`)
          .digest('hex'),
        rawWebhookPayload: safeJsonStringify({
          method: 'INTERNAL_WALLET',
          target,
        }),
        status: PaymentStatus.PAID,
      },
      tx,
    )

    await markReferralFirstPaymentInTx(userId, target.amount, tx)

    return {
      transaction: txRecord,
      target,
      extendedHoldUntil,
      bookingConfirmed,
      participantIds,
    }
  })

  if (req) {
    await recordSecurityAuditLog({
      req,
      actionType: SecurityActionType.WALLET_DEDUCT,
      targetEntity: 'PaymentTransaction',
      targetId: result.transaction.id,
      details: `User #${userId} paid ${result.target.amount.toString()}đ via INTERNAL_WALLET (${result.target.transferContent})`,
      severity: SeverityLevel.INFO,
      userId,
    })
  }

  safeEmitToUser(userId, 'payment_success', {
    transactionId: result.transaction.id,
    amount: result.target.amount.toString(),
    bookingId: result.target.bookingId ?? null,
    orderId: result.target.orderId ?? null,
    splitShareId: result.target.splitShareId ?? null,
  })
  if (result.bookingConfirmed && result.target.bookingId !== undefined) {
    if (result.target.venueId !== undefined) {
      safeEmitToRoom(`venue:${result.target.venueId}`, 'booking_paid', {
        bookingId: result.target.bookingId,
      })
    }
    void recordPaidBookingAnalyticsEvent(result.target.bookingId, req, false)
  }
  if (result.target.orderId !== undefined && result.target.shopId !== undefined) {
    safeEmitToRoom(`shop:${result.target.shopId}`, 'order_paid', {
      orderId: result.target.orderId,
    })
  }
  if (result.target.orderId !== undefined) {
    void recordServerAnalyticsEvent({
      eventType: EventType.PURCHASE,
      userId,
      sessionId: result.target.orderMeta?.sessionId ?? null,
      pageUrl: '/shop/checkout',
      targetEntityType: 'Order',
      targetEntityId: result.target.orderId,
      utmSource: result.target.orderMeta?.utmSource ?? null,
      utmMedium: result.target.orderMeta?.utmMedium ?? null,
      utmCampaign: result.target.orderMeta?.utmCampaign ?? null,
      searchDistrict: result.target.orderMeta?.searchDistrict ?? null,
      req,
    })
  }
  if (result.extendedHoldUntil && result.target.bookingId !== undefined) {
    const recipients = new Set<number>([userId, ...result.participantIds])
    for (const uid of recipients) {
      safeEmitToUser(uid, 'match_hold_extended', {
        bookingId: result.target.bookingId,
        holdExpiresAt: result.extendedHoldUntil,
      })
    }
  }
  if (result.participantIds.length > 0) {
    for (const uid of result.participantIds) {
      if (uid !== userId) {
        safeEmitToUser(uid, 'match_share_updated', {
          bookingId: result.target.bookingId ?? null,
          bookingConfirmed: result.bookingConfirmed,
        })
      }
    }
  }
  void notifyPaymentConfirmationEmails({
    bookingId: result.target.bookingId,
    orderId: result.target.orderId,
    bookingConfirmed: result.bookingConfirmed,
  })

  return result.transaction
}

export async function createVietQrPayment(
  userId: number,
  input: PaymentTargetInput,
  req?: Request,
  now: Date = new Date(),
) {
  const target = await resolvePayableTarget(userId, input, prisma, req, now)
  const qrCodeUrl =
    target.amount > 0n ? buildVietQrUrl(target.amount, target.transferContent) : null

  return {
    amount: target.amount,
    transferContent: target.transferContent,
    qrCodeUrl,
    bookingId: target.bookingId ?? null,
    orderId: target.orderId ?? null,
    splitShareId: target.splitShareId ?? null,
  }
}

export async function createWalletTopup(
  userId: number,
  input: WalletTopupBodyInput,
) {
  const rand6 = randomBytes(3).toString('hex').toUpperCase()
  const transferContent = `NAPVI${userId}X${rand6}`
  const qrCodeUrl = buildVietQrUrl(input.amount, transferContent)

  return {
    amount: input.amount,
    transferContent,
    qrCodeUrl,
  }
}

export async function handleSepayWebhook(
  payload: SepayWebhookBodyInput,
  req: Request,
  now: Date = new Date(),
) {
  if (payload.transferType.toLowerCase() !== 'in') {
    return { ignored: true, reason: 'NON_INBOUND_TRANSFER' }
  }
  if (payload.transferAmount <= 0n) {
    return { ignored: true, reason: 'ZERO_AMOUNT' }
  }

  const existing = await paymentRepo.findTransactionByProviderTransId(
    PaymentProvider.VIETQR,
    payload.id,
  )
  if (existing) {
    return { ignored: true, reason: 'DUPLICATE_TRANSACTION' }
  }

  const rawText = req.rawBody
    ? req.rawBody.toString('utf8')
    : safeJsonStringify(payload)
  const checksumSignature = computeWebhookChecksum(req, rawText)
  const contentText = payload.content || payload.description || ''
  const parsed = parseTransferContent(contentText)

  if (!parsed) {
    logger.warn(
      { transId: payload.id, contentText },
      'Webhook content matched no target',
    )
    return { ignored: true, reason: 'UNMATCHED_CONTENT' }
  }

  let userId: number | null = null
  let expectedAmount = 0n
  let bookingId: number | null = null
  let orderId: number | null = null
  let splitShareId: number | null = null
  let coverMatchId: number | null = null
  let venueId: number | undefined
  let shopId: number | undefined
  let invalidReason: string | null = null
  let orderMeta: OrderAnalyticsMeta | null = null

  if (parsed.kind === 'WALLET_TOPUP') {
    const user = await paymentRepo.findUserById(parsed.userId)
    if (!user) {
      logger.warn({ userId: parsed.userId }, 'Webhook topup user not found')
      return { ignored: true, reason: 'USER_NOT_FOUND' }
    }
    userId = user.id
    expectedAmount = payload.transferAmount
    if (user.status !== UserStatus.ACTIVE) {
      invalidReason = 'USER_ACCOUNT_BANNED'
    }
  } else if (parsed.kind === 'BOOKING') {
    const booking = await paymentRepo.findBookingByCode(parsed.bookingCode)
    if (!booking) {
      logger.warn(
        { bookingCode: parsed.bookingCode },
        'Webhook booking not found',
      )
      return { ignored: true, reason: 'TARGET_NOT_FOUND' }
    }
    userId = booking.userId
    bookingId = booking.id
    venueId = booking.court.venueId
    expectedAmount = booking.finalAmount
    if (
      booking.paymentMode === PaymentMode.SPLIT_MATCH ||
      booking.status === BookingStatus.CANCELLED ||
      booking.paymentStatus === PaymentStatus.PAID ||
      (booking.holdExpiresAt && booking.holdExpiresAt <= now)
    ) {
      invalidReason = 'BOOKING_NOT_PAYABLE'
    }
  } else if (parsed.kind === 'ORDER') {
    const order = await paymentRepo.findOrderByCode(parsed.orderCode)
    if (!order) {
      logger.warn({ orderCode: parsed.orderCode }, 'Webhook order not found')
      return { ignored: true, reason: 'TARGET_NOT_FOUND' }
    }
    userId = order.userId
    orderId = order.id
    shopId = order.shopId
    expectedAmount = order.finalTotal
    orderMeta = {
      sessionId: order.sessionId,
      utmSource: order.utmSource,
      utmMedium: order.utmMedium,
      utmCampaign: order.utmCampaign,
      searchDistrict: order.shippingDistrict ?? order.venue?.district ?? null,
    }
    if (
      order.status === OrderStatus.CANCELLED ||
      order.paymentStatus === PaymentStatus.PAID ||
      (order.booking &&
        (order.booking.status === BookingStatus.CANCELLED ||
          order.booking.status === BookingStatus.PENDING_HOLD))
    ) {
      invalidReason = 'ORDER_NOT_PAYABLE'
    }
  } else if (parsed.kind === 'COMBINED') {
    const [booking, order] = await Promise.all([
      paymentRepo.findBookingForPayment(parsed.bookingId),
      paymentRepo.findOrderForPayment(parsed.orderId),
    ])
    if (!booking || !order) {
      logger.warn({ parsed }, 'Webhook combined target not found')
      return { ignored: true, reason: 'TARGET_NOT_FOUND' }
    }
    userId = booking.userId
    bookingId = booking.id
    orderId = order.id
    venueId = booking.court.venueId
    shopId = order.shopId
    expectedAmount = booking.finalAmount + order.finalTotal
    orderMeta = {
      sessionId: order.sessionId,
      utmSource: order.utmSource,
      utmMedium: order.utmMedium,
      utmCampaign: order.utmCampaign,
      searchDistrict: order.shippingDistrict ?? order.venue?.district ?? null,
    }
    if (
      booking.userId !== order.userId ||
      (order.bookingId !== null && order.bookingId !== booking.id) ||
      booking.paymentMode === PaymentMode.SPLIT_MATCH ||
      booking.status === BookingStatus.CANCELLED ||
      booking.paymentStatus === PaymentStatus.PAID ||
      (booking.holdExpiresAt && booking.holdExpiresAt <= now) ||
      order.status === OrderStatus.CANCELLED ||
      order.paymentStatus === PaymentStatus.PAID
    ) {
      invalidReason = 'COMBINED_NOT_PAYABLE'
    }
  } else if (parsed.kind === 'SPLIT_SHARE') {
    const share = await paymentRepo.findShareByTransferContent(
      parsed.transferContent,
    )
    if (!share) {
      logger.warn(
        { transferContent: parsed.transferContent },
        'Webhook share not found',
      )
      return { ignored: true, reason: 'TARGET_NOT_FOUND' }
    }
    userId = share.userId
    bookingId = share.bookingId
    splitShareId = share.id
    venueId = share.booking.court.venueId
    expectedAmount =
      share.shareAmount > share.discountAmount
        ? share.shareAmount - share.discountAmount
        : 0n
    if (
      share.status !== PaymentStatus.PENDING ||
      share.expiresAt <= now ||
      share.booking.status !== BookingStatus.PENDING_HOLD ||
      (share.booking.holdExpiresAt && share.booking.holdExpiresAt <= now)
    ) {
      invalidReason = 'SHARE_NOT_PAYABLE'
    }
  } else if (parsed.kind === 'COVER_REMAINING') {
    const match = await paymentRepo.findRemainingSharesByBookingId(
      parsed.bookingId,
    )
    if (!match || !match.booking) {
      logger.warn(
        { bookingId: parsed.bookingId },
        'Webhook cover-remaining match not found',
      )
      return { ignored: true, reason: 'TARGET_NOT_FOUND' }
    }
    userId = match.hostUserId
    bookingId = match.booking.id
    coverMatchId = match.id
    venueId = match.booking.court.venueId
    const allShares = match.booking.splitShares
    const hasInvalidShare = allShares.some(
      (s) =>
        (s.status !== PaymentStatus.PAID &&
          s.status !== PaymentStatus.PENDING) ||
        (s.status === PaymentStatus.PENDING && s.expiresAt <= now),
    )
    const pendingShares = allShares.filter(
      (s) => s.status === PaymentStatus.PENDING,
    )
    expectedAmount = pendingShares.reduce((sum, s) => {
      const net =
        s.shareAmount > s.discountAmount ? s.shareAmount - s.discountAmount : 0n
      return sum + net
    }, 0n)
    if (
      match.booking.status !== BookingStatus.PENDING_HOLD ||
      (match.booking.holdExpiresAt && match.booking.holdExpiresAt <= now) ||
      hasInvalidShare ||
      pendingShares.length === 0
    ) {
      invalidReason = 'COVER_REMAINING_NOT_PAYABLE'
    }
  }

  if (userId === null) {
    return { ignored: true, reason: 'USER_NOT_RESOLVED' }
  }

  const recordFailedWebhookTx = async (errorCode: string) => {
    try {
      await paymentRepo.createPaymentTransaction({
        userId,
        bookingId,
        orderId,
        splitShareId,
        transactionType:
          parsed.kind === 'WALLET_TOPUP'
            ? TransactionType.WALLET_TOPUP
            : TransactionType.PAYMENT,
        provider: PaymentProvider.VIETQR,
        providerTransId: payload.id,
        amount: payload.transferAmount,
        checksumSignature,
        rawWebhookPayload: rawText,
        errorCode,
        status: PaymentStatus.FAILED,
      })
    } catch (err) {
      if (isUniqueConstraintPrismaError(err)) {
        return { ignored: true as const, reason: 'DUPLICATE_TRANSACTION' }
      }
      throw err
    }
    return {
      processed: false as const,
      status: PaymentStatus.FAILED,
      errorCode,
    }
  }

  if (invalidReason || payload.transferAmount < expectedAmount) {
    const errorCode = invalidReason ?? 'UNDERPAID_AMOUNT'
    const failed = await recordFailedWebhookTx(errorCode)
    notifyAdmins({
      type: 'SYSTEM_ALERT',
      title: 'Giao dịch VietQR cần đối soát',
      message: `Giao dịch ${payload.id} (${payload.transferAmount.toString()}đ) của User #${userId} lỗi: ${errorCode} (cần ${expectedAmount.toString()}đ).`,
      data: {
        userId,
        providerTransId: payload.id,
        errorCode,
        transferAmount: payload.transferAmount.toString(),
        expectedAmount: expectedAmount.toString(),
      },
    })
    return failed
  }

  let txResult: {
    transaction: Awaited<ReturnType<typeof paymentRepo.createPaymentTransaction>>
    extendedHoldUntil: Date | null
    bookingConfirmed: boolean
    overpaidRefundAmount: bigint
    participantIds: number[]
  }

  try {
    txResult = await prisma.$transaction(async (tx) => {
      let extendedHoldUntil: Date | null = null
      let bookingConfirmed = false
      let participantIds: number[] = []
      let overpaidRefundAmount = 0n
      let effectiveExpectedAmount = expectedAmount

      if (parsed.kind === 'WALLET_TOPUP') {
        await paymentRepo.creditWallet(userId, payload.transferAmount, tx)
      } else {
        if (coverMatchId !== null) {
          let coverRes: {
            bookingId: number
            paidShareCount: number
            totalCoveredAmount?: bigint
            participantIds?: number[]
          }
          try {
            coverRes = await markRemainingSharesPaidByHostInTx(
              tx,
              coverMatchId,
              userId,
              now,
            )
          } catch (err) {
            if (err instanceof ConflictError) {
              throw new WebhookTargetConflictError('COVER_REMAINING_CONFLICT')
            }
            throw err
          }
          participantIds = coverRes.participantIds ?? []
          effectiveExpectedAmount =
            coverRes.totalCoveredAmount ?? expectedAmount
          if (effectiveExpectedAmount > payload.transferAmount) {
            throw new WebhookTargetConflictError('UNDERPAID_AMOUNT')
          }
          bookingConfirmed = true
        } else if (splitShareId !== null) {
          const shareRes = await markSplitSharePaidInTx(tx, splitShareId, now)
          if (!shareRes.updated) {
            throw new WebhookTargetConflictError('SHARE_STATE_CONFLICT')
          }
          if (shareRes.netPayableAmount !== undefined) {
            effectiveExpectedAmount = shareRes.netPayableAmount
            if (effectiveExpectedAmount > payload.transferAmount) {
              throw new WebhookTargetConflictError('UNDERPAID_AMOUNT')
            }
          }
          extendedHoldUntil = shareRes.extendedHoldUntil
          bookingConfirmed = shareRes.bookingConfirmed
          participantIds = shareRes.participantIds ?? []
        } else {
          if (bookingId !== null) {
            const bookingRes = await confirmBookingPaidInTx(tx, bookingId, now)
            if (!bookingRes.updated) {
              throw new WebhookTargetConflictError('BOOKING_STATE_CONFLICT')
            }
            bookingConfirmed = true
          }
          if (orderId !== null) {
            const orderUpdatedCount = await paymentRepo.markOrderPaymentPaid(
              orderId,
              tx,
            )
            if (orderUpdatedCount !== 1) {
              throw new WebhookTargetConflictError('ORDER_STATE_CONFLICT')
            }
          }
        }

        if (payload.transferAmount > effectiveExpectedAmount) {
          overpaidRefundAmount = payload.transferAmount - effectiveExpectedAmount
          await paymentRepo.creditWallet(userId, overpaidRefundAmount, tx)
        }
      }

      const txRecord = await paymentRepo.createPaymentTransaction(
        {
          userId,
          bookingId,
          orderId,
          splitShareId,
          transactionType:
            parsed.kind === 'WALLET_TOPUP'
              ? TransactionType.WALLET_TOPUP
              : TransactionType.PAYMENT,
          provider: PaymentProvider.VIETQR,
          providerTransId: payload.id,
          amount: payload.transferAmount,
          checksumSignature,
          rawWebhookPayload: rawText,
          status: PaymentStatus.PAID,
        },
        tx,
      )

      if (overpaidRefundAmount > 0n) {
        await paymentRepo.createPaymentTransaction(
          {
            userId,
            bookingId,
            orderId: coverMatchId !== null ? null : orderId,
            splitShareId: coverMatchId !== null ? null : splitShareId,
            transactionType: TransactionType.WALLET_REFUND,
            provider: PaymentProvider.INTERNAL_WALLET,
            providerTransId:
              coverMatchId !== null
                ? `OVERPAY-COVER-${payload.id}`
                : `OVERPAY-${payload.id}`,
            amount: overpaidRefundAmount,
            checksumSignature: 'system-internal-overpay-refund',
            rawWebhookPayload: safeJsonStringify({
              reason:
                coverMatchId !== null
                  ? 'Hoàn tiền dư do thành viên đã thanh toán trước khi Host trả bù'
                  : 'Hoàn tiền dư do chuyển khoản vượt số tiền cần thanh toán',
              originalTransId: payload.id,
              expectedAmount: effectiveExpectedAmount.toString(),
              transferAmount: payload.transferAmount.toString(),
            }),
            status: PaymentStatus.PAID,
          },
          tx,
        )
      }

      if (parsed.kind !== 'WALLET_TOPUP') {
        await markReferralFirstPaymentInTx(userId, effectiveExpectedAmount, tx)
      }

      return {
        transaction: txRecord,
        extendedHoldUntil,
        bookingConfirmed,
        overpaidRefundAmount,
        participantIds,
      }
    })
  } catch (err) {
    if (isUniqueConstraintPrismaError(err)) {
      return { ignored: true, reason: 'DUPLICATE_TRANSACTION' }
    }
    if (err instanceof WebhookTargetConflictError) {
      const failedResult = await recordFailedWebhookTx(err.errorCode)
      if (!('ignored' in failedResult && failedResult.ignored)) {
        notifyAdmins({
          type: 'SYSTEM_ALERT',
          title: 'Cảnh báo giao dịch VietQR xung đột trạng thái',
          message: `Giao dịch ${payload.id} (${payload.transferAmount.toString()}đ) từ User #${userId} không khớp trạng thái đích (${err.errorCode}). Cần kiểm tra đối soát/hoàn ví.`,
          data: {
            userId,
            providerTransId: payload.id,
            errorCode: err.errorCode,
          },
        })
      }
      return failedResult
    }
    throw err
  }

  if (parsed.kind === 'WALLET_TOPUP') {
    await recordSecurityAuditLog({
      req,
      actionType: SecurityActionType.WALLET_TOPUP,
      targetEntity: 'PaymentTransaction',
      targetId: txResult.transaction.id,
      details: `User #${userId} topped up ${payload.transferAmount.toString()}đ via VIETQR (${payload.id})`,
      severity: SeverityLevel.INFO,
      userId,
    })
  }
  if (txResult.overpaidRefundAmount > 0n) {
    await recordSecurityAuditLog({
      req,
      actionType: SecurityActionType.WALLET_REFUND,
      targetEntity: 'PaymentTransaction',
      targetId: txResult.transaction.id,
      details: `Refunded excess ${txResult.overpaidRefundAmount.toString()}đ to User #${userId} wallet for ${parsed.kind} (${payload.id})`,
      severity: SeverityLevel.INFO,
      userId,
    })
  }

  safeEmitToUser(userId, 'payment_success', {
    transactionId: txResult.transaction.id,
    amount: payload.transferAmount.toString(),
    bookingId,
    orderId,
    splitShareId,
    kind: parsed.kind,
  })
  if (txResult.bookingConfirmed && bookingId !== null && venueId !== undefined) {
    safeEmitToRoom(`venue:${venueId}`, 'booking_paid', { bookingId })
  }
  if (txResult.bookingConfirmed && bookingId !== null) {
    void recordPaidBookingAnalyticsEvent(bookingId, req, true)
  }
  if (orderId !== null && shopId !== undefined) {
    safeEmitToRoom(`shop:${shopId}`, 'order_paid', { orderId })
  }
  if (orderId !== null) {
    void recordServerAnalyticsEvent({
      eventType: EventType.PURCHASE,
      userId,
      sessionId: orderMeta?.sessionId ?? null,
      pageUrl: '/shop/checkout',
      targetEntityType: 'Order',
      targetEntityId: orderId,
      utmSource: orderMeta?.utmSource ?? null,
      utmMedium: orderMeta?.utmMedium ?? null,
      utmCampaign: orderMeta?.utmCampaign ?? null,
      searchDistrict: orderMeta?.searchDistrict ?? null,
      skipUserAgentDeviceFallback: true,
      req,
    })
  }
  if (txResult.extendedHoldUntil && bookingId !== null) {
    const recipients = new Set<number>([userId, ...txResult.participantIds])
    for (const uid of recipients) {
      safeEmitToUser(uid, 'match_hold_extended', {
        bookingId,
        holdExpiresAt: txResult.extendedHoldUntil,
      })
    }
  }
  if (txResult.participantIds.length > 0) {
    for (const uid of txResult.participantIds) {
      if (uid !== userId) {
        safeEmitToUser(uid, 'match_share_updated', {
          bookingId,
          bookingConfirmed: txResult.bookingConfirmed,
        })
      }
    }
  }
  if (parsed.kind !== 'WALLET_TOPUP') {
    void notifyPaymentConfirmationEmails({
      bookingId,
      orderId,
      bookingConfirmed: txResult.bookingConfirmed,
    })
  }

  return {
    processed: true,
    status: PaymentStatus.PAID,
    transactionId: txResult.transaction.id,
  }
}

export async function getMyWallet(userId: number) {
  const wallet = await paymentRepo.getWalletBalance(userId)
  if (!wallet) {
    throw new NotFoundError('Tài khoản không tồn tại')
  }
  return wallet
}

export async function listMyTransactions(
  userId: number,
  query: ListMyTransactionsQueryInput,
) {
  const skip = (query.page - 1) * query.limit
  const { totalItems, items } = await paymentRepo.listTransactionsByUser(
    userId,
    {
      transactionType: query.transactionType,
      status: query.status,
      onlyPayouts: query.onlyPayouts,
    },
    skip,
    query.limit,
  )

  return {
    items,
    pagination: { page: query.page, limit: query.limit, totalItems },
  }
}

export async function listTransactionsForAdmin(
  query: ListAdminTransactionsQueryInput,
) {
  const skip = (query.page - 1) * query.limit
  const { totalItems, items } = await paymentRepo.listTransactionsForAdmin(
    {
      transactionType: query.transactionType,
      provider: query.provider,
      status: query.status,
      errorCode: query.errorCode,
      excludePayouts: query.excludePayouts,
      search: query.search,
      from: query.from,
      to: query.to,
    },
    skip,
    query.limit,
  )
  return {
    items,
    pagination: { page: query.page, limit: query.limit, totalItems },
  }
}

async function assertSandboxOwnership(
  actor: { userId: number; role: UserRole },
  transferContent: string,
  req: Request,
): Promise<void> {
  if (actor.role === UserRole.ADMIN) return

  const parsed = parseTransferContent(transferContent)
  if (!parsed) {
    throw new BadRequestError(
      'Nội dung chuyển khoản không khớp bất kỳ giao dịch nào',
    )
  }

  let ownerIds: number[] = []
  let targetEntity = 'Payment'
  let targetId = 0

  if (parsed.kind === 'WALLET_TOPUP') {
    ownerIds = [parsed.userId]
    targetEntity = 'User'
    targetId = parsed.userId
  } else if (parsed.kind === 'BOOKING') {
    const b = await paymentRepo.findBookingByCode(parsed.bookingCode)
    if (!b) throw new NotFoundError('Lịch đặt sân không tồn tại')
    ownerIds = [b.userId]
    targetEntity = 'Booking'
    targetId = b.id
  } else if (parsed.kind === 'ORDER') {
    const o = await paymentRepo.findOrderByCode(parsed.orderCode)
    if (!o) throw new NotFoundError('Đơn hàng không tồn tại')
    ownerIds = [o.userId]
    targetEntity = 'Order'
    targetId = o.id
  } else if (parsed.kind === 'COMBINED') {
    const [b, o] = await Promise.all([
      paymentRepo.findBookingForPayment(parsed.bookingId),
      paymentRepo.findOrderForPayment(parsed.orderId),
    ])
    if (!b || !o) {
      throw new NotFoundError('Không tìm thấy lịch đặt sân hoặc đơn hàng gộp')
    }
    ownerIds = [b.userId, o.userId]
    targetEntity = 'Booking'
    targetId = b.id
  } else if (parsed.kind === 'SPLIT_SHARE') {
    const s = await paymentRepo.findShareByTransferContent(
      parsed.transferContent,
    )
    if (!s) throw new NotFoundError('Phần chia tiền không tồn tại')
    ownerIds = [s.userId]
    targetEntity = 'SplitPaymentShare'
    targetId = s.id
  } else if (parsed.kind === 'COVER_REMAINING') {
    const m = await paymentRepo.findRemainingSharesByBookingId(parsed.bookingId)
    if (!m) throw new NotFoundError('Phòng ghép đội không tồn tại')
    ownerIds = [m.hostUserId]
    targetEntity = 'TeamMatch'
    targetId = m.id
  }

  if (ownerIds.some((id) => id !== actor.userId)) {
    await recordSecurityAuditLog({
      req,
      actionType: SecurityActionType.ABAC_DENIED,
      targetEntity,
      targetId,
      details: `User #${actor.userId} attempted sandbox payment for another user (${transferContent})`,
      severity: SeverityLevel.WARNING,
      userId: actor.userId,
    })
    throw new ForbiddenError(
      'Bạn chỉ được xác nhận thanh toán Sandbox cho giao dịch của chính mình',
    )
  }
}

export async function simulateSandboxVietQrPayment(
  actor: { userId: number; role: UserRole },
  input: SandboxVietQrBodyInput,
  req: Request,
) {
  if (
    envConfig.NODE_ENV === 'production' ||
    envConfig.ENABLE_SANDBOX_PAYMENT === false
  ) {
    throw new ForbiddenError(
      'Chức năng giả lập Sandbox không khả dụng trên môi trường này',
    )
  }
  await assertSandboxOwnership(actor, input.transferContent, req)

  const providerTransId = `SANDBOX-${Date.now()}-${randomBytes(4).toString('hex').toUpperCase()}`
  return handleSepayWebhook(
    {
      id: providerTransId,
      transferType: 'in',
      transferAmount: input.amount,
      content: input.transferContent,
      gateway: 'SANDBOX_VIETQR',
      transactionDate: new Date().toISOString(),
    },
    req,
  )
}

export async function getWalletTopupStatus(
  userId: number,
  input: WalletTopupStatusQueryInput,
  req?: Request,
) {
  const parsed = parseTransferContent(input.transferContent)
  if (!parsed || parsed.kind !== 'WALLET_TOPUP') {
    throw new BadRequestError('Nội dung chuyển khoản nạp ví không hợp lệ')
  }
  if (parsed.userId !== userId) {
    if (req) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'User',
        targetId: parsed.userId,
        details: `User #${userId} attempted to check wallet topup status of User #${parsed.userId}`,
        severity: SeverityLevel.WARNING,
        userId,
      })
    }
    throw new ForbiddenError('Bạn không có quyền kiểm tra giao dịch nạp ví này')
  }
  const txRecord = await paymentRepo.findPaidWalletTopupByContent(
    userId,
    input.transferContent,
  )
  return {
    paid: Boolean(txRecord),
    transactionId: txRecord?.id ?? null,
    amount: txRecord?.amount ?? null,
    paidAt: txRecord?.createdAt ?? null,
  }
}

export function verifySignedDocument(input: VerifyDocumentBodyInput) {
  const payload: DocumentSignaturePayload = {
    docType: input.docType,
    code: input.code,
    amount: input.amount,
    paymentStatus: input.paymentStatus,
    issuedAt: input.issuedAt,
  }
  const valid = verifyDocumentSignature(payload, input.signature)
  return {
    valid,
    docType: input.docType,
    code: input.code,
    algorithm: 'HMAC-SHA256',
  }
}
