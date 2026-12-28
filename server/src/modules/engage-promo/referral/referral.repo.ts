import {
  BookingStatus,
  DiscountType,
  OrderStatus,
  PaymentMode,
  PaymentStatus,
  Prisma,
  ReferralStatus,
  TransactionType,
  VoucherAppliesTo,
  VoucherCategory,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'

type DbClient = Prisma.TransactionClient | typeof prisma

export async function findLinkByUserId(userId: number, db: DbClient = prisma) {
  return db.referralLink.findUnique({
    where: { userId },
  })
}

export async function findLinkByCode(code: string, db: DbClient = prisma) {
  return db.referralLink.findUnique({
    where: { code },
    select: { id: true, userId: true, code: true, clickCount: true },
  })
}

export async function createLink(userId: number, code: string, db: DbClient = prisma) {
  return db.referralLink.create({
    data: { userId, code },
  })
}

export async function incrementClickCountByCode(code: string) {
  return prisma.referralLink.updateMany({
    where: { code },
    data: { clickCount: { increment: 1 } },
  })
}

export async function findRecordByReferredUserId(
  referredUserId: number,
  db: DbClient = prisma,
) {
  return db.referralRecord.findUnique({
    where: { referredUserId },
    include: {
      referralLink: {
        select: { id: true, userId: true, code: true },
      },
    },
  })
}

export async function createRecord(
  data: { referralLinkId: number; referredUserId: number },
  db: DbClient = prisma,
) {
  return db.referralRecord.create({
    data: {
      referralLinkId: data.referralLinkId,
      referredUserId: data.referredUserId,
      status: ReferralStatus.REGISTERED,
    },
  })
}

export async function listRecordsByLinkId(
  referralLinkId: number,
  skip: number,
  take: number,
) {
  const [totalItems, records, statusGroups] = await Promise.all([
    prisma.referralRecord.count({ where: { referralLinkId } }),
    prisma.referralRecord.findMany({
      where: { referralLinkId },
      skip,
      take,
      orderBy: { createdAt: 'desc' },
      include: {
        referredUser: {
          select: { id: true, fullName: true, avatarUrl: true, createdAt: true },
        },
        rewardVoucher: {
          select: {
            id: true,
            code: true,
            discountType: true,
            discountValue: true,
            endDate: true,
            usedCount: true,
            totalUsageLimit: true,
          },
        },
      },
    }),
    prisma.referralRecord.groupBy({
      by: ['status'],
      where: { referralLinkId },
      _count: { _all: true },
    }),
  ])

  return { totalItems, records, statusGroups }
}

export async function markRecordFirstOrderPaidInTx(
  recordId: number,
  tx: Prisma.TransactionClient,
): Promise<number> {
  const updated = await tx.referralRecord.updateMany({
    where: {
      id: recordId,
      status: ReferralStatus.REGISTERED,
      rewardVoucherId: null,
    },
    data: { status: ReferralStatus.FIRST_ORDER_PAID },
  })
  return updated.count
}

export async function revertFirstOrderPaidToRegisteredInTx(
  referredUserId: number,
  tx: Prisma.TransactionClient,
): Promise<number> {
  const updated = await tx.referralRecord.updateMany({
    where: {
      referredUserId,
      status: ReferralStatus.FIRST_ORDER_PAID,
      rewardVoucherId: null,
    },
    data: { status: ReferralStatus.REGISTERED },
  })
  return updated.count
}

export async function hasOtherActivePaidTransactionInTx(
  userId: number,
  exclude: { bookingId?: number; orderId?: number },
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  const [paidBooking, paidOrder, paidSplitPayment] = await Promise.all([
    tx.booking.findFirst({
      where: {
        userId,
        paymentMode: PaymentMode.FULL_PAYMENT,
        paymentStatus: PaymentStatus.PAID,
        status: { not: BookingStatus.CANCELLED },
        ...(exclude.bookingId !== undefined
          ? { id: { not: exclude.bookingId } }
          : {}),
      },
      select: { id: true },
    }),
    tx.order.findFirst({
      where: {
        userId,
        paymentStatus: PaymentStatus.PAID,
        status: { not: OrderStatus.CANCELLED },
        ...(exclude.orderId !== undefined
          ? { id: { not: exclude.orderId } }
          : {}),
      },
      select: { id: true },
    }),
    tx.paymentTransaction.findFirst({
      where: {
        userId,
        transactionType: TransactionType.PAYMENT,
        status: PaymentStatus.PAID,
        ...(exclude.bookingId !== undefined
          ? { bookingId: { not: exclude.bookingId } }
          : {}),
        OR: [
          { splitShare: { status: PaymentStatus.PAID } },
          {
            splitShareId: null,
            booking: {
              paymentMode: PaymentMode.SPLIT_MATCH,
              paymentStatus: PaymentStatus.PAID,
              status: { not: BookingStatus.CANCELLED },
            },
          },
        ],
      },
      select: { id: true },
    }),
  ])
  return Boolean(paidBooking || paidOrder || paidSplitPayment)
}

export async function claimRecordForReward(
  recordId: number,
  tx: Prisma.TransactionClient,
) {
  const updated = await tx.referralRecord.updateMany({
    where: {
      id: recordId,
      status: {
        in: [ReferralStatus.REGISTERED, ReferralStatus.FIRST_ORDER_PAID],
      },
      rewardVoucherId: null,
    },
    data: {
      status: ReferralStatus.FIRST_ORDER_PAID,
    },
  })
  return updated.count
}

export async function createRewardVoucherAndMarkRewarded(
  params: {
    recordId: number
    ownerUserId: number
    voucherCode: string
    voucherCategory: VoucherCategory
    appliesTo: VoucherAppliesTo
    discountType: DiscountType
    discountValue: bigint
    minOrderValue: bigint
    totalUsageLimit: number
    userUsageLimit: number
    startDate: Date
    endDate: Date
    isActive: boolean
  },
  tx: Prisma.TransactionClient,
) {
  const voucher = await tx.voucher.create({
    data: {
      ownerUserId: params.ownerUserId,
      code: params.voucherCode,
      voucherCategory: params.voucherCategory,
      appliesTo: params.appliesTo,
      discountType: params.discountType,
      discountValue: params.discountValue,
      minOrderValue: params.minOrderValue,
      totalUsageLimit: params.totalUsageLimit,
      userUsageLimit: params.userUsageLimit,
      startDate: params.startDate,
      endDate: params.endDate,
      isActive: params.isActive,
    },
  })

  await tx.referralRecord.update({
    where: { id: params.recordId },
    data: {
      rewardVoucherId: voucher.id,
      status: ReferralStatus.REWARDED,
    },
  })

  return voucher
}

export async function findAdminReferralOverviewData(topLimit = 10) {
  const [linkAgg, recordStatusGroups, topLinks] = await Promise.all([
    prisma.referralLink.aggregate({
      _count: { _all: true },
      _sum: { clickCount: true },
    }),
    prisma.referralRecord.groupBy({
      by: ['status'],
      _count: { _all: true },
    }),
    prisma.referralLink.findMany({
      take: topLimit,
      orderBy: [{ records: { _count: 'desc' } }, { clickCount: 'desc' }],
      select: {
        id: true,
        code: true,
        clickCount: true,
        createdAt: true,
        user: { select: { id: true, fullName: true, email: true } },
        _count: { select: { records: true } },
      },
    }),
  ])

  const topLinkIds = topLinks.map((l) => l.id)
  const rewardedByLink =
    topLinkIds.length > 0
      ? await prisma.referralRecord.groupBy({
          by: ['referralLinkId'],
          where: {
            referralLinkId: { in: topLinkIds },
            status: ReferralStatus.REWARDED,
          },
          _count: { _all: true },
        })
      : []

  return { linkAgg, recordStatusGroups, topLinks, rewardedByLink }
}
