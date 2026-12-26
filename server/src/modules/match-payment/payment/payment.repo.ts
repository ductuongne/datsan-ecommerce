import {
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  Prisma,
  TransactionType,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'

type DbClient = Prisma.TransactionClient | typeof prisma

export async function deductWalletAtomic(
  userId: number,
  amount: bigint,
  tx: Prisma.TransactionClient,
): Promise<number> {
  const updated = await tx.$executeRaw`
    UPDATE "User"
    SET "walletBalance" = "walletBalance" - ${amount}::bigint
    WHERE "id" = ${userId}
      AND "walletBalance" >= ${amount}::bigint
  `
  return Number(updated)
}

export async function creditWallet(
  userId: number,
  amount: bigint,
  tx: Prisma.TransactionClient,
) {
  return tx.user.update({
    where: { id: userId },
    data: { walletBalance: { increment: amount } },
    select: { id: true, walletBalance: true },
  })
}

export async function createPaymentTransaction(
  data: Prisma.PaymentTransactionUncheckedCreateInput,
  db: DbClient = prisma,
) {
  return db.paymentTransaction.create({ data })
}

export async function findTransactionByProviderTransId(
  provider: PaymentProvider,
  providerTransId: string,
  db: DbClient = prisma,
) {
  return db.paymentTransaction.findUnique({
    where: {
      provider_providerTransId: { provider, providerTransId },
    },
  })
}

export async function findUserById(userId: number, db: DbClient = prisma) {
  return db.user.findUnique({
    where: { id: userId },
    select: { id: true, walletBalance: true, status: true },
  })
}

export async function findBookingForPayment(bookingId: number, db: DbClient = prisma) {
  return db.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      bookingCode: true,
      userId: true,
      courtId: true,
      finalAmount: true,
      paymentMode: true,
      paymentStatus: true,
      status: true,
      holdExpiresAt: true,
      court: { select: { venueId: true } },
    },
  })
}

export async function findBookingByCode(bookingCode: string, db: DbClient = prisma) {
  return db.booking.findUnique({
    where: { bookingCode },
    select: {
      id: true,
      bookingCode: true,
      userId: true,
      courtId: true,
      finalAmount: true,
      paymentMode: true,
      paymentStatus: true,
      status: true,
      holdExpiresAt: true,
      court: { select: { venueId: true } },
    },
  })
}

export async function findOrderForPayment(orderId: number, db: DbClient = prisma) {
  return db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      orderCode: true,
      userId: true,
      shopId: true,
      bookingId: true,
      finalTotal: true,
      paymentStatus: true,
      status: true,
      booking: { select: { id: true, status: true, holdExpiresAt: true } },
    },
  })
}

export async function findOrderByCode(orderCode: string, db: DbClient = prisma) {
  return db.order.findUnique({
    where: { orderCode },
    select: {
      id: true,
      orderCode: true,
      userId: true,
      shopId: true,
      bookingId: true,
      finalTotal: true,
      paymentStatus: true,
      status: true,
      booking: { select: { id: true, status: true, holdExpiresAt: true } },
    },
  })
}

export async function findShareForPayment(shareId: number, db: DbClient = prisma) {
  return db.splitPaymentShare.findUnique({
    where: { id: shareId },
    include: {
      booking: {
        select: {
          id: true,
          courtId: true,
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
        },
      },
    },
  })
}

export async function findShareByTransferContent(
  transferContent: string,
  db: DbClient = prisma,
) {
  return db.splitPaymentShare.findUnique({
    where: { transferContent },
    include: {
      booking: {
        select: {
          id: true,
          courtId: true,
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
        },
      },
    },
  })
}

