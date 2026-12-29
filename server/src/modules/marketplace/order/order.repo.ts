import {
  FulfillmentType,
  OrderChannel,
  OrderItemType,
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  Prisma,
  ReturnStatus,
  SecurityActionType,
  SeverityLevel,
  SportType,
  TransactionType,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'

type DbClient = Prisma.TransactionClient | typeof prisma

const orderDetailInclude = {
  user: {
    select: { id: true, fullName: true, email: true, phoneNumber: true },
  },
  shop: {
    select: { id: true, ownerId: true, name: true, slug: true, commissionRate: true },
  },
  venue: {
    select: { id: true, name: true, slug: true, district: true },
  },
  booking: {
    select: {
      id: true,
      bookingCode: true,
      bookingDate: true,
      startTime: true,
      endTime: true,
      status: true,
    },
  },
  items: {
    include: {
      product: {
        select: { id: true, name: true, slug: true, thumbnailUrl: true, specs: true },
      },
      review: { select: { id: true, rating: true } },
      returnRequests: {
        include: { media: { orderBy: { id: 'asc' } } },
        orderBy: { createdAt: 'desc' },
      },
    },
    orderBy: { id: 'asc' },
  },
} as const satisfies Prisma.OrderInclude

export interface FindOrdersFilter {
  userId?: number
  shopId?: number
  venueId?: number
  status?: OrderStatus
  paymentStatus?: PaymentStatus
  channel?: OrderChannel
  fulfillmentType?: FulfillmentType
  district?: string
  utmSource?: string
  sportType?: SportType
  from?: Date
  to?: Date
  search?: string
}

export async function findOrders(
  filter: FindOrdersFilter,
  skip: number,
  take: number,
) {
  const andConditions: Prisma.OrderWhereInput[] = []

  if (filter.district) {
    andConditions.push({
      OR: [
        { shippingDistrict: { equals: filter.district, mode: 'insensitive' } },
        { venue: { district: { equals: filter.district, mode: 'insensitive' } } },
      ],
    })
  }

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
        { orderCode: { contains: filter.search, mode: 'insensitive' } },
        { user: { fullName: { contains: filter.search, mode: 'insensitive' } } },
        { user: { email: { contains: filter.search, mode: 'insensitive' } } },
      ],
    })
  }

  const where: Prisma.OrderWhereInput = {
    ...(filter.userId !== undefined ? { userId: filter.userId } : {}),
    ...(filter.shopId !== undefined ? { shopId: filter.shopId } : {}),
    ...(filter.venueId !== undefined ? { venueId: filter.venueId } : {}),
    ...(filter.status !== undefined ? { status: filter.status } : {}),
    ...(filter.paymentStatus !== undefined ? { paymentStatus: filter.paymentStatus } : {}),
    ...(filter.channel !== undefined ? { channel: filter.channel } : {}),
    ...(filter.fulfillmentType !== undefined
      ? { fulfillmentType: filter.fulfillmentType }
      : {}),
    ...(filter.sportType
      ? { items: { some: { product: { sportType: filter.sportType } } } }
      : {}),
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
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      skip,
      take,
      include: orderDetailInclude,
      orderBy: { createdAt: 'desc' },
    }),
  ])

  return { totalItems, items }
}

export async function findOrderById(id: number, db: DbClient = prisma) {
  return db.order.findUnique({
    where: { id },
    include: orderDetailInclude,
  })
}

export async function findShopById(shopId: number, db: DbClient = prisma) {
  return db.shop.findUnique({
    where: { id: shopId },
    select: {
      id: true,
      ownerId: true,
      name: true,
      commissionRate: true,
      allowDelivery: true,
      status: true,
    },
  })
}

export async function findShopByOwnerId(ownerId: number, db: DbClient = prisma) {
  return db.shop.findUnique({
    where: { ownerId },
    select: { id: true, ownerId: true },
  })
}

export async function findVenueById(venueId: number, db: DbClient = prisma) {
  return db.venue.findUnique({
    where: { id: venueId },
    select: { id: true, ownerId: true, name: true, status: true },
  })
}

