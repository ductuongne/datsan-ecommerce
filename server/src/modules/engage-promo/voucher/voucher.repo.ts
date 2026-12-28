import {
  BookingStatus,
  DiscountType,
  OrderStatus,
  PaymentMode,
  PaymentStatus,
  Prisma,
  TransactionType,
  VoucherAppliesTo,
  VoucherCategory,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'

type DbClient = Prisma.TransactionClient | typeof prisma

export type VoucherRedemptionTarget =
  | { bookingId: number }
  | { orderId: number }
  | { splitShareId: number }

const voucherDetailInclude = {
  shop: {
    select: { id: true, ownerId: true, name: true, slug: true, status: true },
  },
  _count: {
    select: { redemptions: true },
  },
} as const satisfies Prisma.VoucherInclude

export async function findShopByOwnerId(ownerId: number, db: DbClient = prisma) {
  return db.shop.findUnique({
    where: { ownerId },
    select: { id: true, ownerId: true, status: true },
  })
}

export async function findShopById(shopId: number, db: DbClient = prisma) {
  return db.shop.findUnique({
    where: { id: shopId },
    select: { id: true, ownerId: true, status: true },
  })
}

export interface FindVouchersFilter {
  shopId?: number
  appliesTo?: VoucherAppliesTo
  voucherCategory?: VoucherCategory
  isActive?: boolean
  onlyPublic?: boolean
  activeAt?: Date
  search?: string
}

export async function findVouchers(
  filter: FindVouchersFilter,
  skip: number,
  take: number,
) {
  const where: Prisma.VoucherWhereInput = {
    ...(filter.shopId !== undefined ? { shopId: filter.shopId } : {}),
    ...(filter.appliesTo !== undefined ? { appliesTo: filter.appliesTo } : {}),
    ...(filter.voucherCategory !== undefined
      ? { voucherCategory: filter.voucherCategory }
      : {}),
    ...(filter.isActive !== undefined ? { isActive: filter.isActive } : {}),
    ...(filter.onlyPublic
      ? {
          ownerUserId: null,
          usedCount: { lt: prisma.voucher.fields.totalUsageLimit },
        }
      : {}),
    ...(filter.activeAt
      ? {
          startDate: { lte: filter.activeAt },
          endDate: { gte: filter.activeAt },
        }
      : {}),
    ...(filter.search
      ? { code: { contains: filter.search, mode: 'insensitive' } }
      : {}),
  }

  const [totalItems, items] = await Promise.all([
    prisma.voucher.count({ where }),
    prisma.voucher.findMany({
      where,
      skip,
      take,
      include: voucherDetailInclude,
      orderBy: [{ isActive: 'desc' }, { endDate: 'asc' }, { id: 'desc' }],
    }),
  ])

  return { totalItems, items }
}

export async function findPersonalVouchers(userId: number, now: Date) {
  return prisma.voucher.findMany({
    where: {
      ownerUserId: userId,
      isActive: true,
      endDate: { gte: now },
      usedCount: { lt: prisma.voucher.fields.totalUsageLimit },
    },
    include: voucherDetailInclude,
    orderBy: [{ endDate: 'asc' }, { id: 'desc' }],
  })
}

export async function findEligibleVoucherCandidates(params: {
  userId?: number
  targetType: 'BOOKING' | 'ORDER' | 'SPLIT_SHARE'
  shopId?: number
  now: Date
}) {
  const isOrder = params.targetType === 'ORDER'
  const allowedAppliesTo = isOrder
    ? [VoucherAppliesTo.ORDER, VoucherAppliesTo.BOTH]
    : [VoucherAppliesTo.BOOKING, VoucherAppliesTo.BOTH]

  const shopClause: Prisma.VoucherWhereInput = isOrder
    ? params.shopId !== undefined
      ? { OR: [{ shopId: null }, { shopId: params.shopId }] }
      : { shopId: null }
    : { shopId: null }

  const ownerClause: Prisma.VoucherWhereInput =
    params.userId !== undefined
      ? { OR: [{ ownerUserId: null }, { ownerUserId: params.userId }] }
      : { ownerUserId: null }

  return prisma.voucher.findMany({
    where: {
      isActive: true,
      startDate: { lte: params.now },
      endDate: { gte: params.now },
      usedCount: { lt: prisma.voucher.fields.totalUsageLimit },
      appliesTo: { in: allowedAppliesTo },
      ...(params.targetType !== 'SPLIT_SHARE'
        ? { voucherCategory: { not: VoucherCategory.MATCH_INVITE } }
        : {}),
      AND: [shopClause, ownerClause],
    },
    include: voucherDetailInclude,
    orderBy: [{ endDate: 'asc' }, { id: 'desc' }],
    take: 50,
  })
}

export async function countActiveUserRedemptionsByVoucherIds(
  voucherIds: number[],
  userId: number,
): Promise<Map<number, number>> {
  if (voucherIds.length === 0) return new Map()
  const groups = await prisma.voucherRedemption.groupBy({
    by: ['voucherId'],
    where: {
      userId,
      releasedAt: null,
      voucherId: { in: voucherIds },
    },
    _count: { _all: true },
  })
  return new Map(groups.map((g) => [g.voucherId, g._count._all]))
}

export async function findVoucherById(id: number, db: DbClient = prisma) {
  return db.voucher.findUnique({
    where: { id },
    include: voucherDetailInclude,
  })
}

export async function findVoucherByCode(code: string, db: DbClient = prisma) {
  return db.voucher.findUnique({
    where: { code },
    include: voucherDetailInclude,
  })
}

export async function countActiveUserRedemptions(
  voucherId: number,
  userId: number,
  db: DbClient = prisma,
): Promise<number> {
  return db.voucherRedemption.count({
    where: {
      voucherId,
      userId,
      releasedAt: null,
    },
  })
}

export async function hasUserCompletedAnyPaidTransaction(
  userId: number,
  db: DbClient = prisma,
): Promise<boolean> {
  const [paidBooking, paidOrder, paidSplitPayment] = await Promise.all([
    db.booking.findFirst({
      where: {
        userId,
        paymentMode: PaymentMode.FULL_PAYMENT,
        paymentStatus: PaymentStatus.PAID,
        status: { not: BookingStatus.CANCELLED },
      },
      select: { id: true },
    }),
    db.order.findFirst({
      where: {
        userId,
        paymentStatus: PaymentStatus.PAID,
        status: { not: OrderStatus.CANCELLED },
      },
      select: { id: true },
    }),
    db.paymentTransaction.findFirst({
      where: {
        userId,
        transactionType: TransactionType.PAYMENT,
        status: PaymentStatus.PAID,
        OR: [
          {
            splitShare: {
              status: PaymentStatus.PAID,
            },
          },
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

export async function hasUserActiveNewUserRedemption(
  userId: number,
  db: DbClient = prisma,
): Promise<boolean> {
  const existing = await db.voucherRedemption.findFirst({
    where: {
      userId,
      releasedAt: null,
      voucher: { voucherCategory: VoucherCategory.NEW_USER },
    },
    select: { id: true },
  })
  return Boolean(existing)
}

export async function lockUserForVoucherClaimInTx(
  userId: number,
  tx: Prisma.TransactionClient,
): Promise<void> {
  await tx.$queryRaw`
    SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE
  `
}

export async function createVoucher(data: {
  shopId: number | null
  ownerUserId: number | null
  code: string
  voucherCategory: VoucherCategory
  appliesTo: VoucherAppliesTo
  discountType: DiscountType
  discountValue: bigint
  minOrderValue: bigint
  maxDiscountAmt: bigint | null
  applicableStartTime: Date | null
  applicableEndTime: Date | null
  totalUsageLimit: number
  userUsageLimit: number
  startDate: Date
  endDate: Date
  isActive: boolean
}) {
  return prisma.voucher.create({
    data,
    include: voucherDetailInclude,
  })
}

export async function updateVoucher(
  id: number,
  data: Prisma.VoucherUpdateInput,
) {
  return prisma.voucher.update({
    where: { id },
    data,
    include: voucherDetailInclude,
  })
}

export async function deleteVoucher(id: number) {
  return prisma.voucher.delete({
    where: { id },
  })
}

export async function incrementVoucherUsageOptimistic(
  voucherId: number,
  expectedVersion: number,
  totalUsageLimit: number,
  tx: Prisma.TransactionClient,
): Promise<number> {
  const result = await tx.voucher.updateMany({
    where: {
      id: voucherId,
      version: expectedVersion,
      isActive: true,
      usedCount: { lt: totalUsageLimit },
    },
    data: {
      usedCount: { increment: 1 },
      version: { increment: 1 },
    },
  })
  return result.count
}

export async function createVoucherRedemption(
  params: {
    voucherId: number
    userId: number
    target: VoucherRedemptionTarget
  },
  tx: Prisma.TransactionClient,
) {
  return tx.voucherRedemption.create({
    data: {
      voucherId: params.voucherId,
      userId: params.userId,
      ...params.target,
    },
  })
}

export async function findActiveRedemptionByTarget(
  target: VoucherRedemptionTarget,
  tx: Prisma.TransactionClient,
) {
  return tx.voucherRedemption.findFirst({
    where: {
      ...target,
      releasedAt: null,
    },
    select: { id: true, voucherId: true, userId: true },
  })
}

export async function markRedemptionReleased(
  redemptionId: number,
  tx: Prisma.TransactionClient,
): Promise<number> {
  const result = await tx.voucherRedemption.updateMany({
    where: { id: redemptionId, releasedAt: null },
    data: { releasedAt: new Date() },
  })
  return result.count
}

export async function decrementVoucherUsage(
  voucherId: number,
  tx: Prisma.TransactionClient,
) {
  return tx.voucher.updateMany({
    where: {
      id: voucherId,
      usedCount: { gt: 0 },
    },
    data: {
      usedCount: { decrement: 1 },
      version: { increment: 1 },
    },
  })
}
