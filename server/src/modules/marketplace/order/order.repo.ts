import {
  FulfillmentType,
  OrderChannel,
  OrderItemType,
  OrderStatus,
  PaymentStatus,
  Prisma,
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
  search?: string
}

export async function findOrders(
  filter: FindOrdersFilter,
  skip: number,
  take: number,
) {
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
    ...(filter.search
      ? { orderCode: { contains: filter.search, mode: 'insensitive' } }
      : {}),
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
      status: true,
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

export async function claimOrderStatusTransition(
  id: number,
  expectedStatuses: OrderStatus[],
  nextStatus: OrderStatus,
  cancelReason: string | null | undefined,
  tx: Prisma.TransactionClient,
  requireUnpaid = false,
): Promise<number> {
  const result = await tx.order.updateMany({
    where: {
      id,
      status: { in: expectedStatuses },
      ...(requireUnpaid ? { paymentStatus: { not: PaymentStatus.PAID } } : {}),
    },
    data: {
      status: nextStatus,
      ...(cancelReason !== undefined ? { cancelReason } : {}),
    },
  })
  return result.count
}
