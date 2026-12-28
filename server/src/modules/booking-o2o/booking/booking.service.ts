import type { Request } from 'express'
import {
  BookingStatus,
  CourtStatus,
  PaymentMode,
  PaymentStatus,
  Prisma,
  SecurityActionType,
  SeverityLevel,
  UserRole,
  VenueStatus,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { BOOKING_CONSTANTS } from '@/common/constants'
import { normalizeLocationName } from '@/common/constants/districts'
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '@/common/errors'
import { extractClientIp, generateBusinessCode } from '@/common/helpers'
import {
  generateQrCheckinToken,
  verifyQrCheckinToken,
} from '@/common/helpers/qr.helper'
import { generateBookingTicketPdf } from '@/common/helpers/pdf.helper'
import { getIO } from '@/common/websocket'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import {
  applyVoucherInTx,
  evaluateVoucherForUser,
  releaseVoucherInTx,
} from '@/modules/engage-promo/voucher/voucher.service'
import { creditBookingPartnerPayoutInTx } from '@/modules/match-payment/payment/partner-payout.service'
import { expireAttachedPendingOrdersInTx } from '@/modules/marketplace/order/order.service'
import {
  notifyReferralRewardEarned,
  processReferralRewardOnCompletion,
  revertReferralFirstPaymentIfNeededInTx,
} from '@/modules/engage-promo/referral/referral.service'
import { notifyUser } from '@/modules/engage-promo/notification/notification.service'
import { calculateCourtPrice } from '@/modules/booking-o2o/court/court.service'
import { timeStringToMinutes } from '@/modules/booking-o2o/court/court.schema'
import * as bookingRepo from './booking.repo'
import type {
  CancelBookingBodyInput,
  CheckinBodyInput,
  CreateBookingBodyInput,
  ForceCancelBookingBodyInput,
  ListAdminBookingsQueryInput,
  ListMyBookingsQueryInput,
  ListVenueBookingsQueryInput,
} from './booking.schema'

const VN_OFFSET_MS = 7 * 60 * 60 * 1000
const RENTAL_ELIGIBLE_STATUSES = new Set<BookingStatus>([
  BookingStatus.CONFIRMED,
  BookingStatus.CHECKED_IN,
])

export interface BookingActor {
  userId: number
  role: UserRole
}

export interface CreateBookingInTxParams {
  userId: number
  courtId: number
  bookingDate: string
  startTime: string
  endTime: string
  paymentMode?: PaymentMode
  voucherCode?: string
  customerNote?: string
  sessionId?: string
  utmSource?: string
  utmMedium?: string
  utmCampaign?: string
  now?: Date
}

function parseIsoDateToUtcMidnight(dateStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

function parseTimeStringToUtcDate(timeStr: string): Date {
  const [hours, minutes] = timeStr.trim().split(':').map(Number)
  return new Date(Date.UTC(1970, 0, 1, hours ?? 0, minutes ?? 0, 0))
}

function dateTimeToMinutes(dt: Date): number {
  return dt.getUTCHours() * 60 + dt.getUTCMinutes()
}

function formatDateTimeToHHMM(dt: Date): string {
  const hours = String(dt.getUTCHours()).padStart(2, '0')
  const minutes = String(dt.getUTCMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}

function slotStartToUtcMs(bookingDateStr: string, startTimeStr: string): number {
  const [year, month, day] = bookingDateStr.split('-').map(Number)
  const [hours, minutes] = startTimeStr.trim().split(':').map(Number)
  return Date.UTC(year, month - 1, day, hours ?? 0, minutes ?? 0, 0) - VN_OFFSET_MS
}

function getBookingStartUtcMs(bookingDate: Date, startTime: Date): number {
  return (
    bookingDate.getTime() +
    startTime.getUTCHours() * 60 * 60 * 1000 +
    startTime.getUTCMinutes() * 60 * 1000 -
    VN_OFFSET_MS
  )
}

function extractTicketIssuedAt(ticketInfo: Prisma.JsonValue): Date | null {
  if (
    ticketInfo &&
    typeof ticketInfo === 'object' &&
    !Array.isArray(ticketInfo) &&
    'issuedAt' in ticketInfo &&
    typeof ticketInfo.issuedAt === 'string'
  ) {
    const parsed = new Date(ticketInfo.issuedAt)
    if (!Number.isNaN(parsed.getTime())) {
      return parsed
    }
  }
  return null
}

async function resolveBookingPaidAt(
  booking: { id: number; ticketInfo: Prisma.JsonValue },
  db?: Prisma.TransactionClient,
): Promise<Date | null> {
  const fromPaymentTx = await bookingRepo.findBookingPaidAt(booking.id, db)
  if (fromPaymentTx) {
    return fromPaymentTx
  }
  return extractTicketIssuedAt(booking.ticketInfo)
}

function computeCancelWindowExpiresAt(
  booking: {
    paymentMode: PaymentMode
    status: BookingStatus
    paymentStatus: PaymentStatus
    bookingDate: Date
    startTime: Date
  },
  paidAt: Date | null,
): Date | null {
  if (
    booking.paymentMode !== PaymentMode.FULL_PAYMENT ||
    booking.status !== BookingStatus.CONFIRMED ||
    booking.paymentStatus !== PaymentStatus.PAID ||
    !paidAt
  ) {
    return null
  }
  const windowEndMs =
    paidAt.getTime() + BOOKING_CONSTANTS.PAID_CANCEL_WINDOW_MINUTES * 60 * 1000
  const bookingStartMs = getBookingStartUtcMs(
    booking.bookingDate,
    booking.startTime,
  )
  return new Date(Math.min(windowEndMs, bookingStartMs))
}

function getVietnamTodayIso(now: Date): string {
  return new Date(now.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10)
}

function calculateCommission(
  courtPrice: bigint,
  commissionRate: Prisma.Decimal | number,
): bigint {
  const rateBps = BigInt(Math.round(Number(commissionRate) * 100))
  return (courtPrice * rateBps + 5_000n) / 10_000n
}

function safeEmitCourtSlotUpdated(
  venueId: number,
  payload: {
    courtId: number
    bookingDate: string
    startTime: string
    endTime: string
    status: BookingStatus
  },
): void {
  try {
    getIO()
      .to(`venue:${venueId}:slots`)
      .emit('court_slot_updated', { venueId, ...payload })
  } catch {
    // WebSocket server might not be initialized in unit tests
  }
}

export async function createBookingInTx(
  tx: Prisma.TransactionClient,
  params: CreateBookingInTxParams,
  req?: Request,
) {
  const now = params.now ?? new Date()
  const paymentMode = params.paymentMode ?? PaymentMode.FULL_PAYMENT

  const court = await bookingRepo.findCourtForBooking(params.courtId, tx)
  if (!court) {
    throw new NotFoundError('Sân con không tồn tại')
  }
  if (court.status !== CourtStatus.AVAILABLE) {
    throw new BadRequestError('Sân con hiện đang bảo trì hoặc ngừng hoạt động')
  }
  if (court.venue.status !== VenueStatus.ACTIVE) {
    throw new BadRequestError('Cụm sân hiện chưa hoạt động')
  }
  if (court.venue.ownerId === params.userId) {
    throw new BadRequestError(
      'Chủ cụm sân không thể tự đặt lịch trên cụm sân của chính mình',
    )
  }

  const startMin = timeStringToMinutes(params.startTime)
  const endMin = timeStringToMinutes(params.endTime)
  const openMin = dateTimeToMinutes(court.venue.openTime)
  const closeMin = dateTimeToMinutes(court.venue.closeTime)

  if (startMin < openMin || endMin > closeMin) {
    throw new BadRequestError('Khung giờ đặt nằm ngoài giờ mở cửa của cụm sân')
  }

  const slotStartMs = slotStartToUtcMs(params.bookingDate, params.startTime)
  if (slotStartMs <= now.getTime()) {
    throw new BadRequestError('Không thể đặt sân ở khung giờ đã qua')
  }

  const { courtPrice, slotCategory } = calculateCourtPrice({
    basePricePerHour: court.basePricePerHour,
    pricingRules: court.pricingRules,
    bookingDate: params.bookingDate,
    startTime: params.startTime,
    endTime: params.endTime,
  })

  let voucherDiscount = 0n
  let appliedVoucherCode: string | null = null

  if (paymentMode === PaymentMode.FULL_PAYMENT && params.voucherCode) {
    const evaluation = await evaluateVoucherForUser(
      {
        userId: params.userId,
        code: params.voucherCode,
        targetType: 'BOOKING',
        orderAmount: courtPrice,
        slotStartTime: params.startTime,
        slotEndTime: params.endTime,
        now,
      },
      tx,
      req,
    )
    voucherDiscount = evaluation.discountAmount
    appliedVoucherCode = evaluation.code
  }

  if (voucherDiscount < 0n) {
    voucherDiscount = 0n
  }
  if (voucherDiscount > courtPrice) {
    voucherDiscount = courtPrice
  }
  const finalAmount = courtPrice - voucherDiscount
  const platformCommission = calculateCommission(courtPrice, court.venue.commissionRate)
  const holdExpiresAt = new Date(
    Math.min(now.getTime() + BOOKING_CONSTANTS.HOLD_MINUTES * 60_000, slotStartMs),
  )

  const bookingDateUtc = parseIsoDateToUtcMidnight(params.bookingDate)

  const staleHolds = await bookingRepo.findExpiredFullPaymentHoldsForCourtDate(
    params.courtId,
    bookingDateUtc,
    now,
    tx,
  )
  for (const stale of staleHolds) {
    await expireBookingHoldInTx(tx, stale.id, now)
  }

  const booking = await bookingRepo.createBooking(
    {
      bookingCode: generateBusinessCode('BK'),
      userId: params.userId,
      courtId: params.courtId,
      voucherCode: appliedVoucherCode,
      district: court.venue.district,
      sportType: court.sportType,
      bookingDate: bookingDateUtc,
      startTime: parseTimeStringToUtcDate(params.startTime),
      endTime: parseTimeStringToUtcDate(params.endTime),
      slotCategory,
      courtPrice,
      voucherDiscount,
      platformCommission,
      finalAmount,
      paymentMode,
      paymentStatus: PaymentStatus.PENDING,
      status: BookingStatus.PENDING_HOLD,
      holdExpiresAt,
      customerNote: params.customerNote ?? null,
      sessionId: params.sessionId ?? null,
      utmSource: params.utmSource ?? null,
      utmMedium: params.utmMedium ?? null,
      utmCampaign: params.utmCampaign ?? null,
    },
    tx,
  )

  if (appliedVoucherCode) {
    const applied = await applyVoucherInTx(
      tx,
      {
        userId: params.userId,
        code: appliedVoucherCode,
        targetType: 'BOOKING',
        orderAmount: courtPrice,
        slotStartTime: params.startTime,
        slotEndTime: params.endTime,
        now,
        target: { bookingId: booking.id },
      },
      req,
    )
    const appliedClamped =
      applied.discountAmount > courtPrice
        ? courtPrice
        : applied.discountAmount < 0n
          ? 0n
          : applied.discountAmount
    if (appliedClamped !== voucherDiscount) {
      throw new ConflictError('Thông tin mã giảm giá vừa thay đổi, vui lòng thử lại')
    }
  }

  return {
    booking,
    venueId: court.venue.id,
  }
}

export async function createBooking(
  userId: number,
  input: CreateBookingBodyInput,
  req?: Request,
  now?: Date,
) {
  const { booking, venueId } = await prisma.$transaction((tx) =>
    createBookingInTx(
      tx,
      {
        userId,
        courtId: input.courtId,
        bookingDate: input.bookingDate,
        startTime: input.startTime,
        endTime: input.endTime,
        paymentMode: PaymentMode.FULL_PAYMENT,
        voucherCode: input.voucherCode,
        customerNote: input.customerNote,
        sessionId: input.sessionId,
        utmSource: input.utmSource,
        utmMedium: input.utmMedium,
        utmCampaign: input.utmCampaign,
        now,
      },
      req,
    ),
  )

  safeEmitCourtSlotUpdated(venueId, {
    courtId: booking.courtId,
    bookingDate: input.bookingDate,
    startTime: input.startTime,
    endTime: input.endTime,
    status: booking.status,
  })

  return booking
}

const VIEWABLE_SHARE_STATUSES = new Set<PaymentStatus>([
  PaymentStatus.PENDING,
  PaymentStatus.PAID,
  PaymentStatus.REFUNDED,
])

function maskHostPrivateFields<
  T extends {
    user?: { id: number; fullName: string; phoneNumber: string | null; avatarUrl: string | null } | null
    voucherCode: string | null
    platformCommission: bigint
    sessionId: string | null
    utmSource: string | null
    utmMedium: string | null
    utmCampaign: string | null
    customerNote: string | null
  },
>(booking: T) {
  return {
    ...booking,
    user: booking.user ? { ...booking.user, phoneNumber: null } : booking.user,
    voucherCode: null,
    platformCommission: 0n,
    sessionId: null,
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
    customerNote: null,
  }
}

export async function getMyBookings(
  userId: number,
  query: ListMyBookingsQueryInput,
) {
  const skip = (query.page - 1) * query.limit
  const { totalItems, items } = await bookingRepo.listBookingsByUser(
    userId,
    { status: query.status, search: query.search },
    skip,
    query.limit,
  )

  const sanitizedItems = items.map((item) => {
    const base = item.userId === userId ? item : maskHostPrivateFields(item)
    return { ...base, ticketInfo: null }
  })

  return {
    items: sanitizedItems,
    pagination: { page: query.page, limit: query.limit, totalItems },
  }
}

export async function getBookingDetail(
  bookingId: number,
  actor: BookingActor,
  req?: Request,
) {
  const booking = await bookingRepo.findBookingById(bookingId)
  if (!booking) {
    throw new NotFoundError('Lịch đặt sân không tồn tại')
  }

  const matchSummary =
    booking.paymentMode === PaymentMode.SPLIT_MATCH
      ? await bookingRepo.findMatchParticipantSummaryByBookingId(booking.id)
      : null
  const actorShare = matchSummary?.shares.find((s) => s.userId === actor.userId)
  const isViewableShareParticipant = Boolean(
    actorShare && VIEWABLE_SHARE_STATUSES.has(actorShare.status),
  )
  const isPaidShareParticipant = actorShare?.status === PaymentStatus.PAID
  const isAdmin = actor.role === UserRole.ADMIN
  const isBookingOwner = booking.userId === actor.userId
  const isVenueOwner = booking.court.venue.ownerId === actor.userId

  const isAllowed =
    isAdmin || isBookingOwner || isVenueOwner || isViewableShareParticipant

  if (!isAllowed) {
    if (req) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'Booking',
        targetId: bookingId,
        details: `User #${actor.userId} attempted unauthorized read on Booking #${bookingId}`,
        severity: SeverityLevel.WARNING,
        userId: actor.userId,
      })
    }
    throw new ForbiddenError('Bạn không có quyền xem lịch đặt sân này')
  }

  const canViewQrToken = isAdmin || isBookingOwner || isPaidShareParticipant

  const paidAt =
    booking.paymentMode === PaymentMode.FULL_PAYMENT &&
    booking.status === BookingStatus.CONFIRMED &&
    booking.paymentStatus === PaymentStatus.PAID
      ? await resolveBookingPaidAt(booking)
      : null
  const cancelWindowExpiresAt =
    computeCancelWindowExpiresAt(booking, paidAt)?.toISOString() ?? null
  const matchInviteCode = matchSummary?.inviteCode ?? null
  const baseBooking =
    isAdmin || isBookingOwner || isVenueOwner
      ? booking
      : maskHostPrivateFields(booking)

  if (!canViewQrToken) {
    return {
      ...baseBooking,
      ticketInfo: null,
      cancelWindowExpiresAt,
      matchInviteCode,
    }
  }

  if (
    baseBooking.status === BookingStatus.CONFIRMED &&
    !(
      baseBooking.ticketInfo &&
      typeof baseBooking.ticketInfo === 'object' &&
      'qrToken' in baseBooking.ticketInfo
    )
  ) {
    return {
      ...baseBooking,
      ticketInfo: {
        qrToken: generateQrCheckinToken(baseBooking.bookingCode, baseBooking.courtId),
      },
      cancelWindowExpiresAt,
      matchInviteCode,
    }
  }

  return {
    ...baseBooking,
    cancelWindowExpiresAt,
    matchInviteCode,
  }
}