export async function findBookingForOrder(bookingId: number, db: DbClient = prisma) {
  return db.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      userId: true,
      paymentMode: true,
      status: true,
      holdExpiresAt: true,
      startTime: true,
      endTime: true,
      court: {
        select: { venueId: true },
      },
    },
  })
}

export async function findProductsByIds(productIds: number[], db: DbClient = prisma) {
  return db.product.findMany({
    where: { id: { in: productIds } },
    select: {
      id: true,
      shopId: true,
      name: true,
      businessType: true,
      salePrice: true,
      onlineStockQty: true,
      isSellOnline: true,
      status: true,
    },
  })
}

export async function findVenueProductsByVenueAndProductIds(
  venueId: number,
  productIds: number[],
  db: DbClient = prisma,
) {
  return db.venueProduct.findMany({
    where: {
      venueId,
      productId: { in: productIds },
    },
    select: {
      id: true,
      venueId: true,
      productId: true,
      venueStockQty: true,
      rentalStockQty: true,
      venueSalePrice: true,
      rentalPricePerSlot: true,
      isAvailable: true,
    },
  })
}

export async function createOrderWithItems(
  data: {
    orderCode: string
    userId: number
    shopId: number
    venueId: number | null
    bookingId: number | null
    channel: OrderChannel
    voucherCode: string | null
    fulfillmentType: FulfillmentType
    shippingDistrict: string | null
    itemsSubTotal: bigint
    shippingFee: bigint
    voucherDiscount: bigint
    platformCommission: bigint
    finalTotal: bigint
    deliveryInfo?: Prisma.InputJsonValue
    pickupInfo?: Prisma.InputJsonValue
    sessionId: string | null
    utmSource: string | null
    utmMedium: string | null
    utmCampaign: string | null
    customerNote: string | null
    items: Array<{
      productId: number
      itemType: OrderItemType
      productName: string
      unitPrice: bigint
      quantity: number
      rentalSlots: number
    }>
  },
  tx: Prisma.TransactionClient,
) {
  const { items, ...orderFields } = data
  return tx.order.create({
    data: {
      ...orderFields,
      items: {
        create: items,
      },
    },
    include: orderDetailInclude,
  })
}

export async function updateOrderStatus(
  id: number,
  data: {
    status: OrderStatus
    cancelReason?: string | null
  },
  db: DbClient = prisma,
) {
  return db.order.update({
    where: { id },
    data,
    include: orderDetailInclude,
  })
}

export async function lockOrderForUpdateInTx(
  orderId: number,
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ id: number }>>`
    SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE
  `
  return rows.length > 0
}

export async function claimOrderStatusTransition(
  id: number,
  expectedStatuses: OrderStatus[],
  nextStatus: OrderStatus,
  cancelReason: string | null | undefined,
  tx: Prisma.TransactionClient,
  requireUnpaid = false,
  requirePaid = false,
  timestamps?: { deliveredAt?: Date; completedAt?: Date },
): Promise<number> {
  const result = await tx.order.updateMany({
    where: {
      id,
      status: { in: expectedStatuses },
      ...(requireUnpaid ? { paymentStatus: { not: PaymentStatus.PAID } } : {}),
      ...(requirePaid ? { paymentStatus: PaymentStatus.PAID } : {}),
    },
    data: {
      status: nextStatus,
      ...(cancelReason !== undefined ? { cancelReason } : {}),
      ...(timestamps?.deliveredAt !== undefined ? { deliveredAt: timestamps.deliveredAt } : {}),
      ...(timestamps?.completedAt !== undefined ? { completedAt: timestamps.completedAt } : {}),
    },
  })
  return result.count
}

export async function updateOrderPlatformCommissionInTx(
  orderId: number,
  platformCommission: bigint,
  tx: Prisma.TransactionClient,
) {
  return tx.order.update({
    where: { id: orderId },
    data: { platformCommission },
    select: { id: true, platformCommission: true },
  })
}

