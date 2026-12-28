import { randomBytes } from 'node:crypto'
import type { Request } from 'express'
import {
  BookingStatus,
  MatchStatus,
  PaymentMode,
  PaymentStatus,
  Prisma,
  TeamSide,
  UserRole,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { BOOKING_CONSTANTS } from '@/common/constants'
import {
  normalizeLocationName,
  resolveVietnamProvince,
} from '@/common/constants/districts'
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  isUniqueConstraintPrismaError,
  NotFoundError,
} from '@/common/errors'
import {
  buildVietQrUrl,
  extractClientIp,
  generateBusinessCode,
} from '@/common/helpers'
import { getIO } from '@/common/websocket'
import {
  confirmBookingPaidInTx,
  createBookingInTx,
  extendBookingHoldInTx,
} from '@/modules/booking-o2o/booking/booking.service'
import { expireAttachedPendingOrdersInTx } from '@/modules/marketplace/order/order.service'
import {
  applyVoucherInTx,
  releaseVoucherInTx,
} from '@/modules/engage-promo/voucher/voucher.service'
import * as teamMatchRepo from './team-match.repo'
import type {
  ApplyShareVoucherBodyInput,
  AttachBookingBodyInput,
  CreateTeamMatchBodyInput,
  JoinMatchBodyInput,
  ListMyMatchesQueryInput,
  ListPublicMatchesQueryInput,
} from './team-match.schema'

const VN_OFFSET_MS = 7 * 60 * 60 * 1000