export async function listVenueBookings(
  venueId: number,
  query: ListVenueBookingsQueryInput,
  actor?: BookingActor,
) {
  const skip = (query.page - 1) * query.limit
  const bookingDate = query.date ? parseIsoDateToUtcMidnight(query.date) : undefined

  const { totalItems, items } = await bookingRepo.listBookingsByVenue(
    venueId,
    {
      bookingDate,
      status: query.status,
      courtId: query.courtId,
      search: query.search,
    },
    skip,
    query.limit,
  )

  const sanitizedItems = items.map((item) => {
    const canViewQrToken =
      actor?.role === UserRole.ADMIN ||
      (actor !== undefined && item.userId === actor.userId)
    return canViewQrToken ? item : { ...item, ticketInfo: null }
  })

  return {
    items: sanitizedItems,
    pagination: { page: query.page, limit: query.limit, totalItems },
  }
}

export async function listAllBookingsForAdmin(
  query: ListAdminBookingsQueryInput,
) {
  const skip = (query.page - 1) * query.limit
  const { totalItems, items } = await bookingRepo.listAllBookings(
    {
      status: query.status,
      paymentStatus: query.paymentStatus,
      sportType: query.sportType,
      district: query.district ? normalizeLocationName(query.district) : undefined,
      venueId: query.venueId,
      utmSource: query.utmSource,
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

export async function cancelBooking(
  bookingId: number,
  userId: number,
  input: CancelBookingBodyInput,
  req?: Request,
  now: Date = new Date(),
) {
  const result = await prisma.$transaction(async (tx) => {
    // Khóa TeamMatch trước Booking để khớp thứ tự khóa với team-match.service & cron job
    await bookingRepo.lockTeamMatchByBookingIdInTx(bookingId, tx)
    await bookingRepo.lockBookingForUpdate(bookingId, tx)
    const booking = await bookingRepo.findBookingById(bookingId, tx)
    if (!booking) {
      throw new NotFoundError('Lịch đặt sân không tồn tại')
    }

    if (booking.userId !== userId) {
      if (req) {
        await recordSecurityAuditLog({
          req,
          actionType: SecurityActionType.ABAC_DENIED,
          targetEntity: 'Booking',
          targetId: bookingId,
          details: `User #${userId} attempted unauthorized cancel on Booking #${bookingId} owned by User #${booking.userId}`,
          severity: SeverityLevel.WARNING,
          userId,
        })
      }
      throw new ForbiddenError('Bạn không sở hữu lịch đặt sân này')
    }

    if (booking.paymentMode !== PaymentMode.FULL_PAYMENT) {
      throw new BadRequestError(
        'Lịch đặt sân từ phòng ghép đội cần hủy qua trang phòng ghép đội',
      )
    }

    const isPendingUnpaid =
      booking.status === BookingStatus.PENDING_HOLD &&
      booking.paymentStatus === PaymentStatus.PENDING
    const isConfirmedPaid =
      booking.status === BookingStatus.CONFIRMED &&
      booking.paymentStatus === PaymentStatus.PAID

    if (!isPendingUnpaid && !isConfirmedPaid) {
      throw new BadRequestError(
        'Chỉ có thể hủy lịch đang giữ chỗ chưa thanh toán hoặc đã thanh toán trong vòng 60 phút',
      )
    }

    if (isPendingUnpaid) {
      const lockedAttachedOrders = await bookingRepo.countNonPendingActiveAttachedOrders(
        bookingId,
        tx,
      )
      if (lockedAttachedOrders > 0) {
        throw new BadRequestError(
          'Lịch đặt sân đang có đơn dịch vụ đã thanh toán hoặc đang xử lý đi kèm. Vui lòng xử lý đơn dịch vụ trước',
        )
      }
      const cancelReason = input.reason ?? 'Người dùng tự hủy giữ chỗ'
      const updatedCount = await bookingRepo.updateBookingStatusConditional(
        bookingId,
        {
          status: BookingStatus.PENDING_HOLD,
          paymentStatus: PaymentStatus.PENDING,
        },
        {
          status: BookingStatus.CANCELLED,
          cancelReason,
          holdExpiresAt: null,
        },
        tx,
      )

      if (updatedCount !== 1) {
        throw new ConflictError('Trạng thái lịch đặt sân vừa thay đổi, vui lòng thử lại')
      }

      await releaseVoucherInTx(tx, { bookingId })
      await expireAttachedPendingOrdersInTx(tx, bookingId, now)

      return {
        booking: {
          ...booking,
          status: BookingStatus.CANCELLED,
          cancelReason,
          holdExpiresAt: null,
          cancelWindowExpiresAt: null,
        },
        venueId: booking.court.venue.id,
      }
    }

    const paidAt = await resolveBookingPaidAt(booking, tx)
    if (!paidAt) {
      throw new BadRequestError(
        'Không thể xác định thời điểm thanh toán để tự hủy, vui lòng liên hệ hỗ trợ',
      )
    }
    const bookingStartMs = getBookingStartUtcMs(
      booking.bookingDate,
      booking.startTime,
    )
    if (now.getTime() >= bookingStartMs) {
      throw new BadRequestError(
        'Không thể hủy lịch đặt sân đã tới hoặc quá giờ bắt đầu',
      )
    }
    const windowExpiresMs =
      paidAt.getTime() + BOOKING_CONSTANTS.PAID_CANCEL_WINDOW_MINUTES * 60 * 1000
    if (now.getTime() > windowExpiresMs) {
      throw new BadRequestError(
        `Đã quá thời hạn ${BOOKING_CONSTANTS.PAID_CANCEL_WINDOW_MINUTES} phút sau khi thanh toán để tự hủy lịch đặt sân`,
      )
    }

    const activeAttachedOrders = await bookingRepo.countActiveAttachedOrders(bookingId, tx)
    if (activeAttachedOrders > 0) {
      throw new BadRequestError(
        'Lịch đặt sân đang có đơn dịch vụ/thuê dụng cụ đi kèm. Vui lòng hủy đơn dịch vụ trước khi hủy sân',
      )
    }

    const cancelReason =
      input.reason ?? 'Người dùng tự hủy trong thời hạn 60 phút sau thanh toán'
    const updatedCount = await bookingRepo.updateBookingStatusConditional(
      bookingId,
      {
        status: BookingStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
      },
      {
        status: BookingStatus.CANCELLED,
        paymentStatus: PaymentStatus.REFUNDED,
        cancelReason,
        holdExpiresAt: null,
      },
      tx,
    )

    if (updatedCount !== 1) {
      throw new ConflictError('Trạng thái lịch đặt sân vừa thay đổi, vui lòng thử lại')
    }

    await releaseVoucherInTx(tx, { bookingId })
    await bookingRepo.refundBookingToWalletInTx(
      {
        bookingId,
        userId,
        refundAmount: booking.finalAmount,
        reason: cancelReason,
        ...(req
          ? {
              ipAddress: extractClientIp(
                req.headers['x-forwarded-for'],
                req.ip,
              ).slice(0, 45),
              userAgent: String(req.headers['user-agent'] || 'unknown').slice(
                0,
                500,
              ),
            }
          : {}),
      },
      tx,
    )
    await revertReferralFirstPaymentIfNeededInTx(userId, { bookingId }, tx)

    return {
      booking: {
        ...booking,
        status: BookingStatus.CANCELLED,
        paymentStatus: PaymentStatus.REFUNDED,
        cancelReason,
        holdExpiresAt: null,
        cancelWindowExpiresAt: null,
      },
      venueId: booking.court.venue.id,
    }
  })

  safeEmitCourtSlotUpdated(result.venueId, {
    courtId: result.booking.courtId,
    bookingDate: result.booking.bookingDate.toISOString().slice(0, 10),
    startTime: formatDateTimeToHHMM(result.booking.startTime),
    endTime: formatDateTimeToHHMM(result.booking.endTime),
    status: BookingStatus.CANCELLED,
  })

  return result.booking
}

function extractQrTokenInput(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed.startsWith('{')) return trimmed
  try {
    const parsed = JSON.parse(trimmed) as { qrToken?: unknown }
    return typeof parsed.qrToken === 'string' ? parsed.qrToken.trim() : trimmed
  } catch {
    return trimmed
  }
}

export async function checkInBooking(
  input: CheckinBodyInput,
  actor: BookingActor,
  req?: Request,
  now: Date = new Date(),
) {
  const payload = verifyQrCheckinToken(extractQrTokenInput(input.qrToken))
  if (!payload) {
    throw new BadRequestError('Mã QR check-in không hợp lệ hoặc đã bị giả mạo')
  }

  const booking = await bookingRepo.findBookingByCode(payload.bookingCode)
  if (!booking) {
    throw new NotFoundError('Không tìm thấy lịch đặt sân tương ứng với mã QR')
  }

  if (booking.courtId !== payload.courtId) {
    throw new BadRequestError('Mã QR không khớp với sân đã đặt')
  }

  if (
    actor.role !== UserRole.ADMIN &&
    booking.court.venue.ownerId !== actor.userId
  ) {
    if (req) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'Booking',
        targetId: booking.id,
        details: `User #${actor.userId} attempted unauthorized check-in on Booking #${booking.id}`,
        severity: SeverityLevel.WARNING,
        userId: actor.userId,
      })
    }
    throw new ForbiddenError('Bạn không sở hữu cụm sân này nên không thể check-in')
  }

  if (booking.status !== BookingStatus.CONFIRMED) {
    throw new BadRequestError(
      'Lịch đặt sân chưa được xác nhận hoặc đã check-in/hủy',
    )
  }

  const bookingDateIso = booking.bookingDate.toISOString().slice(0, 10)
  if (bookingDateIso !== getVietnamTodayIso(now)) {
    throw new BadRequestError('Chỉ có thể check-in đúng ngày sử dụng sân')
  }

  const updatedCount = await bookingRepo.updateBookingStatusConditional(
    booking.id,
    { status: BookingStatus.CONFIRMED },
    { status: BookingStatus.CHECKED_IN },
  )

  if (updatedCount !== 1) {
    throw new ConflictError('Trạng thái lịch đặt sân vừa thay đổi, vui lòng thử lại')
  }

  return {
    ...booking,
    status: BookingStatus.CHECKED_IN,
  }
}

