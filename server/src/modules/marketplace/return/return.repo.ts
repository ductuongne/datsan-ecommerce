import {
  PaymentProvider,
  PaymentStatus,
  Prisma,
  ReturnMediaType,
  ReturnStatus,
  SecurityActionType,
  SeverityLevel,
  TransactionType,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'

type DbClient = Prisma.TransactionClient | typeof prisma

export const returnRequestDetailInclude = {
  media: { orderBy: { id: 'asc' } },
  orderItem: {
    include: {
      product: {
        select: { id: true, name: true, slug: true, thumbnailUrl: true, specs: true },
      },
      order: {
        select: {
          id: true,
          orderCode: true,
          userId: true,
          shopId: true,
          venueId: true,
          fulfillmentType: true,
          itemsSubTotal: true,
          shippingFee: true,
          voucherDiscount: true,
          finalTotal: true,
          paymentStatus: true,
          status: true,
          deliveredAt: true,
          completedAt: true,
          user: { select: { id: true, fullName: true, email: true, phoneNumber: true } },
          shop: {
            select: {
              id: true,
              ownerId: true,
              name: true,
              slug: true,
              commissionRate: true,
            },
          },
        },
      },
    },
  },
} as const satisfies Prisma.ReturnRequestInclude

export interface FindReturnRequestsFilter {
  userId?: number
  shopId?: number
  orderId?: number
  status?: ReturnStatus
  search?: string
}

export async function findShopByOwnerId(ownerId: number, db: DbClient = prisma) {
  return db.shop.findUnique({ where: { ownerId }, select: { id: true, ownerId: true } })
}

export async function findOrderItemWithOrder(orderItemId: number, db: DbClient = prisma) {
  return db.orderItem.findUnique({
    where: { id: orderItemId },
    include: {
      order: {
        select: {
          id: true,
          orderCode: true,
          userId: true,
          shopId: true,
          venueId: true,
          fulfillmentType: true,
          itemsSubTotal: true,
          shippingFee: true,
          voucherDiscount: true,
          finalTotal: true,
          paymentStatus: true,
          status: true,
          deliveredAt: true,
          shop: { select: { id: true, ownerId: true, name: true } },
        },
      },
    },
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

export async function findActiveReturnsByOrderId(orderId: number, db: DbClient = prisma) {
  return db.returnRequest.findMany({
    where: {
      orderItem: { orderId },
      status: { notIn: [ReturnStatus.REJECTED, ReturnStatus.CANCELLED] },
    },
    select: {
      id: true,
      orderItemId: true,
      quantity: true,
      status: true,
      refundAmount: true,
      orderItem: { select: { unitPrice: true } },
    },
  })
}

export async function createReturnRequest(
  data: {
    orderItemId: number
    quantity: number
    reason: string
    description: string
    refundAmount: bigint
    media: Array<{ mediaUrl: string; mediaType: ReturnMediaType }>
  },
  tx: Prisma.TransactionClient,
) {
  return tx.returnRequest.create({
    data: {
      orderItemId: data.orderItemId,
      quantity: data.quantity,
      reason: data.reason,
      description: data.description,
      refundAmount: data.refundAmount,
      status: ReturnStatus.PENDING,
      media: { create: data.media },
    },
    include: returnRequestDetailInclude,
  })
}

export async function findReturnRequestById(id: number, db: DbClient = prisma) {
  return db.returnRequest.findUnique({
    where: { id },
    include: returnRequestDetailInclude,
  })
}

export async function findReturnRequests(
  filter: FindReturnRequestsFilter,
  skip: number,
  take: number,
) {
  const andConditions: Prisma.ReturnRequestWhereInput[] = []
  if (filter.search) {
    andConditions.push({
      OR: [
        { orderItem: { order: { orderCode: { contains: filter.search, mode: 'insensitive' } } } },
        { orderItem: { productName: { contains: filter.search, mode: 'insensitive' } } },
        { orderItem: { order: { user: { fullName: { contains: filter.search, mode: 'insensitive' } } } } },
      ],
    })
  }

  const orderItemWhere: Prisma.OrderItemWhereInput = {
    ...(filter.orderId !== undefined ? { orderId: filter.orderId } : {}),
    order: {
      ...(filter.userId !== undefined ? { userId: filter.userId } : {}),
      ...(filter.shopId !== undefined ? { shopId: filter.shopId } : {}),
    },
  }

  const where: Prisma.ReturnRequestWhereInput = {
    ...(filter.status !== undefined ? { status: filter.status } : {}),
    orderItem: orderItemWhere,
    ...(andConditions.length > 0 ? { AND: andConditions } : {}),
  }

  const [totalItems, items] = await Promise.all([
    prisma.returnRequest.count({ where }),
    prisma.returnRequest.findMany({
      where,
      skip,
      take,
      include: returnRequestDetailInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
  ])

  return { totalItems, items }
}

export async function claimReturnStatusTransitionInTx(
  id: number,
  nextData: {
    status: ReturnStatus
    refundAmount?: bigint
    rejectReason?: string | null
    restock?: boolean
    resolvedAt: Date
  },
  tx: Prisma.TransactionClient,
): Promise<number> {
  const res = await tx.returnRequest.updateMany({
    where: { id, status: ReturnStatus.PENDING },
    data: nextData,
  })
  return res.count
}

export async function creditReturnRefundToWalletInTx(
  params: {
    returnRequestId: number
    orderId: number
    orderCode: string
    userId: number
    refundAmount: bigint
    reason: string
    actorUserId?: number
    actorRole?: string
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
      orderId: params.orderId,
      transactionType: TransactionType.WALLET_REFUND,
      provider: PaymentProvider.INTERNAL_WALLET,
      providerTransId: `REFUND-RET-${params.returnRequestId}`,
      amount: params.refundAmount,
      checksumSignature: 'system-internal-return-refund',
      rawWebhookPayload: JSON.stringify({
        event: 'RETURN_REFUND',
        returnRequestId: params.returnRequestId,
        orderId: params.orderId,
        orderCode: params.orderCode,
        reason: params.reason,
        actorUserId: params.actorUserId ?? null,
        actorRole: params.actorRole ?? null,
      }),
      status: PaymentStatus.PAID,
    },
  })

  const actorTag = params.actorUserId
    ? ` by Actor #${params.actorUserId}${params.actorRole ? ` (${params.actorRole})` : ''}`
    : ''
  await tx.securityAuditLog.create({
    data: {
      userId: params.userId,
      actionType: SecurityActionType.WALLET_REFUND,
      ipAddress: params.ipAddress ?? '127.0.0.1',
      userAgent: params.userAgent ?? 'system-return-refund',
      targetEntity: 'ReturnRequest',
      targetId: params.returnRequestId,
      details: `[RETURN_REFUND] Refunded ${params.refundAmount.toString()}đ to User #${params.userId} wallet for ReturnRequest #${params.returnRequestId} (Order ${params.orderCode})${actorTag}`,
      severity: SeverityLevel.INFO,
    },
  })
}

export async function countPendingReturnsByOrderId(orderId: number, db: DbClient = prisma) {
  return db.returnRequest.count({
    where: {
      orderItem: { orderId },
      status: ReturnStatus.PENDING,
    },
  })
}

export async function findRefundedReturnsByOrderId(orderId: number, db: DbClient = prisma) {
  return db.returnRequest.findMany({
    where: {
      orderItem: { orderId },
      status: ReturnStatus.REFUNDED,
    },
    select: {
      id: true,
      quantity: true,
      refundAmount: true,
      orderItem: { select: { unitPrice: true } },
    },
  })
}

export async function sumRefundedQtyByOrderItemId(orderItemId: number, db: DbClient = prisma) {
  const agg = await db.returnRequest.aggregate({
    where: { orderItemId, status: ReturnStatus.REFUNDED },
    _sum: { quantity: true },
  })
  return agg._sum.quantity ?? 0
}

export async function sumActiveReturnQtyByOrderItemId(
  orderItemId: number,
  db: DbClient = prisma,
) {
  const agg = await db.returnRequest.aggregate({
    where: {
      orderItemId,
      status: { in: [ReturnStatus.PENDING, ReturnStatus.REFUNDED] },
    },
    _sum: { quantity: true },
  })
  return agg._sum.quantity ?? 0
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
