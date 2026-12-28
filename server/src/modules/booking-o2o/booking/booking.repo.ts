import {
  BookingStatus,
  OrderStatus,
  PaymentMode,
  PaymentProvider,
  PaymentStatus,
  Prisma,
  SecurityActionType,
  SeverityLevel,
  SportType,
  TransactionType,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'

type DbClient = Prisma.TransactionClient | typeof prisma

const bookingDetailInclude = {
  user: {
    select: { id: true, fullName: true, phoneNumber: true, avatarUrl: true },
  },
  court: {
    select: {
      id: true,
      venueId: true,
      name: true,
      sportType: true,
      surfaceType: true,
      isIndoor: true,
      venue: {
        select: {
          id: true,
          ownerId: true,
          name: true,
          slug: true,
          district: true,
          fullAddress: true,
        },
      },
    },
  },
  review: { select: { id: true, rating: true } },
} as const satisfies Prisma.BookingInclude

export async function findCourtForBooking(courtId: number, db: DbClient = prisma) {
  return db.court.findUnique({
    where: { id: courtId },
    select: {
      id: true,
      venueId: true,
      sportType: true,
      name: true,
      basePricePerHour: true,
      pricingRules: true,
      status: true,
      venue: {
        select: {
          id: true,
          ownerId: true,
          name: true,
          status: true,
          district: true,
          commissionRate: true,
          openTime: true,
          closeTime: true,
        },
      },
    },
  })
}

export async function createBooking(
  data: Prisma.BookingUncheckedCreateInput,
  db: DbClient = prisma,
) {
  return db.booking.create({
    data,
    include: bookingDetailInclude,
  })
}

export async function findBookingById(id: number, db: DbClient = prisma) {
  return db.booking.findUnique({
    where: { id },
    include: bookingDetailInclude,
  })
}

export async function findBookingByCode(bookingCode: string, db: DbClient = prisma) {
  return db.booking.findUnique({
    where: { bookingCode },
    include: bookingDetailInclude,
  })
}

export async function listBookingsByUser(
  userId: number,
  filter: { status?: BookingStatus; search?: string },
  skip: number,
  take: number,
) {
  const where: Prisma.BookingWhereInput = {
    OR: [
      { userId },
      {
        splitShares: {
          some: {
            userId,
            status: {
              in: [
                PaymentStatus.PENDING,
                PaymentStatus.PAID,
                PaymentStatus.REFUNDED,
              ],
            },
          },
        },
      },
    ],
    ...(filter.status !== undefined ? { status: filter.status } : {}),
    ...(filter.search
      ? { bookingCode: { contains: filter.search, mode: 'insensitive' } }
      : {}),
  }

  const [totalItems, items] = await Promise.all([
    prisma.booking.count({ where }),
    prisma.booking.findMany({
      where,
      skip,
      take,
      include: bookingDetailInclude,
      orderBy: { createdAt: 'desc' },
    }),
  ])

  return { totalItems, items }
}

export async function listBookingsByVenue(
  venueId: number,
  filter: {
    bookingDate?: Date
    status?: BookingStatus
    courtId?: number
    search?: string
  },
  skip: number,
  take: number,
) {
  const where: Prisma.BookingWhereInput = {
    court: { venueId },
    ...(filter.bookingDate !== undefined ? { bookingDate: filter.bookingDate } : {}),
    ...(filter.status !== undefined ? { status: filter.status } : {}),
    ...(filter.courtId !== undefined ? { courtId: filter.courtId } : {}),
    ...(filter.search
      ? {
          OR: [
            { bookingCode: { contains: filter.search, mode: 'insensitive' } },
            {
              user: {
                fullName: { contains: filter.search, mode: 'insensitive' },
              },
            },
            {
              user: {
                phoneNumber: { contains: filter.search, mode: 'insensitive' },
              },
            },
          ],
        }
      : {}),
  }

  const [totalItems, items] = await Promise.all([
    prisma.booking.count({ where }),
    prisma.booking.findMany({
      where,
      skip,
      take,
      include: bookingDetailInclude,
      orderBy: [{ bookingDate: 'desc' }, { startTime: 'asc' }],
    }),
  ])

  return { totalItems, items }
}

export async function updateBookingStatusConditional(
  id: number,
  whereExtra: Prisma.BookingWhereInput,
  data: Prisma.BookingUpdateManyMutationInput,
  db: DbClient = prisma,
): Promise<number> {
  const result = await db.booking.updateMany({
    where: { id, ...whereExtra },
    data,
  })
  return result.count
}

export async function updateBookingHoldExpiryInTx(
  id: number,
  holdExpiresAt: Date,
  tx: Prisma.TransactionClient,
): Promise<number> {
  const result = await tx.booking.updateMany({
    where: {
      id,
      status: BookingStatus.PENDING_HOLD,
      paymentStatus: PaymentStatus.PENDING,
    },
    data: { holdExpiresAt },
  })
  return result.count
}

export async function findExpiredHolds(
  now: Date,
  limit: number,
  db: DbClient = prisma,
) {
  return db.booking.findMany({
    where: {
      status: BookingStatus.PENDING_HOLD,
      holdExpiresAt: { lt: now },
    },
    orderBy: { holdExpiresAt: 'asc' },
    take: limit,
    select: {
      id: true,
      bookingCode: true,
      userId: true,
      courtId: true,
      bookingDate: true,
      startTime: true,
      endTime: true,
      paymentMode: true,
      court: {
        select: { venueId: true },
      },
    },
  })
}

export async function findBookingForRental(bookingId: number, db: DbClient = prisma) {
  return db.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      bookingCode: true,
      userId: true,
      courtId: true,
      bookingDate: true,
      startTime: true,
      endTime: true,
      status: true,
      court: {
        select: { venueId: true },
      },
    },
  })
}

