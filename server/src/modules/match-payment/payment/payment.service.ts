import { createHash, randomBytes } from 'node:crypto'
import type { Request } from 'express'
import {
  BookingStatus,
  OrderStatus,
  PaymentMode,
  PaymentProvider,
  PaymentStatus,
  Prisma,
  SecurityActionType,
  SeverityLevel,
  TransactionType,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import {
  BadRequestError,
  ForbiddenError,
  isUniqueConstraintPrismaError,
  NotFoundError,
} from '@/common/errors'
import { buildVietQrUrl } from '@/common/helpers'
import { createLogger } from '@/common/logger'
import { getIO } from '@/common/websocket'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import { confirmBookingPaidInTx } from '@/modules/booking-o2o/booking/booking.service'
import { processReferralRewardOnFirstPayment } from '@/modules/engage-promo/referral/referral.service'
import {
  markRemainingSharesPaidByHostInTx,
  markSplitSharePaidInTx,
} from '@/modules/match-payment/team-match/team-match.service'
import * as paymentRepo from './payment.repo'
import type {
  ListMyTransactionsQueryInput,
  PaymentTargetInput,
  SepayWebhookBodyInput,
  WalletTopupBodyInput,
} from './payment.schema'

const logger = createLogger('PaymentService')

type DbClient = Prisma.TransactionClient | typeof prisma

export type ParsedTransferTarget =
  | { kind: 'COMBINED'; bookingId: number; orderId: number }
  | { kind: 'COVER_REMAINING'; bookingId: number }
  | { kind: 'SPLIT_SHARE'; transferContent: string }
  | { kind: 'WALLET_TOPUP'; userId: number }
  | { kind: 'BOOKING'; bookingCode: string }
  | { kind: 'ORDER'; orderCode: string }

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

function computeWebhookChecksum(req: Request, rawText: string): string {
  const sig = req.headers['x-sepay-signature']
  if (typeof sig === 'string' && sig.trim().length > 0) {
    return sig.trim()
  }
  return createHash('sha256').update(rawText).digest('hex')
}

export function parseTransferContent(content: string): ParsedTransferTarget | null {
  const text = content.trim()
  if (!text) return null

  const combinedMatch = text.match(/\bGOPB(\d+)O(\d+)\b/i)
  if (combinedMatch) {
    return {
      kind: 'COMBINED',
      bookingId: Number(combinedMatch[1]),
      orderId: Number(combinedMatch[2]),
    }
  }

  const coverMatch = text.match(/\bSPSA(\d+)[0-9A-F]{4}\b/i)
  if (coverMatch) {
    return {
      kind: 'COVER_REMAINING',
      bookingId: Number(coverMatch[1]),
    }
  }

  const shareMatch = text.match(/\b(SPS\d+U\d+[0-9A-F]{4})\b/i)
  if (shareMatch) {
    return {
      kind: 'SPLIT_SHARE',
      transferContent: shareMatch[1].toUpperCase(),
    }
  }

  const topupMatch = text.match(/\bNAPVI(\d+)X[0-9A-F]{6}\b/i)
  if (topupMatch) {
    return {
      kind: 'WALLET_TOPUP',
      userId: Number(topupMatch[1]),
    }
  }

  const bkMatch = text.match(/\bBK[-\s]?(\d{8})[-\s]?([0-9A-F]{8})\b/i)
  if (bkMatch) {
    return {
      kind: 'BOOKING',
      bookingCode: `BK-${bkMatch[1]}-${bkMatch[2].toUpperCase()}`,
    }
  }

  const ordMatch = text.match(/\bORD[-\s]?(\d{8})[-\s]?([0-9A-F]{8})\b/i)
  if (ordMatch) {
    return {
      kind: 'ORDER',
      orderCode: `ORD-${ordMatch[1]}-${ordMatch[2].toUpperCase()}`,
    }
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
): void {
  if (order.status === OrderStatus.CANCELLED) {
    throw new BadRequestError('Đơn hàng đã bị hủy')
  }
  if (order.paymentStatus === PaymentStatus.PAID) {
    throw new BadRequestError('Đơn hàng này đã được thanh toán')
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
    validateBookingPayable(booking, now)
    validateOrderPayable(order)

    return {
      userId: actorUserId,
      amount: booking.finalAmount + order.finalTotal,
      bookingId: booking.id,
      orderId: order.id,
      venueId: booking.court.venueId,
      shopId: order.shopId,
      transferContent: `GOPB${booking.id}O${order.id}`,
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
    validateOrderPayable(order)

    return {
      userId: actorUserId,
      amount: order.finalTotal,
      orderId: order.id,
      shopId: order.shopId,
      transferContent: order.orderCode,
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
    if (share.expiresAt <= now || share.booking.status !== BookingStatus.PENDING_HOLD) {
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
  if (match.booking.splitShares.length === 0) {
    throw new BadRequestError('Không còn phần chia tiền nào cần thanh toán')
  }

  const totalRemaining = match.booking.splitShares.reduce((sum, s) => {
    const net = s.shareAmount > s.discountAmount ? s.shareAmount - s.discountAmount : 0n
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

    if (target.amount > 0n) {
      const deducted = await paymentRepo.deductWalletAtomic(userId, target.amount, tx)
      if (deducted !== 1) {
        throw new BadRequestError('Số dư ví không đủ để thanh toán')
      }
    }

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

    let extendedHoldUntil: Date | null = null
    let bookingConfirmed = false

    if (target.coverRemainingMatchId !== undefined) {
      await markRemainingSharesPaidByHostInTx(tx, target.coverRemainingMatchId, userId, now)
      bookingConfirmed = true
    } else if (target.splitShareId !== undefined) {
      const shareRes = await markSplitSharePaidInTx(tx, target.splitShareId, now)
      extendedHoldUntil = shareRes.extendedHoldUntil
      bookingConfirmed = shareRes.bookingConfirmed
    } else {
      if (target.bookingId !== undefined) {
        await confirmBookingPaidInTx(tx, target.bookingId, now)
        bookingConfirmed = true
      }
      if (target.orderId !== undefined) {
        await paymentRepo.markOrderPaymentPaid(target.orderId, tx)
      }
    }

    await processReferralRewardOnFirstPayment(userId, tx)

    return {
      transaction: txRecord,
      target,
      extendedHoldUntil,
      bookingConfirmed,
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
  }

  if (result.target.orderId !== undefined && result.target.shopId !== undefined) {
    safeEmitToRoom(`shop:${result.target.shopId}`, 'order_paid', {
      orderId: result.target.orderId,
    })
  }

  if (result.extendedHoldUntil && result.target.bookingId !== undefined) {
    safeEmitToUser(userId, 'match_hold_extended', {
      bookingId: result.target.bookingId,
      holdExpiresAt: result.extendedHoldUntil,
    })
  }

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

  const existing = await paymentRepo.findTransactionByProviderTransId(
    PaymentProvider.VIETQR,
    payload.id,
  )
  if (existing) {
    return { ignored: true, reason: 'DUPLICATE_TRANSACTION' }
  }

  const rawText = req.rawBody ? req.rawBody.toString('utf8') : safeJsonStringify(payload)
  const checksumSignature = computeWebhookChecksum(req, rawText)
  const contentText = payload.content || payload.description || ''
  const parsed = parseTransferContent(contentText)

  if (!parsed) {
    logger.warn({ transId: payload.id, contentText }, 'Webhook content matched no target')
    return { ignored: true, reason: 'UNMATCHED_CONTENT' }
  }

  // Resolve target user & expected amount before opening write transaction
  let userId: number | null = null
  let expectedAmount = 0n
  let bookingId: number | null = null
  let orderId: number | null = null
  let splitShareId: number | null = null
  let coverMatchId: number | null = null
  let venueId: number | undefined
  let shopId: number | undefined
  let invalidReason: string | null = null

  if (parsed.kind === 'WALLET_TOPUP') {
    const user = await paymentRepo.findUserById(parsed.userId)
    if (!user) {
      logger.warn({ userId: parsed.userId }, 'Webhook topup user not found')
      return { ignored: true, reason: 'USER_NOT_FOUND' }
    }
    userId = user.id
    expectedAmount = payload.transferAmount
  } else if (parsed.kind === 'BOOKING') {
    const booking = await paymentRepo.findBookingByCode(parsed.bookingCode)
    if (!booking) {
      logger.warn({ bookingCode: parsed.bookingCode }, 'Webhook booking not found')
      return { ignored: true, reason: 'TARGET_NOT_FOUND' }
    }
    userId = booking.userId
    bookingId = booking.id
    venueId = booking.court.venueId
    expectedAmount = booking.finalAmount
    if (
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
    if (
      order.status === OrderStatus.CANCELLED ||
      order.paymentStatus === PaymentStatus.PAID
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
    if (
      booking.status === BookingStatus.CANCELLED ||
      booking.paymentStatus === PaymentStatus.PAID ||
      order.status === OrderStatus.CANCELLED ||
      order.paymentStatus === PaymentStatus.PAID
    ) {
      invalidReason = 'COMBINED_NOT_PAYABLE'
    }
  } else if (parsed.kind === 'SPLIT_SHARE') {
    const share = await paymentRepo.findShareByTransferContent(parsed.transferContent)
    if (!share) {
      logger.warn({ transferContent: parsed.transferContent }, 'Webhook share not found')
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
      share.booking.status !== BookingStatus.PENDING_HOLD
    ) {
      invalidReason = 'SHARE_NOT_PAYABLE'
    }
  } else if (parsed.kind === 'COVER_REMAINING') {
    const match = await paymentRepo.findRemainingSharesByBookingId(parsed.bookingId)
    if (!match || !match.booking) {
      logger.warn({ bookingId: parsed.bookingId }, 'Webhook cover-remaining match not found')
      return { ignored: true, reason: 'TARGET_NOT_FOUND' }
    }
    userId = match.hostUserId
    bookingId = match.booking.id
    coverMatchId = match.id
    venueId = match.booking.court.venueId
    expectedAmount = match.booking.splitShares.reduce((sum, s) => {
      const net = s.shareAmount > s.discountAmount ? s.shareAmount - s.discountAmount : 0n
      return sum + net
    }, 0n)
    if (
      match.booking.status !== BookingStatus.PENDING_HOLD ||
      match.booking.splitShares.length === 0
    ) {
      invalidReason = 'COVER_REMAINING_NOT_PAYABLE'
    }
  }

  if (userId === null) {
    return { ignored: true, reason: 'USER_NOT_RESOLVED' }
  }

  if (invalidReason || payload.transferAmount < expectedAmount) {
    const errorCode = invalidReason ?? 'UNDERPAID_AMOUNT'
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
        return { ignored: true, reason: 'DUPLICATE_TRANSACTION' }
      }
      throw err
    }
    return { processed: false, status: PaymentStatus.FAILED, errorCode }
  }

  let txResult: {
    transaction: Awaited<ReturnType<typeof paymentRepo.createPaymentTransaction>>
    extendedHoldUntil: Date | null
    bookingConfirmed: boolean
  }

  try {
    txResult = await prisma.$transaction(async (tx) => {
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

      let extendedHoldUntil: Date | null = null
      let bookingConfirmed = false

      if (parsed.kind === 'WALLET_TOPUP') {
        await paymentRepo.creditWallet(userId, payload.transferAmount, tx)
      } else {
        if (coverMatchId !== null) {
          await markRemainingSharesPaidByHostInTx(tx, coverMatchId, userId, now)
          bookingConfirmed = true
        } else if (splitShareId !== null) {
          const shareRes = await markSplitSharePaidInTx(tx, splitShareId, now)
          extendedHoldUntil = shareRes.extendedHoldUntil
          bookingConfirmed = shareRes.bookingConfirmed
        } else {
          if (bookingId !== null) {
            await confirmBookingPaidInTx(tx, bookingId, now)
            bookingConfirmed = true
          }
          if (orderId !== null) {
            await paymentRepo.markOrderPaymentPaid(orderId, tx)
          }
        }
        await processReferralRewardOnFirstPayment(userId, tx)
      }

      return { transaction: txRecord, extendedHoldUntil, bookingConfirmed }
    })
  } catch (err) {
    if (isUniqueConstraintPrismaError(err)) {
      return { ignored: true, reason: 'DUPLICATE_TRANSACTION' }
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

  if (orderId !== null && shopId !== undefined) {
    safeEmitToRoom(`shop:${shopId}`, 'order_paid', { orderId })
  }

  if (txResult.extendedHoldUntil && bookingId !== null) {
    safeEmitToUser(userId, 'match_hold_extended', {
      bookingId,
      holdExpiresAt: txResult.extendedHoldUntil,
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
    },
    skip,
    query.limit,
  )

  return {
    items,
    pagination: { page: query.page, limit: query.limit, totalItems },
  }
}
