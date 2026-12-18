import {
  BookingStatus,
  PaymentMode,
  PaymentStatus,
  Prisma,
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
  filter: { status?: BookingStatus },
  skip: number,
  take: number,
) {
  const where: Prisma.BookingWhereInput = {
    userId,
    ...(filter.status !== undefined ? { status: filter.status } : {}),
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
  filter: { bookingDate?: Date; status?: BookingStatus; courtId?: number },
  skip: number,
  take: number,
) {
  const where: Prisma.BookingWhereInput = {
    court: { venueId },
    ...(filter.bookingDate !== undefined ? { bookingDate: filter.bookingDate } : {}),
    ...(filter.status !== undefined ? { status: filter.status } : {}),
    ...(filter.courtId !== undefined ? { courtId: filter.courtId } : {}),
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