export async function completeBooking(
  bookingId: number,
  actor: BookingActor,
  req?: Request,
) {
  const booking = await bookingRepo.findBookingById(bookingId)
  if (!booking) {
    throw new NotFoundError('Lịch đặt sân không tồn tại')
  }

  if (
    actor.role !== UserRole.ADMIN &&
    booking.court.venue.ownerId !== actor.userId
  ) {
    if (req) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'Booking',
        targetId: bookingId,
        details: `User #${actor.userId} attempted unauthorized complete on Booking #${bookingId}`,
        severity: SeverityLevel.WARNING,
        userId: actor.userId,
      })
    }
    throw new ForbiddenError('Bạn không sở hữu cụm sân này nên không thể hoàn tất ca')
  }

  if (booking.status !== BookingStatus.CHECKED_IN) {
    throw new BadRequestError('Chỉ có thể hoàn tất ca sau khi khách đã check-in')
  }

  const completedResult = await prisma.$transaction(async (tx) => {
    await bookingRepo.lockBookingForUpdate(bookingId, tx)
    const freshBooking = await bookingRepo.findBookingById(bookingId, tx)
    if (!freshBooking) {
      throw new NotFoundError('Lịch đặt sân không tồn tại')
    }
    if (freshBooking.status !== BookingStatus.CHECKED_IN) {
      throw new BadRequestError('Chỉ có thể hoàn tất ca sau khi khách đã check-in')
    }

    const updatedCount = await bookingRepo.updateBookingStatusConditional(
      bookingId,
      { status: BookingStatus.CHECKED_IN },
      { status: BookingStatus.COMPLETED },
      tx,
    )

    if (updatedCount !== 1) {
      throw new ConflictError('Trạng thái lịch đặt sân vừa thay đổi, vui lòng thử lại')
    }

    const mintedRewards: Array<{ id: number; code: string; ownerUserId: number | null }> = []
    if (freshBooking.paymentStatus === PaymentStatus.PAID) {
      await creditBookingPartnerPayoutInTx(tx, {
        bookingId: freshBooking.id,
        bookingCode: freshBooking.bookingCode,
        partnerUserId: freshBooking.court.venue.ownerId,
        courtPrice: freshBooking.courtPrice,
        voucherDiscount: freshBooking.voucherDiscount,
        platformCommission: freshBooking.platformCommission,
        req,
      })
      if (freshBooking.paymentMode === PaymentMode.SPLIT_MATCH) {
        const [{ shares }, paidBookingTxs] = await Promise.all([
          bookingRepo.findMatchAndSharesByBookingInTx(freshBooking.id, tx),
          bookingRepo.findPaidBookingPaymentsInTx(freshBooking.id, tx),
        ])
        const payerByShareId = new Map<number, number>()
        let coverPayerUserId: number | null = null
        for (const ptx of paidBookingTxs) {
          if (ptx.splitShareId !== null) {
            payerByShareId.set(ptx.splitShareId, ptx.userId)
          } else if (coverPayerUserId === null) {
            coverPayerUserId = ptx.userId
          }
        }
        for (const share of shares) {
          if (share.status !== PaymentStatus.PAID) continue
          const payerUserId = payerByShareId.get(share.id) ?? coverPayerUserId
          if (payerUserId !== share.userId) continue
          const netShare =
            share.shareAmount > share.discountAmount
              ? share.shareAmount - share.discountAmount
              : 0n
          const reward = await processReferralRewardOnCompletion(
            share.userId,
            netShare,
            tx,
          )
          if (reward) mintedRewards.push(reward)
        }
      } else {
        const reward = await processReferralRewardOnCompletion(
          freshBooking.userId,
          freshBooking.finalAmount,
          tx,
        )
        if (reward) mintedRewards.push(reward)
      }
    }

    return {
      booking: { ...freshBooking, status: BookingStatus.COMPLETED },
      mintedRewards,
    }
  })

  for (const reward of completedResult.mintedRewards) {
    notifyReferralRewardEarned(reward)
  }

  return completedResult.booking
}