export async function findDeliveredOrdersReadyToComplete(
  cutoffDate: Date,
  limit: number,
  db: DbClient = prisma,
) {
  return db.order.findMany({
    where: {
      status: OrderStatus.DELIVERED,
      paymentStatus: PaymentStatus.PAID,
      deliveredAt: { lte: cutoffDate },
      items: {
        none: {
          returnRequests: { some: { status: ReturnStatus.PENDING } },
        },
      },
    },
    orderBy: { deliveredAt: 'asc' },
    take: limit,
    select: { id: true, orderCode: true, userId: true, shopId: true },
  })
}

export async function findExpiredUnpaidOrders(
  cutoffDate: Date,
  limit: number,
  db: DbClient = prisma,
) {
  return db.order.findMany({
    where: {
      status: OrderStatus.PENDING,
      paymentStatus: PaymentStatus.PENDING,
      createdAt: { lt: cutoffDate },
    },
    orderBy: { createdAt: 'asc' },
    take: limit,
    select: {
      id: true,
      orderCode: true,
      userId: true,
      shopId: true,
    },
  })
}

export async function claimExpiredUnpaidOrder(
  id: number,
  cutoffDate: Date,
  cancelReason: string,
  tx: Prisma.TransactionClient,
): Promise<number> {
  const result = await tx.order.updateMany({
    where: {
      id,
      status: OrderStatus.PENDING,
      paymentStatus: PaymentStatus.PENDING,
      createdAt: { lt: cutoffDate },
    },
    data: {
      status: OrderStatus.CANCELLED,
      cancelReason,
    },
  })
  return result.count
}

export async function refundOrderToWalletInTx(
  params: {
    orderId: number
    userId: number
    refundAmount: bigint
    reason: string
    ipAddress?: string
    userAgent?: string
  },
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  const marked = await tx.order.updateMany({
    where: {
      id: params.orderId,
      paymentStatus: PaymentStatus.PAID,
    },
    data: {
      paymentStatus: PaymentStatus.REFUNDED,
    },
  })
  if (marked.count !== 1) {
    return false
  }
  if (params.refundAmount <= 0n) {
    return true
  }

  await tx.user.update({
    where: { id: params.userId },
    data: { walletBalance: { increment: params.refundAmount } },
  })
  await tx.paymentTransaction.create({
    data: {
      userId: params.userId,
      orderId: params.orderId,
      transactionType: TransactionType.WALLET_REFUND,
      provider: PaymentProvider.INTERNAL_WALLET,
      providerTransId: `REFUND-ORD-${params.orderId}`,
      amount: params.refundAmount,
      checksumSignature: 'system-internal-refund',
      rawWebhookPayload: JSON.stringify({
        reason: params.reason,
        orderId: params.orderId,
      }),
      status: PaymentStatus.PAID,
    },
  })
  await tx.securityAuditLog.create({
    data: {
      userId: params.userId,
      actionType: SecurityActionType.WALLET_REFUND,
      ipAddress: params.ipAddress ?? '127.0.0.1',
      userAgent: params.userAgent ?? 'system-order-refund',
      targetEntity: 'Order',
      targetId: params.orderId,
      details: `Refunded ${params.refundAmount.toString()}đ to User #${params.userId} wallet (${params.reason})`,
      severity: SeverityLevel.INFO,
    },
  })
  return true
}

export async function findOrderVoucherShopId(
  orderId: number,
  voucherCode: string | null,
  db: DbClient = prisma,
): Promise<number | null> {
  if (!voucherCode) {
    return null
  }
  const redemption = await db.voucherRedemption.findUnique({
    where: { orderId },
    select: {
      voucher: {
        select: { shopId: true },
      },
    },
  })
  if (redemption) {
    return redemption.voucher.shopId ?? null
  }
  const voucher = await db.voucher.findUnique({
    where: { code: voucherCode },
    select: { shopId: true },
  })
  return voucher?.shopId ?? null
}

export async function lockBookingForOrderInTx(
  bookingId: number,
  tx: Prisma.TransactionClient,
): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE`
}

export async function findAttachedPendingOrdersByBooking(
  bookingId: number,
  tx: Prisma.TransactionClient,
) {
  return tx.order.findMany({
    where: {
      bookingId,
      status: OrderStatus.PENDING,
      paymentStatus: PaymentStatus.PENDING,
    },
    select: { id: true },
  })
}
