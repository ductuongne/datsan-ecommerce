import {
  BookingStatus,
  MatchStatus,
  PaymentProvider,
  PaymentStatus,
  Prisma,
  SecurityActionType,
  SeverityLevel,
  SkillLevel,
  SportType,
  TransactionType,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { getProvinceQueryAliases } from '@/common/constants/districts'

type DbClient = Prisma.TransactionClient | typeof prisma

const userBriefSelect = {
  id: true,
  fullName: true,
  avatarUrl: true,
} as const satisfies Prisma.UserSelect

export const teamMatchDetailInclude = {
  host: { select: userBriefSelect },
  members: {
    orderBy: { joinedAt: 'asc' as const },
    include: {
      user: { select: userBriefSelect },
    },
  },
  booking: {
    include: {
      court: {
        select: {
          id: true,
          venueId: true,
          name: true,
          sportType: true,
          venue: {
            select: {
              id: true,
              name: true,
              slug: true,
              district: true,
              fullAddress: true,
            },
          },
        },
      },
      splitShares: {
        orderBy: [{ teamSide: 'asc' as const }, { id: 'asc' as const }],
        include: {
          user: { select: userBriefSelect },
        },
      },
    },
  },
} as const satisfies Prisma.TeamMatchInclude

export async function createTeamMatch(
  data: Prisma.TeamMatchUncheckedCreateInput,
  db: DbClient = prisma,
) {
  return db.teamMatch.create({
    data,
    include: teamMatchDetailInclude,
  })
}

export async function listPublicMatches(
  filter: {
    sportType?: SportType
    skillLevel?: SkillLevel
    province?: string
    district?: string
    matchDate?: Date
    neededSlots?: number
    now: Date
  },
  skip: number,
  take: number,
) {
  if (filter.neededSlots !== undefined) {
    const sportClause = filter.sportType
      ? Prisma.sql`AND tm."sportType" = ${filter.sportType}::"SportType"`
      : Prisma.empty
    const skillClause = filter.skillLevel
      ? Prisma.sql`AND tm."skillLevel" = ${filter.skillLevel}::"SkillLevel"`
      : Prisma.empty
    const provinceAliases = filter.province
      ? getProvinceQueryAliases(filter.province).map((p) => p.toLowerCase())
      : []
    const provinceClause =
      provinceAliases.length > 0
        ? Prisma.sql`AND LOWER(tm."province") IN (${Prisma.join(provinceAliases)})`
        : Prisma.empty
    const districtClause = filter.district
      ? Prisma.sql`AND LOWER(tm."district") = LOWER(${filter.district})`
      : Prisma.empty
    const dateClause = filter.matchDate
      ? Prisma.sql`AND tm."matchDate" = ${filter.matchDate}::date`
      : Prisma.empty

    const idRows = await prisma.$queryRaw<Array<{ id: number }>>`
      SELECT tm."id"
      FROM "TeamMatch" tm
      WHERE tm."isPublic" = true
        AND tm."status" = 'WAITING_OPPONENT'
        AND tm."matchDeadline" > ${filter.now}
        AND (tm."targetSlots" - tm."currentSlots") >= ${filter.neededSlots}
        ${sportClause}
        ${skillClause}
        ${provinceClause}
        ${districtClause}
        ${dateClause}
      ORDER BY tm."matchDeadline" ASC
    `

    const totalItems = idRows.length
    const pageIds = idRows.slice(skip, skip + take).map((r) => r.id)
    if (pageIds.length === 0) {
      return { totalItems, items: [] }
    }

    const rows = await prisma.teamMatch.findMany({
      where: { id: { in: pageIds } },
      include: teamMatchDetailInclude,
    })
    const rowMap = new Map(rows.map((r) => [r.id, r]))
    const ordered = pageIds
      .map((id) => rowMap.get(id))
      .filter((item): item is NonNullable<typeof item> => item !== undefined)

    return { totalItems, items: ordered }
  }

  const where: Prisma.TeamMatchWhereInput = {
    isPublic: true,
    status: MatchStatus.WAITING_OPPONENT,
    matchDeadline: { gt: filter.now },
    ...(filter.sportType !== undefined ? { sportType: filter.sportType } : {}),
    ...(filter.skillLevel !== undefined ? { skillLevel: filter.skillLevel } : {}),
    ...(filter.province
      ? {
          province: {
            in: getProvinceQueryAliases(filter.province),
            mode: 'insensitive',
          },
        }
      : {}),
    ...(filter.district
      ? { district: { equals: filter.district, mode: 'insensitive' } }
      : {}),
    ...(filter.matchDate !== undefined ? { matchDate: filter.matchDate } : {}),
  }

  const [totalItems, items] = await Promise.all([
    prisma.teamMatch.count({ where }),
    prisma.teamMatch.findMany({
      where,
      skip,
      take,
      include: teamMatchDetailInclude,
      orderBy: { matchDeadline: 'asc' },
    }),
  ])

  return { totalItems, items }
}

export async function findMatchById(id: number, db: DbClient = prisma) {
  return db.teamMatch.findUnique({
    where: { id },
    include: teamMatchDetailInclude,
  })
}

export async function findMatchByInviteCode(
  inviteCode: string,
  db: DbClient = prisma,
) {
  return db.teamMatch.findUnique({
    where: { inviteCode },
    include: teamMatchDetailInclude,
  })
}

export async function findMatchByBookingId(
  bookingId: number,
  db: DbClient = prisma,
) {
  return db.teamMatch.findUnique({
    where: { bookingId },
    include: teamMatchDetailInclude,
  })
}

export async function listMatchesOfUser(
  userId: number,
  skip: number,
  take: number,
) {
  const where: Prisma.TeamMatchWhereInput = {
    OR: [
      { hostUserId: userId },
      { members: { some: { userId } } },
    ],
  }

  const [totalItems, items] = await Promise.all([
    prisma.teamMatch.count({ where }),
    prisma.teamMatch.findMany({
      where,
      skip,
      take,
      include: teamMatchDetailInclude,
      orderBy: { createdAt: 'desc' },
    }),
  ])

  return { totalItems, items }
}

export async function lockMatchForUpdate(
  id: number,
  tx: Prisma.TransactionClient,
) {
  const rows = await tx.$queryRaw<
    Array<{
      id: number
      bookingId: number | null
      hostUserId: number
      hostSlots: number
      targetSlots: number
      currentSlots: number
      status: MatchStatus
      matchDeadline: Date
      matchDate: Date
    }>
  >`
    SELECT "id", "bookingId", "hostUserId", "hostSlots", "targetSlots", "currentSlots", "status", "matchDeadline", "matchDate"
    FROM "TeamMatch"
    WHERE "id" = ${id}
    FOR NO KEY UPDATE
  `
  return rows[0] ?? null
}

export async function addMatchMember(
  data: { teamMatchId: number; userId: number; slots: number },
  tx: Prisma.TransactionClient,
) {
  return tx.teamMatchMember.create({ data })
}

export async function findMatchMember(
  teamMatchId: number,
  userId: number,
  tx: Prisma.TransactionClient,
) {
  return tx.teamMatchMember.findUnique({
    where: { teamMatchId_userId: { teamMatchId, userId } },
  })
}

export async function removeMatchMember(
  teamMatchId: number,
  userId: number,
  tx: Prisma.TransactionClient,
) {
  return tx.teamMatchMember.delete({
    where: { teamMatchId_userId: { teamMatchId, userId } },
  })
}

export async function updateMatchSlotsAndStatus(
  id: number,
  data: { currentSlots?: number; status?: MatchStatus },
  tx: Prisma.TransactionClient,
) {
  return tx.teamMatch.update({
    where: { id },
    data,
    include: teamMatchDetailInclude,
  })
}

export async function attachBookingConditional(
  matchId: number,
  bookingId: number,
  tx: Prisma.TransactionClient,
): Promise<number> {
  const res = await tx.teamMatch.updateMany({
    where: { id: matchId, bookingId: null, status: MatchStatus.MATCHED },
    data: { bookingId },
  })
  return res.count
}

export async function detachBooking(
  matchId: number,
  bookingId: number,
  tx: Prisma.TransactionClient,
): Promise<number> {
  const res = await tx.teamMatch.updateMany({
    where: { id: matchId, bookingId },
    data: { bookingId: null },
  })
  return res.count
}

export async function createSplitShares(
  rows: Prisma.SplitPaymentShareCreateManyInput[],
  tx: Prisma.TransactionClient,
) {
  await tx.splitPaymentShare.createMany({ data: rows })
  return tx.splitPaymentShare.findMany({
    where: { bookingId: rows[0]?.bookingId },
    orderBy: [{ teamSide: 'asc' }, { id: 'asc' }],
  })
}

export async function findPaidBookingPaymentsInTx(
  bookingId: number,
  tx: Prisma.TransactionClient,
) {
  return tx.paymentTransaction.findMany({
    where: {
      bookingId,
      orderId: null,
      transactionType: TransactionType.PAYMENT,
      status: PaymentStatus.PAID,
    },
    orderBy: { id: 'asc' },
    select: {
      userId: true,
      splitShareId: true,
    },
  })
}

export async function findSharesByBooking(
  bookingId: number,
  db: DbClient = prisma,
) {
  return db.splitPaymentShare.findMany({
    where: { bookingId },
    orderBy: [{ teamSide: 'asc' }, { id: 'asc' }],
  })
}

export async function findShareById(id: number, db: DbClient = prisma) {
  return db.splitPaymentShare.findUnique({
    where: { id },
    include: {
      booking: {
        select: {
          id: true,
          courtId: true,
          bookingDate: true,
          startTime: true,
          endTime: true,
          status: true,
          holdExpiresAt: true,
          court: { select: { venueId: true } },
        },
      },
      teamMatch: {
        select: {
          id: true,
          hostUserId: true,
          bookingId: true,
          status: true,
        },
      },
    },
  })
}

export async function findShareByBookingAndUser(
  bookingId: number,
  userId: number,
  db: DbClient = prisma,
) {
  return db.splitPaymentShare.findUnique({
    where: { bookingId_userId: { bookingId, userId } },
  })
}

export async function extendPendingSharesExpiry(
  bookingId: number,
  expiresAt: Date,
  tx: Prisma.TransactionClient,
) {
  const res = await tx.splitPaymentShare.updateMany({
    where: { bookingId, status: PaymentStatus.PENDING },
    data: { expiresAt },
  })
  return res.count
}

export async function updateShareConditional(
  id: number,
  whereExtra: Prisma.SplitPaymentShareWhereInput,
  data: Prisma.SplitPaymentShareUpdateManyMutationInput,
  db: DbClient = prisma,
): Promise<number> {
  const res = await db.splitPaymentShare.updateMany({
    where: { id, ...whereExtra },
    data,
  })
  return res.count
}

export async function refundShareToWalletInTx(
  params: {
    userId: number
    bookingId: number
    shareId: number
    refundAmount: bigint
    reason: string
    ipAddress?: string
    userAgent?: string
  },
  tx: Prisma.TransactionClient,
) {
  if (params.refundAmount <= 0n) {
    return
  }

  await tx.user.update({
    where: { id: params.userId },
    data: { walletBalance: { increment: params.refundAmount } },
  })

  await tx.paymentTransaction.create({
    data: {
      userId: params.userId,
      bookingId: params.bookingId,
      splitShareId: params.shareId,
      transactionType: TransactionType.WALLET_REFUND,
      provider: PaymentProvider.INTERNAL_WALLET,
      providerTransId: `REFUND-SPS-${params.shareId}`,
      amount: params.refundAmount,
      checksumSignature: 'system-internal-refund',
      rawWebhookPayload: JSON.stringify({
        reason: params.reason,
        shareId: params.shareId,
        bookingId: params.bookingId,
      }),
      status: PaymentStatus.PAID,
    },
  })

  await tx.securityAuditLog.create({
    data: {
      userId: params.userId,
      actionType: SecurityActionType.WALLET_REFUND,
      ipAddress: params.ipAddress ?? '127.0.0.1',
      userAgent: params.userAgent ?? 'system-cron',
      targetEntity: 'SplitPaymentShare',
      targetId: params.shareId,
      details: `Refunded ${params.refundAmount.toString()}đ to User #${params.userId} wallet (${params.reason})`,
      severity: SeverityLevel.INFO,
    },
  })
}

export async function findExpiredMatches(
  now: Date,
  limit: number,
  db: DbClient = prisma,
) {
  return db.teamMatch.findMany({
    where: {
      status: { in: [MatchStatus.WAITING_OPPONENT, MatchStatus.MATCHED] },
      matchDeadline: { lt: now },
      OR: [
        { bookingId: null },
        { booking: { status: BookingStatus.CANCELLED } },
        {
          booking: {
            status: BookingStatus.PENDING_HOLD,
            OR: [{ holdExpiresAt: null }, { holdExpiresAt: { lte: now } }],
          },
        },
      ],
    },
    orderBy: { matchDeadline: 'asc' },
    take: limit,
    select: {
      id: true,
      hostUserId: true,
      bookingId: true,
      status: true,
      members: { select: { userId: true } },
      booking: {
        select: {
          courtId: true,
          bookingDate: true,
          startTime: true,
          endTime: true,
          court: { select: { venueId: true } },
        },
      },
    },
  })
}

export async function findExpiredShares(
  now: Date,
  limit: number,
  db: DbClient = prisma,
) {
  return db.splitPaymentShare.findMany({
    where: {
      status: PaymentStatus.PENDING,
      expiresAt: { lt: now },
    },
    orderBy: { expiresAt: 'asc' },
    take: limit,
    select: {
      id: true,
      userId: true,
      bookingId: true,
      teamMatchId: true,
    },
  })
}

export async function lockBookingForUpdate(
  bookingId: number,
  tx: Prisma.TransactionClient,
) {
  const rows = await tx.$queryRaw<
    Array<{
      id: number
      status: BookingStatus
      holdExpiresAt: Date | null
      bookingDate: Date
      startTime: Date
    }>
  >`
    SELECT "id", "status", "holdExpiresAt", "bookingDate", "startTime"
    FROM "Booking"
    WHERE "id" = ${bookingId}
    FOR UPDATE
  `
  return rows[0] ?? null
}

export async function syncSplitBookingDiscountInTx(
  bookingId: number,
  totalShareDiscount: bigint,
  tx: Prisma.TransactionClient,
): Promise<void> {
  if (totalShareDiscount <= 0n) {
    return
  }
  await tx.$executeRaw`
    UPDATE "Booking"
    SET "voucherDiscount" = ${totalShareDiscount}::bigint,
        "finalAmount" = GREATEST("courtPrice" - ${totalShareDiscount}::bigint, 0)
    WHERE "id" = ${bookingId}
      AND "status" = 'PENDING_HOLD'
  `
}

export async function cancelPendingHoldBookingInTx(
  bookingId: number,
  cancelReason: string,
  tx: Prisma.TransactionClient,
  requireExpiredBefore?: Date,
): Promise<number> {
  const res = await tx.booking.updateMany({
    where: {
      id: bookingId,
      status: BookingStatus.PENDING_HOLD,
      ...(requireExpiredBefore
        ? {
            OR: [
              { holdExpiresAt: null },
              { holdExpiresAt: { lte: requireExpiredBefore } },
            ],
          }
        : {}),
    },
    data: {
      status: BookingStatus.CANCELLED,
      cancelReason,
      holdExpiresAt: null,
    },
  })
  return res.count
}

export async function markSharesPaidBatchInTx(
  shareIds: number[],
  paidAt: Date,
  tx: Prisma.TransactionClient,
): Promise<number> {
  if (shareIds.length === 0) return 0
  const res = await tx.splitPaymentShare.updateMany({
    where: {
      id: { in: shareIds },
      status: PaymentStatus.PENDING,
      expiresAt: { gt: paidAt },
    },
    data: { status: PaymentStatus.PAID, paidAt },
  })
  return res.count
}

export async function findMatchesByBookingIds(
  bookingIds: number[],
  db: DbClient = prisma,
) {
  if (bookingIds.length === 0) return []
  return db.teamMatch.findMany({
    where: { bookingId: { in: bookingIds } },
    select: {
      id: true,
      bookingId: true,
      hostUserId: true,
      members: { select: { userId: true } },
    },
  })
}