export async function confirmBookingPaidInTx(
  tx: Prisma.TransactionClient,
  bookingId: number,
  now: Date = new Date(),
) {
  const booking = await bookingRepo.findBookingById(bookingId, tx)
  if (!booking) {
    return { updated: false, booking: null }
  }

  const ticketInfo = {
    qrToken: generateQrCheckinToken(booking.bookingCode, booking.courtId),
    issuedAt: now.toISOString(),
  }

  const updatedCount = await bookingRepo.updateBookingStatusConditional(
    bookingId,
    {
      status: BookingStatus.PENDING_HOLD,
      paymentStatus: PaymentStatus.PENDING,
      OR: [{ holdExpiresAt: null }, { holdExpiresAt: { gt: now } }],
    },
    {
      status: BookingStatus.CONFIRMED,
      paymentStatus: PaymentStatus.PAID,
      holdExpiresAt: null,
      ticketInfo,
    },
    tx,
  )

  return {
    updated: updatedCount === 1,
    booking: updatedCount === 1
      ? {
          ...booking,
          status: BookingStatus.CONFIRMED,
          paymentStatus: PaymentStatus.PAID,
          holdExpiresAt: null,
          ticketInfo,
        }
      : booking,
  }
}

export async function extendBookingHoldInTx(
  tx: Prisma.TransactionClient,
  bookingId: number,
  newHoldExpiresAt: Date,
): Promise<boolean> {
  const updatedCount = await bookingRepo.updateBookingHoldExpiryInTx(
    bookingId,
    newHoldExpiresAt,
    tx,
  )
  return updatedCount === 1
}

