import {
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  Prisma,
  SecurityActionType,
  SeverityLevel,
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
      bookingDate: true,
      startTime: true,
      endTime: true,
      finalAmount: true,
      paymentMode: true,
      paymentStatus: true,
      status: true,
      holdExpiresAt: true,
      user: { select: { email: true, fullName: true } },
      court: {
        select: {
          venueId: true,
          name: true,
          venue: { select: { name: true } },
        },
      },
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
      bookingDate: true,
      startTime: true,
      endTime: true,
      finalAmount: true,
      paymentMode: true,
      paymentStatus: true,
      status: true,
      holdExpiresAt: true,
      user: { select: { email: true, fullName: true } },
      court: {
        select: {
          venueId: true,
          name: true,
          venue: { select: { name: true } },
        },
      },
    },
  })
}

const orderForPaymentSelect = {
  id: true,
  orderCode: true,
  userId: true,
  shopId: true,
  bookingId: true,
  shippingDistrict: true,
  finalTotal: true,
  paymentStatus: true,
  status: true,
  sessionId: true,
  utmSource: true,
  utmMedium: true,
  utmCampaign: true,
  user: { select: { email: true, fullName: true } },
  venue: { select: { district: true } },
  booking: { select: { id: true, status: true, holdExpiresAt: true } },
  items: { select: { itemType: true } },
} as const satisfies Prisma.OrderSelect

export async function findOrderForPayment(orderId: number, db: DbClient = prisma) {
  return db.order.findUnique({ where: { id: orderId }, select: orderForPaymentSelect })
}

export async function findOrderByCode(orderCode: string, db: DbClient = prisma) {
  return db.order.findUnique({ where: { orderCode }, select: orderForPaymentSelect })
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
  filter: {
    transactionType?: TransactionType
    status?: PaymentStatus
    onlyPayouts?: boolean
  },
  skip: number,
  take: number,
) {
  const where: Prisma.PaymentTransactionWhereInput = {
    userId,
    ...(filter.transactionType !== undefined
      ? { transactionType: filter.transactionType }
      : {}),
    ...(filter.status !== undefined ? { status: filter.status } : {}),
    ...(filter.onlyPayouts
      ? { providerTransId: { startsWith: 'PAYOUT-' } }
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
        booking: { select: { bookingCode: true } },
        order: { select: { orderCode: true } },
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

export interface ListAdminTransactionsFilter {
  transactionType?: TransactionType
  provider?: PaymentProvider
  status?: PaymentStatus
  errorCode?: string
  excludePayouts?: boolean
  search?: string
  from?: Date
  to?: Date
}

export async function listTransactionsForAdmin(
  filter: ListAdminTransactionsFilter,
  skip: number,
  take: number,
) {
  // Khớp logic findOperationalSafetyStats: status=REFUNDED gồm cả WALLET_REFUND có status=PAID
  const statusWhere: Prisma.PaymentTransactionWhereInput =
    filter.status === PaymentStatus.REFUNDED
      ? {
          OR: [
            { status: PaymentStatus.REFUNDED },
            {
              status: PaymentStatus.PAID,
              transactionType: TransactionType.WALLET_REFUND,
            },
          ],
        }
      : filter.status === PaymentStatus.PAID
        ? {
            status: PaymentStatus.PAID,
            ...(filter.transactionType
              ? {}
              : { transactionType: { not: TransactionType.WALLET_REFUND } }),
          }
        : filter.status !== undefined
          ? { status: filter.status }
          : {}

  const where: Prisma.PaymentTransactionWhereInput = {
    ...(filter.transactionType !== undefined
      ? { transactionType: filter.transactionType }
      : {}),
    ...(filter.provider !== undefined ? { provider: filter.provider } : {}),
    ...(filter.errorCode
      ? { errorCode: { equals: filter.errorCode, mode: 'insensitive' } }
      : {}),
    ...(filter.excludePayouts
      ? { NOT: { providerTransId: { startsWith: 'PAYOUT-' } } }
      : {}),
    ...(filter.from !== undefined || filter.to !== undefined
      ? {
          createdAt: {
            ...(filter.from !== undefined ? { gte: filter.from } : {}),
            ...(filter.to !== undefined ? { lte: filter.to } : {}),
          },
        }
      : {}),
    ...(filter.search
      ? {
          OR: [
            { providerTransId: { contains: filter.search, mode: 'insensitive' } },
            { user: { email: { contains: filter.search, mode: 'insensitive' } } },
            { booking: { bookingCode: { contains: filter.search, mode: 'insensitive' } } },
            { order: { orderCode: { contains: filter.search, mode: 'insensitive' } } },
          ],
        }
      : {}),
    ...statusWhere,
  }

  const [totalItems, items] = await Promise.all([
    prisma.paymentTransaction.count({ where }),
    prisma.paymentTransaction.findMany({
      where,
      skip,
      take,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        userId: true,
        bookingId: true,
        orderId: true,
        splitShareId: true,
        transactionType: true,
        provider: true,
        providerTransId: true,
        amount: true,
        errorCode: true,
        status: true,
        createdAt: true,
        user: { select: { id: true, fullName: true, email: true } },
        booking: { select: { bookingCode: true } },
        order: { select: { orderCode: true } },
      },
    }),
  ])
  return { totalItems, items }
}

export async function recordPartnerPayoutInTx(
  params: {
    partnerUserId: number
    bookingId: number | null
    orderId: number | null
    providerTransId: string
    amount: bigint
    rawWebhookPayload: string
    targetEntity: 'Booking' | 'Order'
    targetId: number
    auditDetails: string
    ipAddress: string
    userAgent: string
  },
  tx: Prisma.TransactionClient,
): Promise<void> {
  await tx.user.update({
    where: { id: params.partnerUserId },
    data: { walletBalance: { increment: params.amount } },
  })
  await tx.paymentTransaction.create({
    data: {
      userId: params.partnerUserId,
      bookingId: params.bookingId,
      orderId: params.orderId,
      splitShareId: null,
      transactionType: TransactionType.WALLET_TOPUP,
      provider: PaymentProvider.INTERNAL_WALLET,
      providerTransId: params.providerTransId,
      amount: params.amount,
      checksumSignature: 'system-partner-payout',
      rawWebhookPayload: params.rawWebhookPayload,
      status: PaymentStatus.PAID,
    },
  })
  await tx.securityAuditLog.create({
    data: {
      userId: params.partnerUserId,
      actionType: SecurityActionType.WALLET_TOPUP,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      targetEntity: params.targetEntity,
      targetId: params.targetId,
      details: params.auditDetails,
      severity: SeverityLevel.INFO,
    },
  })
}

export async function findPaidWalletTopupByContent(
  userId: number,
  transferContent: string,
  db: DbClient = prisma,
) {
  return db.paymentTransaction.findFirst({
    where: {
      userId,
      transactionType: TransactionType.WALLET_TOPUP,
      provider: PaymentProvider.VIETQR,
      status: PaymentStatus.PAID,
      rawWebhookPayload: {
        contains: transferContent,
        mode: 'insensitive',
      },
    },
    orderBy: { createdAt: 'desc' },
    select: { id: true, amount: true, createdAt: true },
  })
}

export async function findBookingAnalyticsMeta(bookingId: number) {
  return prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      userId: true,
      bookingCode: true,
      district: true,
      paymentMode: true,
      sessionId: true,
      utmSource: true,
      utmMedium: true,
      utmCampaign: true,
    },
  })
}