export async function findExpiredFullPaymentHoldsForCourtDate(
  courtId: number,
  bookingDate: Date,
  now: Date,
  tx: Prisma.TransactionClient,
) {
  return tx.booking.findMany({
    where: {
      courtId,
      bookingDate,
      paymentMode: PaymentMode.FULL_PAYMENT,
      status: BookingStatus.PENDING_HOLD,
      holdExpiresAt: { lt: now },
    },
    select: { id: true },
  })
}

export async function lockBookingForUpdate(
  bookingId: number,
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ id: number }>>`
    SELECT "id" FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE
  `
  return rows.length > 0
}

export async function lockTeamMatchByBookingIdInTx(
  bookingId: number,
  tx: Prisma.TransactionClient,
): Promise<number | null> {
  const rows = await tx.$queryRaw<Array<{ id: number }>>`
    SELECT "id" FROM "TeamMatch" WHERE "bookingId" = ${bookingId} FOR NO KEY UPDATE
  `
  return rows[0]?.id ?? null
}

export interface ListAllBookingsFilter {
  status?: BookingStatus
  paymentStatus?: PaymentStatus
  sportType?: SportType
  district?: string
  venueId?: number
  utmSource?: string
  search?: string
  from?: Date
  to?: Date
}

export async function listAllBookings(
  filter: ListAllBookingsFilter,
  skip: number,
  take: number,
) {
  const andConditions: Prisma.BookingWhereInput[] = []

  if (filter.utmSource) {
    if (filter.utmSource.trim().toLowerCase() === 'direct') {
      andConditions.push({
        OR: [
          { utmSource: null },
          { utmSource: '' },
          { utmSource: { equals: 'direct', mode: 'insensitive' } },
        ],
      })
    } else {
      andConditions.push({
        utmSource: { equals: filter.utmSource.trim(), mode: 'insensitive' },
      })
    }
  }

  if (filter.search) {
    andConditions.push({
      OR: [
        { bookingCode: { contains: filter.search, mode: 'insensitive' } },
        { user: { fullName: { contains: filter.search, mode: 'insensitive' } } },
        { user: { email: { contains: filter.search, mode: 'insensitive' } } },
      ],
    })
  }

  const where: Prisma.BookingWhereInput = {
    ...(filter.status !== undefined ? { status: filter.status } : {}),
    ...(filter.paymentStatus !== undefined
      ? { paymentStatus: filter.paymentStatus }
      : {}),
    ...(filter.sportType !== undefined ? { sportType: filter.sportType } : {}),
    ...(filter.district
      ? { district: { equals: filter.district, mode: 'insensitive' } }
      : {}),
    ...(filter.venueId !== undefined ? { court: { venueId: filter.venueId } } : {}),
    ...(filter.from !== undefined || filter.to !== undefined
      ? {
          createdAt: {
            ...(filter.from !== undefined ? { gte: filter.from } : {}),
            ...(filter.to !== undefined ? { lte: filter.to } : {}),
          },
        }
      : {}),
    ...(andConditions.length > 0 ? { AND: andConditions } : {}),
  }

  const [totalItems, items] = await Promise.all([
    prisma.booking.count({ where }),
    prisma.booking.findMany({
      where,
      skip,
      take,
      include: bookingDetailInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
  ])
  return { totalItems, items }
}

export async function findBookingPaidAt(
  bookingId: number,
  db: DbClient = prisma,
): Promise<Date | null> {
  const txRecord = await db.paymentTransaction.findFirst({
    where: {
      bookingId,
      transactionType: TransactionType.PAYMENT,
      status: PaymentStatus.PAID,
    },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  })
  return txRecord?.createdAt ?? null
}

export async function refundBookingToWalletInTx(
  params: {
    bookingId: number
    userId: number
    refundAmount: bigint
    reason: string
    ipAddress?: string
    userAgent?: string
  },
  tx: Prisma.TransactionClient,
): Promise<void> {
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
      transactionType: TransactionType.WALLET_REFUND,
      provider: PaymentProvider.INTERNAL_WALLET,
      providerTransId: `REFUND-BK-${params.bookingId}`,
      amount: params.refundAmount,
      checksumSignature: 'system-internal-refund',
      rawWebhookPayload: JSON.stringify({
        reason: params.reason,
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
      userAgent: params.userAgent ?? 'system-booking-refund',
      targetEntity: 'Booking',
      targetId: params.bookingId,
      details: `Refunded ${params.refundAmount.toString()}đ to User #${params.userId} wallet (${params.reason})`,
      severity: SeverityLevel.INFO,
    },
  })
}

export async function countActiveAttachedOrders(
  bookingId: number,
  db: DbClient = prisma,
): Promise<number> {
  return db.order.count({
    where: {
      bookingId,
      status: { not: OrderStatus.CANCELLED },
    },
  })
}

export async function countNonPendingActiveAttachedOrders(
  bookingId: number,
  db: DbClient = prisma,
): Promise<number> {
  return db.order.count({
    where: {
      bookingId,
      status: { not: OrderStatus.CANCELLED },
      OR: [
        { paymentStatus: { not: PaymentStatus.PENDING } },
        { status: { not: OrderStatus.PENDING } },
      ],
    },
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

export async function findMatchParticipantSummaryByBookingId(
  bookingId: number,
  db: DbClient = prisma,
) {
  const [match, shares] = await Promise.all([
    db.teamMatch.findUnique({
      where: { bookingId },
      select: { id: true, inviteCode: true, hostUserId: true },
    }),
    db.splitPaymentShare.findMany({
      where: { bookingId },
      select: {
        userId: true,
        status: true,
        teamMatch: { select: { id: true, inviteCode: true, hostUserId: true } },
      },
    }),
  ])
  const matchMeta = match ?? shares[0]?.teamMatch ?? null
  if (!matchMeta && shares.length === 0) return null
  return {
    id: matchMeta?.id ?? 0,
    inviteCode: matchMeta?.inviteCode ?? null,
    hostUserId: matchMeta?.hostUserId ?? 0,
    shares: shares.map((s) => ({ userId: s.userId, status: s.status })),
  }
}

export async function findMatchAndSharesByBookingInTx(
  bookingId: number,
  tx: Prisma.TransactionClient,
) {
  const [match, shares] = await Promise.all([
    tx.teamMatch.findUnique({
      where: { bookingId },
      select: { id: true },
    }),
    tx.splitPaymentShare.findMany({
      where: { bookingId },
      orderBy: [{ teamSide: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        userId: true,
        shareAmount: true,
        discountAmount: true,
        status: true,
      },
    }),
  ])
  return { match, shares }
}

export async function applyMatchSharesReleaseInTx(
  params: {
    bookingId: number
    matchId: number | null
    pendingShareIds: number[]
    paidRefunds: Array<{ shareId: number; userId: number; refundAmount: bigint }>
    reason: string
    ipAddress?: string
    userAgent?: string
  },
  tx: Prisma.TransactionClient,
): Promise<void> {
  if (params.pendingShareIds.length > 0) {
    await tx.splitPaymentShare.updateMany({
      where: { id: { in: params.pendingShareIds }, status: PaymentStatus.PENDING },
      data: { status: PaymentStatus.FAILED },
    })
  }

  if (params.paidRefunds.length > 0) {
    const paidShareIds = params.paidRefunds.map((r) => r.shareId)
    await tx.splitPaymentShare.updateMany({
      where: { id: { in: paidShareIds }, status: PaymentStatus.PAID },
      data: { status: PaymentStatus.REFUNDED },
    })

    const positiveRefunds = [...params.paidRefunds]
      .filter((r) => r.refundAmount > 0n)
      .sort((a, b) => a.userId - b.userId)

    for (const item of positiveRefunds) {
      await tx.user.update({
        where: { id: item.userId },
        data: { walletBalance: { increment: item.refundAmount } },
      })
    }

    if (positiveRefunds.length > 0) {
      const ipAddress = params.ipAddress ?? '127.0.0.1'
      const userAgent = params.userAgent ?? 'system-booking-force-cancel'

      await tx.paymentTransaction.createMany({
        data: positiveRefunds.map((item) => ({
          userId: item.userId,
          bookingId: params.bookingId,
          splitShareId: item.shareId,
          transactionType: TransactionType.WALLET_REFUND,
          provider: PaymentProvider.INTERNAL_WALLET,
          providerTransId: `REFUND-SPS-${item.shareId}`,
          amount: item.refundAmount,
          checksumSignature: 'system-internal-refund',
          rawWebhookPayload: JSON.stringify({
            reason: params.reason,
            shareId: item.shareId,
            bookingId: params.bookingId,
          }),
          status: PaymentStatus.PAID,
        })),
      })

      await tx.securityAuditLog.createMany({
        data: positiveRefunds.map((item) => ({
          userId: item.userId,
          actionType: SecurityActionType.WALLET_REFUND,
          ipAddress,
          userAgent,
          targetEntity: 'SplitPaymentShare',
          targetId: item.shareId,
          details: `Refunded ${item.refundAmount.toString()}đ to User #${item.userId} wallet (${params.reason})`,
          severity: SeverityLevel.INFO,
        })),
      })
    }
  }

  if (params.matchId !== null) {
    await tx.teamMatch.updateMany({
      where: { id: params.matchId, bookingId: params.bookingId },
      data: { bookingId: null },
    })
  }
}