export async function expireBookingHoldInTx(
  tx: Prisma.TransactionClient,
  bookingId: number,
  now: Date = new Date(),
): Promise<{ expired: boolean }> {
  const updatedCount = await bookingRepo.updateBookingStatusConditional(
    bookingId,
    {
      status: BookingStatus.PENDING_HOLD,
      paymentStatus: PaymentStatus.PENDING,
      holdExpiresAt: { lt: now },
    },
    {
      status: BookingStatus.CANCELLED,
      cancelReason: 'Hết thời gian giữ chỗ thanh toán',
      holdExpiresAt: null,
    },
    tx,
  )

  if (updatedCount !== 1) {
    return { expired: false }
  }

  await releaseVoucherInTx(tx, { bookingId })
  await expireAttachedPendingOrdersInTx(tx, bookingId, now)
  return { expired: true }
}

export async function verifyBookingForRental(
  bookingId: number,
  userId: number,
  venueId: number,
  tx?: Prisma.TransactionClient,
) {
  const booking = await bookingRepo.findBookingForRental(bookingId, tx ?? prisma)
  if (!booking) {
    throw new NotFoundError(`Lịch đặt sân #${bookingId} không tồn tại`)
  }

  if (booking.userId !== userId) {
    throw new ForbiddenError('Lịch đặt sân này không thuộc về tài khoản của bạn')
  }

  if (booking.court.venueId !== venueId) {
    throw new BadRequestError(
      'Cụm sân trên đơn hàng phải trùng với cụm sân của lịch đặt sân',
    )
  }

  if (!RENTAL_ELIGIBLE_STATUSES.has(booking.status)) {
    throw new BadRequestError(
      'Chỉ được thuê dụng cụ khi lịch đặt sân đã xác nhận (CONFIRMED) hoặc đã check-in (CHECKED_IN)',
    )
  }

  const startMin = dateTimeToMinutes(booking.startTime)
  const endMin = dateTimeToMinutes(booking.endTime)
  const durationSlots = Math.max(1, Math.ceil((endMin - startMin) / 60))

  return {
    bookingId: booking.id,
    bookingCode: booking.bookingCode,
    venueId: booking.court.venueId,
    courtId: booking.courtId,
    status: booking.status,
    durationSlots,
  }
}