function parseIsoDateToUtcMidnight(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

function parseTimeStringToUtcDate(timeStr: string): Date {
  const [h, m] = timeStr.trim().split(':').map(Number)
  return new Date(Date.UTC(1970, 0, 1, h ?? 0, m ?? 0, 0))
}

function formatDateTimeToHHMM(dt: Date): string {
  return `${String(dt.getUTCHours()).padStart(2, '0')}:${String(dt.getUTCMinutes()).padStart(2, '0')}`
}

function generateShareTransferContent(bookingId: number, userId: number): string {
  const rand4 = randomBytes(2).toString('hex').toUpperCase()
  return `SPS${bookingId}U${userId}${rand4}`
}

function buildOptionalVietQrUrl(amount: bigint, transferContent: string): string | null {
  if (amount <= 0n) {
    return null
  }
  return buildVietQrUrl(amount, transferContent)
}

function safeEmitToUser(userId: number, event: string, payload: unknown): void {
  try {
    getIO().to(`user:${userId}`).emit(event, payload)
  } catch {
    // WebSocket server might not be initialized in unit tests
  }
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

type MatchDetail = NonNullable<
  Awaited<ReturnType<typeof teamMatchRepo.findMatchById>>
>

function sanitizeMatchForActor(
  match: MatchDetail,
  actor?: { userId: number; role: UserRole },
) {
  if (!match.booking) return match

  const isParticipant =
    actor?.role === UserRole.ADMIN ||
    (actor !== undefined &&
      (match.hostUserId === actor.userId ||
        match.members.some((m) => m.userId === actor.userId)))

  const {
    ticketInfo,
    platformCommission,
    sessionId,
    utmSource,
    utmMedium,
    utmCampaign,
    splitShares,
    ...safeBookingFields
  } = match.booking
  void platformCommission
  void sessionId
  void utmSource
  void utmMedium
  void utmCampaign

  return {
    ...match,
    booking: {
      ...safeBookingFields,
      // Chỉ host, thành viên trong phòng hoặc ADMIN mới được xem vé QR check-in
      ticketInfo: isParticipant ? ticketInfo : null,
      splitShares: isParticipant
        ? splitShares
        : splitShares.map((s) => ({
            ...s,
            qrCodeUrl: null,
            transferContent: '',
          })),
    },
  }
}

export function computeSplitShareAmounts(params: {
  totalAmount: bigint
  targetSlots: number
  hostUserId: number
  hostSlots: number
  members: Array<{ userId: number; slots: number }>
}) {
  const target = BigInt(params.targetSlots)
  let membersSum = 0n

  const guestMembers = params.members.filter(
    (m) => m.userId !== params.hostUserId,
  )
  const memberShares = guestMembers.map((m) => {
    const shareAmount = (params.totalAmount * BigInt(m.slots)) / target
    membersSum += shareAmount
    return {
      userId: m.userId,
      slots: m.slots,
      teamSide: TeamSide.GUEST_TEAM,
      shareAmount,
    }
  })

  const hostShareAmount = params.totalAmount - membersSum
  return [
    {
      userId: params.hostUserId,
      slots: params.hostSlots,
      teamSide: TeamSide.HOST_TEAM,
      shareAmount: hostShareAmount,
    },
    ...memberShares,
  ]
}

export function computeExtendedSplitHoldDeadline(
  now: Date,
  bookingDate: Date,
  startTime: Date,
): Date | null {
  const dateIso = bookingDate.toISOString().slice(0, 10)
  const [y, m, d] = dateIso.split('-').map(Number)
  const startUtcMs =
    Date.UTC(y, m - 1, d, startTime.getUTCHours(), startTime.getUTCMinutes(), 0) -
    VN_OFFSET_MS

  const normalCapMs =
    startUtcMs - BOOKING_CONSTANTS.SPLIT_MIN_BUFFER_BEFORE_START_MINUTES * 60_000
  const normalExtendedMs =
    now.getTime() + BOOKING_CONSTANTS.SPLIT_EXTENDED_HOLD_MINUTES * 60_000

  const normalDeadlineMs = Math.min(normalExtendedMs, normalCapMs)
  if (normalDeadlineMs > now.getTime()) {
    return new Date(normalDeadlineMs)
  }

  const lastMinuteCapMs =
    startUtcMs - BOOKING_CONSTANTS.SPLIT_LAST_MINUTE_BUFFER_MINUTES * 60_000
  const lastMinuteExtendedMs =
    now.getTime() + BOOKING_CONSTANTS.SPLIT_LAST_MINUTE_HOLD_MINUTES * 60_000
  const fallbackMs = Math.min(lastMinuteExtendedMs, lastMinuteCapMs)

  return fallbackMs > now.getTime() ? new Date(fallbackMs) : null
}

export async function createTeamMatch(
  hostUserId: number,
  input: CreateTeamMatchBodyInput,
  now: Date = new Date(),
) {
  if (input.matchDeadline <= now) {
    throw new BadRequestError('Hạn chót ghép đội phải ở tương lai')
  }

  return teamMatchRepo.createTeamMatch({
    hostUserId,
    hostTeamName: input.hostTeamName,
    sportType: input.sportType,
    skillLevel: input.skillLevel,
    province: resolveVietnamProvince(input.province) ?? normalizeLocationName(input.province),
    district: normalizeLocationName(input.district),
    matchDate: parseIsoDateToUtcMidnight(input.matchDate),
    preferredStartTime: parseTimeStringToUtcDate(input.preferredStartTime),
    preferredEndTime: parseTimeStringToUtcDate(input.preferredEndTime),
    hostSlots: input.hostSlots,
    targetSlots: input.targetSlots,
    currentSlots: input.hostSlots,
    inviteCode: generateBusinessCode('MATCH'),
    isPublic: input.isPublic,
    matchDeadline: input.matchDeadline,
    status: MatchStatus.WAITING_OPPONENT,
  })
}

export async function listPublicMatches(
  query: ListPublicMatchesQueryInput,
  now: Date = new Date(),
) {
  const skip = (query.page - 1) * query.limit
  const { totalItems, items } = await teamMatchRepo.listPublicMatches(
    {
      sportType: query.sportType,
      skillLevel: query.skillLevel,
      province: query.province
        ? (resolveVietnamProvince(query.province) ??
          normalizeLocationName(query.province))
        : undefined,
      district: query.district ? normalizeLocationName(query.district) : undefined,
      matchDate: query.date ? parseIsoDateToUtcMidnight(query.date) : undefined,
      neededSlots: query.neededSlots,
      now,
    },
    skip,
    query.limit,
  )

  return {
    items: items.map((m) => sanitizeMatchForActor(m)),
    pagination: { page: query.page, limit: query.limit, totalItems },
  }
}

export async function getMatchByInviteCode(
  inviteCode: string,
  actor?: { userId: number; role: UserRole },
) {
  const normalizedCode = inviteCode.trim().toUpperCase()
  const match = await teamMatchRepo.findMatchByInviteCode(normalizedCode)
  if (!match) {
    throw new NotFoundError('Không tìm thấy phòng ghép đội với mã mời này')
  }
  return sanitizeMatchForActor(match, actor)
}

export async function listMyMatches(
  userId: number,
  query: ListMyMatchesQueryInput,
) {
  const skip = (query.page - 1) * query.limit
  const { totalItems, items } = await teamMatchRepo.listMatchesOfUser(
    userId,
    skip,
    query.limit,
  )

  return {
    items,
    pagination: { page: query.page, limit: query.limit, totalItems },
  }
}

export async function joinMatch(
  inviteCode: string,
  userId: number,
  input: JoinMatchBodyInput,
  now: Date = new Date(),
) {
  const normalizedCode = inviteCode.trim().toUpperCase()
  const target = await teamMatchRepo.findMatchByInviteCode(normalizedCode)
  if (!target) {
    throw new NotFoundError('Không tìm thấy phòng ghép đội với mã mời này')
  }

  const updated = await prisma.$transaction(async (tx) => {
    const locked = await teamMatchRepo.lockMatchForUpdate(target.id, tx)
    if (!locked) {
      throw new NotFoundError('Phòng ghép đội không tồn tại')
    }

    if (locked.hostUserId === userId) {
      throw new BadRequestError('Chủ phòng không thể tự tham gia với tư cách thành viên')
    }

    if (locked.status !== MatchStatus.WAITING_OPPONENT) {
      throw new BadRequestError('Phòng ghép đội đã đủ người hoặc không còn mở')
    }

    if (locked.matchDeadline <= now) {
      throw new BadRequestError('Phòng ghép đội đã quá hạn tham gia')
    }

    const nextSlots = locked.currentSlots + input.slots
    if (nextSlots > locked.targetSlots) {
      throw new BadRequestError(
        `Phòng chỉ còn trống ${locked.targetSlots - locked.currentSlots} suất`,
      )
    }

    try {
      await teamMatchRepo.addMatchMember(
        { teamMatchId: locked.id, userId, slots: input.slots },
        tx,
      )
    } catch (err) {
      if (isUniqueConstraintPrismaError(err)) {
        throw new ConflictError('Bạn đã tham gia phòng ghép đội này')
      }
      throw err
    }

    const nextStatus =
      nextSlots === locked.targetSlots
        ? MatchStatus.MATCHED
        : MatchStatus.WAITING_OPPONENT

    return teamMatchRepo.updateMatchSlotsAndStatus(
      locked.id,
      { currentSlots: nextSlots, status: nextStatus },
      tx,
    )
  })

  const recipients = new Set<number>([
    updated.hostUserId,
    ...updated.members.map((m) => m.userId),
  ])
  for (const uid of recipients) {
    safeEmitToUser(uid, 'match_joined', {
      matchId: updated.id,
      userId,
      slots: input.slots,
      currentSlots: updated.currentSlots,
      targetSlots: updated.targetSlots,
      status: updated.status,
    })
  }

  return updated
}

export async function leaveMatch(
  matchId: number,
  userId: number,
  now: Date = new Date(),
) {
  const result = await prisma.$transaction(async (tx) => {
    const locked = await teamMatchRepo.lockMatchForUpdate(matchId, tx)
    if (!locked) {
      throw new NotFoundError('Phòng ghép đội không tồn tại')
    }

    if (locked.hostUserId === userId) {
      throw new BadRequestError('Chủ phòng không thể rời phòng; hãy dùng chức năng hủy phòng')
    }

    if (locked.bookingId !== null) {
      throw new BadRequestError('Không thể rời phòng khi đang có lịch giữ sân')
    }

    if (
      locked.status !== MatchStatus.WAITING_OPPONENT &&
      locked.status !== MatchStatus.MATCHED
    ) {
      throw new BadRequestError('Phòng ghép đội đã đóng, không thể rời phòng')
    }

    if (locked.matchDeadline <= now) {
      throw new BadRequestError('Phòng ghép đội đã quá hạn, không thể rời phòng')
    }

    const member = await teamMatchRepo.findMatchMember(matchId, userId, tx)
    if (!member) {
      throw new NotFoundError('Bạn không phải thành viên của phòng này')
    }

    const existingDetail = await teamMatchRepo.findMatchById(matchId, tx)
    const participantIds = new Set<number>([
      locked.hostUserId,
      userId,
      ...(existingDetail?.members.map((m) => m.userId) ?? []),
    ])

    await teamMatchRepo.removeMatchMember(matchId, userId, tx)

    const nextSlots = Math.max(locked.hostSlots, locked.currentSlots - member.slots)
    const nextStatus =
      locked.status === MatchStatus.MATCHED && locked.matchDeadline > now
        ? MatchStatus.WAITING_OPPONENT
        : locked.status

    const updated = await teamMatchRepo.updateMatchSlotsAndStatus(
      matchId,
      { currentSlots: nextSlots, status: nextStatus },
      tx,
    )
    return { updated, participantIds }
  })

  for (const uid of result.participantIds) {
    safeEmitToUser(uid, 'match_left', {
      matchId: result.updated.id,
      userId,
      currentSlots: result.updated.currentSlots,
      status: result.updated.status,
    })
  }

  return result.updated
}

export async function cancelMatch(matchId: number, hostUserId: number) {
  const result = await prisma.$transaction(async (tx) => {
    const locked = await teamMatchRepo.lockMatchForUpdate(matchId, tx)
    if (!locked) {
      throw new NotFoundError('Phòng ghép đội không tồn tại')
    }

    if (locked.hostUserId !== hostUserId) {
      throw new ForbiddenError('Chỉ chủ phòng mới có quyền hủy phòng ghép đội')
    }

    if (locked.bookingId !== null) {
      throw new BadRequestError('Hãy hủy giữ sân trước khi hủy phòng ghép đội')
    }

    if (
      locked.status === MatchStatus.CANCELLED ||
      locked.status === MatchStatus.EXPIRED
    ) {
      throw new BadRequestError('Phòng ghép đội đã đóng')
    }

    const updated = await teamMatchRepo.updateMatchSlotsAndStatus(
      matchId,
      { status: MatchStatus.CANCELLED },
      tx,
    )
    const participantIds = new Set<number>([
      updated.hostUserId,
      ...updated.members.map((m) => m.userId),
    ])
    return { updated, participantIds }
  })

  for (const uid of result.participantIds) {
    safeEmitToUser(uid, 'match_cancelled', { matchId: result.updated.id })
  }

  return result.updated
}

export async function attachBookingToMatch(
  matchId: number,
  hostUserId: number,
  input: AttachBookingBodyInput,
  req?: Request,
  now: Date = new Date(),
) {
  const result = await prisma.$transaction(async (tx) => {
    const locked = await teamMatchRepo.lockMatchForUpdate(matchId, tx)
    if (!locked) {
      throw new NotFoundError('Phòng ghép đội không tồn tại')
    }

    if (locked.hostUserId !== hostUserId) {
      throw new ForbiddenError('Chỉ chủ phòng mới có quyền chọn sân cho phòng')
    }

    if (locked.status !== MatchStatus.MATCHED) {
      throw new BadRequestError('Phòng ghép đội chưa đủ số thành viên (MATCHED)')
    }

    if (locked.bookingId !== null) {
      throw new ConflictError('Phòng ghép đội đã gắn lịch giữ sân')
    }

    if (locked.matchDeadline <= now) {
      throw new BadRequestError('Phòng ghép đội đã quá hạn đặt sân')
    }

    const matchDetail = await teamMatchRepo.findMatchById(matchId, tx)
    if (!matchDetail) {
      throw new NotFoundError('Phòng ghép đội không tồn tại')
    }

    const bookingDateStr =
      input.bookingDate ?? locked.matchDate.toISOString().slice(0, 10)

    const { booking, venueId } = await createBookingInTx(
      tx,
      {
        userId: hostUserId,
        courtId: input.courtId,
        bookingDate: bookingDateStr,
        startTime: input.startTime,
        endTime: input.endTime,
        paymentMode: PaymentMode.SPLIT_MATCH,
        sessionId: input.sessionId,
        utmSource: input.utmSource,
        utmMedium: input.utmMedium,
        utmCampaign: input.utmCampaign,
        now,
      },
      req,
    )

    if (booking.sportType !== matchDetail.sportType) {
      throw new BadRequestError('Môn thể thao của sân không khớp với phòng ghép đội')
    }
    if (
      matchDetail.members.some((m) => m.userId === booking.court.venue.ownerId)
    ) {
      throw new BadRequestError(
        'Không thể gắn cụm sân thuộc sở hữu của thành viên trong phòng ghép đội',
      )
    }

    const attached = await teamMatchRepo.attachBookingConditional(
      matchId,
      booking.id,
      tx,
    )
    if (attached !== 1) {
      throw new ConflictError('Không thể gắn sân vào phòng ghép đội lúc này')
    }

    const guestMembers = matchDetail.members.filter(
      (m) => m.userId !== hostUserId,
    )
    const shareDefs = computeSplitShareAmounts({
      totalAmount: booking.finalAmount,
      targetSlots: locked.targetSlots,
      hostUserId,
      hostSlots: locked.hostSlots,
      members: guestMembers.map((m) => ({
        userId: m.userId,
        slots: m.slots,
      })),
    })

    const expiresAt = booking.holdExpiresAt ?? new Date(now.getTime() + 10 * 60_000)
    const rows: Prisma.SplitPaymentShareCreateManyInput[] = shareDefs.map((s) => {
      const transferContent = generateShareTransferContent(booking.id, s.userId)
      return {
        teamMatchId: matchId,
        bookingId: booking.id,
        userId: s.userId,
        slots: s.slots,
        teamSide: s.teamSide,
        shareAmount: s.shareAmount,
        discountAmount: 0n,
        qrCodeUrl: buildOptionalVietQrUrl(s.shareAmount, transferContent),
        transferContent,
        status: PaymentStatus.PENDING,
        expiresAt,
      }
    })

    const createdShares = await teamMatchRepo.createSplitShares(rows, tx)

    if (input.hostVoucherCode) {
      const hostShare = createdShares.find((s) => s.userId === hostUserId)
      if (hostShare) {
        const applied = await applyVoucherInTx(
          tx,
          {
            userId: hostUserId,
            code: input.hostVoucherCode,
            targetType: 'SPLIT_SHARE',
            orderAmount: hostShare.shareAmount,
            slotStartTime: input.startTime,
            slotEndTime: input.endTime,
            now,
            target: { splitShareId: hostShare.id },
          },
          req,
        )

        const payable =
          hostShare.shareAmount > applied.discountAmount
            ? hostShare.shareAmount - applied.discountAmount
            : 0n

        await teamMatchRepo.updateShareConditional(
          hostShare.id,
          { status: PaymentStatus.PENDING },
          {
            voucherCode: applied.code,
            discountAmount: applied.discountAmount,
            qrCodeUrl: buildOptionalVietQrUrl(payable, hostShare.transferContent),
          },
          tx,
        )
      }
    }

    const updatedMatch = await teamMatchRepo.findMatchById(matchId, tx)
    return {
      match: updatedMatch,
      booking,
      venueId,
      bookingDateStr,
      participantIds: [hostUserId, ...matchDetail.members.map((m) => m.userId)],
    }
  })

  safeEmitCourtSlotUpdated(result.venueId, {
    courtId: result.booking.courtId,
    bookingDate: result.bookingDateStr,
    startTime: input.startTime,
    endTime: input.endTime,
    status: BookingStatus.PENDING_HOLD,
  })

  for (const uid of result.participantIds) {
    safeEmitToUser(uid, 'match_booking_attached', {
      matchId,
      bookingId: result.booking.id,
      bookingCode: result.booking.bookingCode,
      holdExpiresAt: result.booking.holdExpiresAt,
    })
  }

  return result.match
}

export async function detachMatchBookingByHost(
  matchId: number,
  hostUserId: number,
  req?: Request,
) {
  const result = await prisma.$transaction(async (tx) => {
    const lockedMatch = await teamMatchRepo.lockMatchForUpdate(matchId, tx)
    if (!lockedMatch) {
      throw new NotFoundError('Phòng ghép đội không tồn tại')
    }
    if (lockedMatch.hostUserId !== hostUserId) {
      throw new ForbiddenError('Chỉ chủ phòng mới có quyền hủy giữ sân')
    }
    if (!lockedMatch.bookingId) {
      throw new BadRequestError('Phòng ghép đội hiện chưa gắn lịch giữ sân nào')
    }

    const match = await teamMatchRepo.findMatchById(matchId, tx)
    if (!match || !match.bookingId || !match.booking) {
      throw new BadRequestError('Phòng ghép đội hiện chưa gắn lịch giữ sân nào')
    }

    const lockedBooking = await teamMatchRepo.lockBookingForUpdate(
      match.bookingId,
      tx,
    )
    if (!lockedBooking || lockedBooking.status !== BookingStatus.PENDING_HOLD) {
      throw new BadRequestError('Chỉ có thể hủy lịch đang giữ chỗ chưa xác nhận')
    }

    const cancelledCount = await teamMatchRepo.cancelPendingHoldBookingInTx(
      match.bookingId,
      'Host hủy giữ sân của phòng ghép đội',
      tx,
    )
    if (cancelledCount !== 1) {
      throw new ConflictError('Trạng thái lịch giữ sân vừa thay đổi, vui lòng thử lại')
    }

    const auditMeta = req
      ? {
          ipAddress: extractClientIp(
            req.headers['x-forwarded-for'],
            req.ip,
          ).slice(0, 45),
          userAgent: String(req.headers['user-agent'] || 'unknown').slice(0, 500),
        }
      : undefined
    await releaseMatchBookingInTx(
      tx,
      match.bookingId,
      'Host hủy giữ sân',
      auditMeta,
    )

    await expireAttachedPendingOrdersInTx(tx, match.bookingId)

    const updatedMatch = await teamMatchRepo.findMatchById(matchId, tx)
    return {
      match: updatedMatch,
      venueId: match.booking.court.venue.id,
      courtId: match.booking.courtId,
      bookingDate: match.booking.bookingDate.toISOString().slice(0, 10),
      startTime: formatDateTimeToHHMM(match.booking.startTime),
      endTime: formatDateTimeToHHMM(match.booking.endTime),
      participantIds: [hostUserId, ...match.members.map((m) => m.userId)],
    }
  })

  safeEmitCourtSlotUpdated(result.venueId, {
    courtId: result.courtId,
    bookingDate: result.bookingDate,
    startTime: result.startTime,
    endTime: result.endTime,
    status: BookingStatus.CANCELLED,
  })

  for (const uid of result.participantIds) {
    safeEmitToUser(uid, 'match_booking_detached', { matchId })
  }

  return result.match
}

export async function applyVoucherToMyShare(
  matchId: number,
  userId: number,
  input: ApplyShareVoucherBodyInput,
  req?: Request,
  now: Date = new Date(),
) {
  return prisma.$transaction(async (tx) => {
    const match = await teamMatchRepo.findMatchById(matchId, tx)
    if (!match || !match.bookingId || !match.booking) {
      throw new NotFoundError('Phòng ghép đội chưa có lịch giữ sân')
    }

    const lockedBooking = await teamMatchRepo.lockBookingForUpdate(
      match.bookingId,
      tx,
    )
    if (
      !lockedBooking ||
      lockedBooking.status !== BookingStatus.PENDING_HOLD ||
      (lockedBooking.holdExpiresAt && lockedBooking.holdExpiresAt <= now)
    ) {
      throw new BadRequestError(
        'Lịch giữ sân đã hết hạn hoặc không còn ở trạng thái chờ thanh toán',
      )
    }

    const share = await teamMatchRepo.findShareByBookingAndUser(
      match.bookingId,
      userId,
      tx,
    )
    if (!share) {
      throw new NotFoundError('Bạn không có phần chia tiền trong lịch đặt sân này')
    }
    if (share.status !== PaymentStatus.PENDING) {
      throw new BadRequestError(
        'Phần chia tiền của bạn không ở trạng thái chờ thanh toán',
      )
    }
    if (share.expiresAt <= now) {
      throw new BadRequestError('Phần chia tiền của bạn đã hết hạn thanh toán')
    }
    if (share.voucherCode !== null) {
      throw new BadRequestError('Phần chia tiền này đã được áp dụng voucher')
    }

    const applied = await applyVoucherInTx(
      tx,
      {
        userId,
        code: input.voucherCode,
        targetType: 'SPLIT_SHARE',
        orderAmount: share.shareAmount,
        slotStartTime: formatDateTimeToHHMM(match.booking.startTime),
        slotEndTime: formatDateTimeToHHMM(match.booking.endTime),
        now,
        target: { splitShareId: share.id },
      },
      req,
    )

    const payable =
      share.shareAmount > applied.discountAmount
        ? share.shareAmount - applied.discountAmount
        : 0n
    const nextQr = buildOptionalVietQrUrl(payable, share.transferContent)
    const count = await teamMatchRepo.updateShareConditional(
      share.id,
      { status: PaymentStatus.PENDING, voucherCode: null },
      {
        voucherCode: applied.code,
        discountAmount: applied.discountAmount,
        qrCodeUrl: nextQr,
      },
      tx,
    )
    if (count !== 1) {
      throw new ConflictError('Không thể cập nhật voucher cho phần chia tiền')
    }
    return {
      ...share,
      voucherCode: applied.code,
      discountAmount: applied.discountAmount,
      qrCodeUrl: nextQr,
    }
  })
}

export async function markSplitSharePaidInTx(
  tx: Prisma.TransactionClient,
  shareId: number,
  now: Date = new Date(),
) {
  const share = await teamMatchRepo.findShareById(shareId, tx)
  if (!share) {
    return {
      updated: false,
      bookingConfirmed: false,
      extendedHoldUntil: null as Date | null,
    }
  }

  const lockedBooking = await teamMatchRepo.lockBookingForUpdate(
    share.bookingId,
    tx,
  )
  if (
    !lockedBooking ||
    lockedBooking.status !== BookingStatus.PENDING_HOLD ||
    (lockedBooking.holdExpiresAt && lockedBooking.holdExpiresAt <= now)
  ) {
    return {
      updated: false,
      bookingConfirmed: false,
      extendedHoldUntil: null as Date | null,
    }
  }

  const count = await teamMatchRepo.updateShareConditional(
    shareId,
    { status: PaymentStatus.PENDING, expiresAt: { gt: now } },
    { status: PaymentStatus.PAID, paidAt: now },
    tx,
  )
  if (count !== 1) {
    return {
      updated: false,
      bookingConfirmed: false,
      extendedHoldUntil: null as Date | null,
    }
  }

  const allShares = await teamMatchRepo.findSharesByBooking(share.bookingId, tx)
  const freshShare = allShares.find((s) => s.id === shareId)
  const netPayableAmount =
    freshShare && freshShare.shareAmount !== undefined
      ? freshShare.shareAmount > (freshShare.discountAmount ?? 0n)
        ? freshShare.shareAmount - (freshShare.discountAmount ?? 0n)
        : 0n
      : undefined
  const participantIds = Array.from(new Set(allShares.map((s) => s.userId)))
  const allPaid = allShares.every(
    (s) => s.id === shareId || s.status === PaymentStatus.PAID,
  )
  if (allPaid) {
    const totalShareDiscount = allShares.reduce(
      (sum, s) => sum + (s.discountAmount ?? 0n),
      0n,
    )
    if (totalShareDiscount > 0n) {
      await teamMatchRepo.syncSplitBookingDiscountInTx(
        share.bookingId,
        totalShareDiscount,
        tx,
      )
    }
    const confirmed = await confirmBookingPaidInTx(tx, share.bookingId, now)
    if (!confirmed.updated) {
      throw new ConflictError(
        'Không thể xác nhận lịch đặt sân do trạng thái vừa thay đổi',
      )
    }
    return {
      updated: true,
      bookingConfirmed: true,
      extendedHoldUntil: null as Date | null,
      participantIds,
      netPayableAmount,
    }
  }

  let extendedHoldUntil: Date | null = null
  if (share.teamSide === TeamSide.HOST_TEAM) {
    const candidate = computeExtendedSplitHoldDeadline(
      now,
      lockedBooking.bookingDate,
      lockedBooking.startTime,
    )
    if (
      candidate &&
      (!lockedBooking.holdExpiresAt || candidate > lockedBooking.holdExpiresAt)
    ) {
      const extended = await extendBookingHoldInTx(tx, share.bookingId, candidate)
      if (extended) {
        await teamMatchRepo.extendPendingSharesExpiry(
          share.bookingId,
          candidate,
          tx,
        )
        extendedHoldUntil = candidate
      }
    }
  }
  return {
    updated: true,
    bookingConfirmed: false,
    extendedHoldUntil,
    participantIds,
    netPayableAmount,
  }
}

export async function markRemainingSharesPaidByHostInTx(
  tx: Prisma.TransactionClient,
  matchId: number,
  hostUserId: number,
  now: Date = new Date(),
) {
  const match = await teamMatchRepo.findMatchById(matchId, tx)
  if (!match || !match.bookingId || !match.booking) {
    throw new NotFoundError('Phòng ghép đội chưa gắn lịch giữ sân')
  }
  if (match.hostUserId !== hostUserId) {
    throw new ForbiddenError('Chỉ chủ phòng mới có quyền trả bù phần còn thiếu')
  }

  const lockedBooking = await teamMatchRepo.lockBookingForUpdate(
    match.bookingId,
    tx,
  )
  if (
    !lockedBooking ||
    lockedBooking.status !== BookingStatus.PENDING_HOLD ||
    (lockedBooking.holdExpiresAt && lockedBooking.holdExpiresAt <= now)
  ) {
    throw new ConflictError('Lịch giữ sân đã hết hạn hoặc đã thay đổi trạng thái')
  }

  const allShares = await teamMatchRepo.findSharesByBooking(match.bookingId, tx)
  if (allShares.length === 0) {
    throw new ConflictError('Không tìm thấy phần chia tiền của lịch giữ sân')
  }
  const hasInvalidShare = allShares.some(
    (s) =>
      (s.status !== PaymentStatus.PAID && s.status !== PaymentStatus.PENDING) ||
      (s.status === PaymentStatus.PENDING && s.expiresAt <= now),
  )
  if (hasInvalidShare) {
    throw new ConflictError(
      'Có phần chia tiền đã hết hạn hoặc bị hủy, không thể trả bù để xác nhận sân',
    )
  }
  const pendingShares = allShares.filter(
    (s) => s.status === PaymentStatus.PENDING,
  )
  if (pendingShares.length === 0) {
    throw new ConflictError('Không còn phần chia tiền nào cần thanh toán')
  }

  const pendingIds = pendingShares.map((s) => s.id)
  const updatedCount = await teamMatchRepo.markSharesPaidBatchInTx(
    pendingIds,
    now,
    tx,
  )
  if (updatedCount !== pendingIds.length) {
    throw new ConflictError('Trạng thái phần chia tiền vừa thay đổi, vui lòng thử lại')
  }

  const totalCoveredAmount = pendingShares.reduce((sum, s) => {
    const net =
      s.shareAmount > s.discountAmount ? s.shareAmount - s.discountAmount : 0n
    return sum + net
  }, 0n)

  const totalShareDiscount = allShares.reduce(
    (sum, s) => sum + (s.discountAmount ?? 0n),
    0n,
  )
  if (totalShareDiscount > 0n) {
    await teamMatchRepo.syncSplitBookingDiscountInTx(
      match.bookingId,
      totalShareDiscount,
      tx,
    )
  }

  const confirmed = await confirmBookingPaidInTx(tx, match.bookingId, now)
  if (!confirmed.updated) {
    throw new ConflictError('Không thể xác nhận lịch đặt sân do trạng thái vừa thay đổi')
  }
  const participantIds = Array.from(new Set(allShares.map((s) => s.userId)))
  return {
    bookingId: match.bookingId,
    paidShareCount: pendingShares.length,
    totalCoveredAmount,
    participantIds,
  }
}

export async function releaseMatchBookingInTx(
  tx: Prisma.TransactionClient,
  bookingId: number,
  reason = 'Hết thời gian giữ chỗ sân',
  auditMeta?: { ipAddress?: string; userAgent?: string },
) {
  const [match, shares, paidBookingTxs] = await Promise.all([
    teamMatchRepo.findMatchByBookingId(bookingId, tx),
    teamMatchRepo.findSharesByBooking(bookingId, tx),
    teamMatchRepo.findPaidBookingPaymentsInTx(bookingId, tx),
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
    if (share.status === PaymentStatus.PENDING) {
      const count = await teamMatchRepo.updateShareConditional(
        share.id,
        { status: PaymentStatus.PENDING },
        { status: PaymentStatus.FAILED },
        tx,
      )
      if (count === 1) {
        await releaseVoucherInTx(tx, { splitShareId: share.id })
      }
    } else if (share.status === PaymentStatus.PAID) {
      const count = await teamMatchRepo.updateShareConditional(
        share.id,
        { status: PaymentStatus.PAID },
        { status: PaymentStatus.REFUNDED },
        tx,
      )
      if (count === 1) {
        const refundAmount =
          share.shareAmount > share.discountAmount
            ? share.shareAmount - share.discountAmount
            : 0n
        const refundUserId =
          payerByShareId.get(share.id) ?? coverPayerUserId ?? share.userId
        await teamMatchRepo.refundShareToWalletInTx(
          {
            userId: refundUserId,
            bookingId,
            shareId: share.id,
            refundAmount,
            reason,
            ...(auditMeta ?? {}),
          },
          tx,
        )
        await releaseVoucherInTx(tx, { splitShareId: share.id })
      }
    }
  }

  if (match) {
    await teamMatchRepo.detachBooking(match.id, bookingId, tx)
  }
}

export async function expireMatchInTx(
  tx: Prisma.TransactionClient,
  matchId: number,
  now: Date = new Date(),
) {
  const locked = await teamMatchRepo.lockMatchForUpdate(matchId, tx)
  if (!locked) {
    return { expired: false, cancelledBooking: false }
  }

  if (
    locked.status !== MatchStatus.WAITING_OPPONENT &&
    locked.status !== MatchStatus.MATCHED
  ) {
    return { expired: false, cancelledBooking: false }
  }

  if (locked.matchDeadline >= now) {
    return { expired: false, cancelledBooking: false }
  }

  let cancelledBooking = false
  if (locked.bookingId !== null) {
    const lockedBooking = await teamMatchRepo.lockBookingForUpdate(
      locked.bookingId,
      tx,
    )
    if (
      lockedBooking &&
      (lockedBooking.status === BookingStatus.CONFIRMED ||
        lockedBooking.status === BookingStatus.CHECKED_IN ||
        lockedBooking.status === BookingStatus.COMPLETED ||
        (lockedBooking.status === BookingStatus.PENDING_HOLD &&
          lockedBooking.holdExpiresAt !== null &&
          lockedBooking.holdExpiresAt > now))
    ) {
      return { expired: false, cancelledBooking: false }
    }
    if (lockedBooking && lockedBooking.status === BookingStatus.PENDING_HOLD) {
      const cancelledCount = await teamMatchRepo.cancelPendingHoldBookingInTx(
        lockedBooking.id,
        'Phòng ghép đội hết hạn tìm thành viên',
        tx,
        now,
      )
      if (cancelledCount !== 1) {
        return { expired: false, cancelledBooking: false }
      }
      await releaseMatchBookingInTx(
        tx,
        lockedBooking.id,
        'Phòng ghép đội hết hạn',
      )
      await expireAttachedPendingOrdersInTx(tx, lockedBooking.id, now)
      cancelledBooking = true
    }
  }

  await teamMatchRepo.updateMatchSlotsAndStatus(
    matchId,
    { status: MatchStatus.EXPIRED },
    tx,
  )
  return { expired: true, cancelledBooking }
}

export async function expireSplitShareInTx(
  tx: Prisma.TransactionClient,
  shareId: number,
  now: Date = new Date(),
) {
  const share = await teamMatchRepo.findShareById(shareId, tx)
  if (!share || share.status !== PaymentStatus.PENDING) {
    return { expired: false }
  }
  const lockedBooking = await teamMatchRepo.lockBookingForUpdate(
    share.bookingId,
    tx,
  )
  if (!lockedBooking || lockedBooking.status !== BookingStatus.PENDING_HOLD) {
    return { expired: false }
  }
  const count = await teamMatchRepo.updateShareConditional(
    shareId,
    { status: PaymentStatus.PENDING, expiresAt: { lt: now } },
    { status: PaymentStatus.FAILED },
    tx,
  )
  if (count !== 1) {
    return { expired: false }
  }
  await releaseVoucherInTx(tx, { splitShareId: shareId })
  return { expired: true }
}