export async function findRemainingSharesOfMatchForHost(
  matchId: number,
  db: DbClient = prisma,
) {
  return db.teamMatch.findUnique({
    where: { id: matchId },
    select: {
      id: true,
      hostUserId: true,
      bookingId: true,
      booking: {
        select: {
          id: true,
          courtId: true,
          status: true,
          holdExpiresAt: true,
          court: { select: { venueId: true } },
          splitShares: {
            where: { status: PaymentStatus.PENDING },
            select: {
              id: true,
              shareAmount: true,
              discountAmount: true,
              expiresAt: true,
            },
          },
        },
      },
    },
  })
}

export async function findRemainingSharesByBookingId(
  bookingId: number,
  db: DbClient = prisma,
) {
  return db.teamMatch.findUnique({
    where: { bookingId },
    select: {
      id: true,
      hostUserId: true,
      bookingId: true,
      booking: {
        select: {
          id: true,
          courtId: true,
          status: true,
          holdExpiresAt: true,
          court: { select: { venueId: true } },
          splitShares: {
            where: { status: PaymentStatus.PENDING },
            select: {
              id: true,
              shareAmount: true,
              discountAmount: true,
              expiresAt: true,
            },
          },
        },
      },
    },
  })
}

export async function markOrderPaymentPaid(
  orderId: number,
  tx: Prisma.TransactionClient,
): Promise<number> {
  const res = await tx.order.updateMany({
    where: {
      id: orderId,
      paymentStatus: PaymentStatus.PENDING,
      status: { not: OrderStatus.CANCELLED },
    },
    data: { paymentStatus: PaymentStatus.PAID },
  })
  return res.count
}

export async function listTransactionsByUser(
  userId: number,
  filter: { transactionType?: TransactionType; status?: PaymentStatus },
  skip: number,
  take: number,
) {
  const where: Prisma.PaymentTransactionWhereInput = {
    userId,
    ...(filter.transactionType !== undefined
      ? { transactionType: filter.transactionType }
      : {}),
    ...(filter.status !== undefined ? { status: filter.status } : {}),
  }

  const [totalItems, items] = await Promise.all([
    prisma.paymentTransaction.count({ where }),
    prisma.paymentTransaction.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: 'desc' },
    }),
  ])

  return { totalItems, items }
}

export async function listAllTransactions(
  filter: {
    userId?: number
    transactionType?: TransactionType
    status?: PaymentStatus
    provider?: PaymentProvider
    search?: string
    from?: Date
    to?: Date
  },
  skip: number,
  take: number,
) {
  const search = filter.search?.trim()
  const createdAtFilter: Prisma.DateTimeFilter = {
    ...(filter.from ? { gte: filter.from } : {}),
    ...(filter.to ? { lte: filter.to } : {}),
  }
  const where: Prisma.PaymentTransactionWhereInput = {
    ...(filter.userId !== undefined ? { userId: filter.userId } : {}),
    ...(filter.transactionType !== undefined
      ? { transactionType: filter.transactionType }
      : {}),
    ...(filter.status !== undefined ? { status: filter.status } : {}),
    ...(filter.provider !== undefined ? { provider: filter.provider } : {}),
    ...(filter.from || filter.to ? { createdAt: createdAtFilter } : {}),
    ...(search
      ? {
          OR: [
            { providerTransId: { contains: search, mode: 'insensitive' } },
            { errorCode: { contains: search, mode: 'insensitive' } },
            { user: { fullName: { contains: search, mode: 'insensitive' } } },
            { user: { email: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  }

  const [totalItems, items] = await Promise.all([
    prisma.paymentTransaction.count({ where }),
    prisma.paymentTransaction.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: { id: true, fullName: true, email: true, phoneNumber: true },
        },
        booking: {
          select: { id: true, bookingCode: true },
        },
        order: {
          select: { id: true, orderCode: true },
        },
      },
    }),
  ])

  return { totalItems, items }
}

export async function getWalletBalance(userId: number, db: DbClient = prisma) {
  return db.user.findUnique({
    where: { id: userId },
    select: { id: true, walletBalance: true },
  })
}