export async function forceCancelBooking(
  bookingId: number,
  actor: BookingActor,
  input: ForceCancelBookingBodyInput,
  req?: Request,
) {
  const actorLabel =
    actor.role === UserRole.ADMIN
      ? `ADMIN #${actor.userId}`
      : `PARTNER #${actor.userId}`
  const auditMeta = req
    ? {
        ipAddress: extractClientIp(
          req.headers['x-forwarded-for'],
          req.ip,
        ).slice(0, 45),
        userAgent: String(req.headers['user-agent'] || 'unknown').slice(0, 500),
      }
    : undefined

  let abacDeniedOwnerId: number | null = null

  const result = await prisma.$transaction(async (tx) => {
    // Khóa TeamMatch trước Booking để khớp thứ tự khóa với team-match.service & cron job
    await bookingRepo.lockTeamMatchByBookingIdInTx(bookingId, tx)
    await bookingRepo.lockBookingForUpdate(bookingId, tx)
    const booking = await bookingRepo.findBookingById(bookingId, tx)
    if (!booking) {
      throw new NotFoundError('Lịch đặt sân không tồn tại')
    }

    const isAllowed =
      actor.role === UserRole.ADMIN ||
      booking.court.venue.ownerId === actor.userId
    if (!isAllowed) {
      abacDeniedOwnerId = booking.court.venue.ownerId
      return null
    }

    if (
      booking.status !== BookingStatus.PENDING_HOLD &&
      booking.status !== BookingStatus.CONFIRMED
    ) {
      throw new BadRequestError(
        'Chỉ có thể hủy lịch đang giữ chỗ (PENDING_HOLD) hoặc đã xác nhận (CONFIRMED)',
      )
    }

    const activeAttachedOrders = await bookingRepo.countActiveAttachedOrders(
      bookingId,
      tx,
    )
    if (activeAttachedOrders > 0) {
      throw new BadRequestError(
        'Lịch đặt sân đang có đơn dịch vụ/thuê dụng cụ đi kèm chưa hủy. Vui lòng xử lý đơn dịch vụ trước',
      )
    }

    const cancelReason = `[${actorLabel}] ${input.reason}`
    const wasPaid = booking.paymentStatus === PaymentStatus.PAID
    const nextPaymentStatus = wasPaid
      ? PaymentStatus.REFUNDED
      : booking.paymentStatus

    const updatedCount = await bookingRepo.updateBookingStatusConditional(
      bookingId,
      { status: booking.status, paymentStatus: booking.paymentStatus },
      {
        status: BookingStatus.CANCELLED,
        paymentStatus: nextPaymentStatus,
        cancelReason,
        holdExpiresAt: null,
      },
      tx,
    )
    if (updatedCount !== 1) {
      throw new ConflictError(
        'Trạng thái lịch đặt sân vừa thay đổi, vui lòng thử lại',
      )
    }

    let notifyUserIds: number[] = [booking.userId]
    const refundedUserIds = new Set<number>()

    if (booking.paymentMode === PaymentMode.SPLIT_MATCH) {
      const [{ match, shares }, paidBookingTxs] = await Promise.all([
        bookingRepo.findMatchAndSharesByBookingInTx(bookingId, tx),
        bookingRepo.findPaidBookingPaymentsInTx(bookingId, tx),
      ])
      const payerByShareId = new Map<number, number>()
      let coverPayerUserId: number | null = null
      for (const ptx of paidBookingTxs) {
        if (ptx.splitShareId !== null) {
          payerByShareId.set(ptx.splitShareId, ptx.userId)
        } else if (coverPayerUserId === null) {
          coverPayerUserId = ptx.userId
        }
      }

      const pendingShareIds: number[] = []
      const paidRefunds: Array<{
        shareId: number
        userId: number
        refundAmount: bigint
      }> = []
      const releasedShareIds: number[] = []

      for (const share of shares) {
        if (share.status === PaymentStatus.PENDING) {
          pendingShareIds.push(share.id)
          releasedShareIds.push(share.id)
        } else if (share.status === PaymentStatus.PAID) {
          const refundAmount =
            share.shareAmount > share.discountAmount
              ? share.shareAmount - share.discountAmount
              : 0n
          const refundUserId =
            payerByShareId.get(share.id) ?? coverPayerUserId ?? share.userId
          paidRefunds.push({
            shareId: share.id,
            userId: refundUserId,
            refundAmount,
          })
          if (refundAmount > 0n) {
            refundedUserIds.add(refundUserId)
          }
          releasedShareIds.push(share.id)
        }
      }

      await bookingRepo.applyMatchSharesReleaseInTx(
        {
          bookingId,
          matchId: match?.id ?? null,
          pendingShareIds,
          paidRefunds,
          reason: cancelReason,
          ...(auditMeta ?? {}),
        },
        tx,
      )

      notifyUserIds = Array.from(
        new Set([booking.userId, ...shares.map((s) => s.userId), ...refundedUserIds]),
      )
      for (const shareId of releasedShareIds) {
        await releaseVoucherInTx(tx, { splitShareId: shareId })
      }
    } else {
      await releaseVoucherInTx(tx, { bookingId })
      if (wasPaid) {
        await bookingRepo.refundBookingToWalletInTx(
          {
            bookingId,
            userId: booking.userId,
            refundAmount: booking.finalAmount,
            reason: cancelReason,
            ...(auditMeta ?? {}),
          },
          tx,
        )
        if (booking.finalAmount > 0n) {
          refundedUserIds.add(booking.userId)
        }
      }
    }

    for (const refundedUid of refundedUserIds) {
      await revertReferralFirstPaymentIfNeededInTx(refundedUid, { bookingId }, tx)
    }

    return {
      booking: {
        ...booking,
        status: BookingStatus.CANCELLED,
        paymentStatus: nextPaymentStatus,
        cancelReason,
        holdExpiresAt: null,
      },
      venueId: booking.court.venue.id,
      wasPaid,
      notifyUserIds,
      refundedUserIds,
    }
  })

  if (!result && abacDeniedOwnerId !== null) {
    if (req) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'Booking',
        targetId: bookingId,
        details: `User #${actor.userId} (${actor.role}) attempted unauthorized force-cancel on Booking #${bookingId} of Venue owned by User #${abacDeniedOwnerId}`,
        severity: SeverityLevel.WARNING,
        userId: actor.userId,
      })
    }
    throw new ForbiddenError(
      'Bạn không sở hữu cụm sân này nên không thể hủy lịch đặt sân',
    )
  }

  if (!result) {
    throw new NotFoundError('Lịch đặt sân không tồn tại')
  }

  safeEmitCourtSlotUpdated(result.venueId, {
    courtId: result.booking.courtId,
    bookingDate: result.booking.bookingDate.toISOString().slice(0, 10),
    startTime: formatDateTimeToHHMM(result.booking.startTime),
    endTime: formatDateTimeToHHMM(result.booking.endTime),
    status: BookingStatus.CANCELLED,
  })

  for (const uid of result.notifyUserIds) {
    const hasRefund = result.refundedUserIds.has(uid)
    try {
      notifyUser(uid, {
        type: 'SYSTEM_ALERT',
        title: 'Lịch đặt sân đã bị hủy bởi cụm sân/hệ thống',
        message: hasRefund
          ? `Lịch ${result.booking.bookingCode} đã bị hủy (${input.reason}). Tiền đã được hoàn vào ví nội bộ của bạn.`
          : `Lịch ${result.booking.bookingCode} đã bị hủy (${input.reason}).`,
        data: {
          bookingId: result.booking.id,
          bookingCode: result.booking.bookingCode,
        },
      })
    } catch {
      // Ignore notification delivery errors so remaining recipients still get notified
    }
  }

  return result.booking
}

export async function getBookingTicketPdf(
  bookingId: number,
  actor: BookingActor,
  req?: Request,
) {
  const booking = await getBookingDetail(bookingId, actor, req)
  const ticketObj =
    booking.ticketInfo &&
    typeof booking.ticketInfo === 'object' &&
    !Array.isArray(booking.ticketInfo)
      ? (booking.ticketInfo as Record<string, unknown>)
      : null
  const qrToken =
    typeof ticketObj?.qrToken === 'string' ? ticketObj.qrToken : ''
  if (!qrToken) {
    throw new BadRequestError(
      'Lịch đặt sân chưa được phát hành vé QR (cần thanh toán trước)',
    )
  }
  const venue = booking.court.venue
  return generateBookingTicketPdf({
    bookingCode: booking.bookingCode,
    venueName: venue.name,
    venueAddress: venue.fullAddress || venue.district,
    courtName: booking.court.name,
    sportType: booking.sportType,
    customerName: booking.user?.fullName ?? `User #${booking.userId}`,
    bookingDate: booking.bookingDate,
    startTime: booking.startTime,
    endTime: booking.endTime,
    courtPrice: booking.courtPrice,
    voucherDiscount: booking.voucherDiscount,
    finalAmount: booking.finalAmount,
    paymentStatus: booking.paymentStatus,
    status: booking.status,
    qrToken,
    issuedAt: new Date(),
  })
}
