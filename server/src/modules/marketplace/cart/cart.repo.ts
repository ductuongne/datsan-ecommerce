import { Prisma, UserStatus } from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'

type DbClient = Prisma.TransactionClient | typeof prisma

export async function findCartByUserId(userId: number, db: DbClient = prisma) {
  return db.cart.findUnique({
    where: { userId },
  })
}

export async function findCartBySessionId(sessionId: string, db: DbClient = prisma) {
  return db.cart.findUnique({
    where: { sessionId },
  })
}

export async function createCart(
  data: {
    userId?: number
    sessionId?: string
    items?: Prisma.InputJsonValue
  },
  db: DbClient = prisma,
) {
  if (data.userId !== undefined) {
    return db.cart.upsert({
      where: { userId: data.userId },
      create: {
        userId: data.userId,
        items: data.items ?? [],
      },
      update: {},
    })
  }

  if (data.sessionId !== undefined) {
    return db.cart.upsert({
      where: { sessionId: data.sessionId },
      create: {
        sessionId: data.sessionId,
        items: data.items ?? [],
      },
      update: {},
    })
  }

  return db.cart.create({
    data: {
      items: data.items ?? [],
    },
  })
}

export async function lockAndRefreshCart(
  cartId: number,
  tx: Prisma.TransactionClient,
) {
  await tx.$queryRaw`SELECT "id" FROM "Cart" WHERE "id" = ${cartId} FOR UPDATE`
  return tx.cart.findUnique({
    where: { id: cartId },
  })
}

export async function updateCartItems(
  cartId: number,
  items: Prisma.InputJsonValue,
  resetAbandonedReminder = true,
  db: DbClient = prisma,
) {
  return db.cart.update({
    where: { id: cartId },
    data: {
      items,
      ...(resetAbandonedReminder ? { abandonedReminderSentAt: null } : {}),
    },
  })
}

export async function deleteCartById(cartId: number, db: DbClient = prisma) {
  return db.cart.deleteMany({
    where: { id: cartId },
  })
}

export async function findProductForCartById(productId: number, db: DbClient = prisma) {
  return db.product.findUnique({
    where: { id: productId },
    select: {
      id: true,
      shopId: true,
      name: true,
      slug: true,
      brandName: true,
      specs: true,
      businessType: true,
      salePrice: true,
      onlineStockQty: true,
      isSellOnline: true,
      thumbnailUrl: true,
      status: true,
      shop: {
        select: {
          id: true,
          name: true,
          slug: true,
          allowDelivery: true,
          status: true,
        },
      },
    },
  })
}

export async function findProductsForCartByIds(
  productIds: number[],
  db: DbClient = prisma,
) {
  if (productIds.length === 0) {
    return []
  }

  return db.product.findMany({
    where: { id: { in: productIds } },
    select: {
      id: true,
      shopId: true,
      name: true,
      slug: true,
      brandName: true,
      specs: true,
      businessType: true,
      salePrice: true,
      onlineStockQty: true,
      isSellOnline: true,
      thumbnailUrl: true,
      status: true,
      shop: {
        select: {
          id: true,
          name: true,
          slug: true,
          allowDelivery: true,
          status: true,
        },
      },
    },
  })
}

export async function findVenueProductForCart(
  venueId: number,
  productId: number,
  db: DbClient = prisma,
) {
  return db.venueProduct.findUnique({
    where: { venueId_productId: { venueId, productId } },
    select: {
      id: true,
      venueId: true,
      productId: true,
      venueStockQty: true,
      rentalStockQty: true,
      venueSalePrice: true,
      rentalPricePerSlot: true,
      isAvailable: true,
      venue: {
        select: { id: true, name: true, slug: true, district: true, status: true },
      },
    },
  })
}

export async function findVenueProductsForCartKeys(
  keys: Array<{ venueId: number; productId: number }>,
  db: DbClient = prisma,
) {
  if (keys.length === 0) {
    return []
  }

  return db.venueProduct.findMany({
    where: {
      OR: keys.map((k) => ({ venueId: k.venueId, productId: k.productId })),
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
      venue: {
        select: { id: true, name: true, slug: true, district: true, status: true },
      },
    },
  })
}

export async function findAbandonedCartsBefore(cutoffDate: Date, take = 100) {
  return prisma.cart.findMany({
    where: {
      userId: { not: null },
      abandonedReminderSentAt: null,
      updatedAt: { lte: cutoffDate },
      NOT: {
        items: { equals: [] },
      },
      user: {
        status: UserStatus.ACTIVE,
      },
    },
    take,
    orderBy: { updatedAt: 'asc' },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          fullName: true,
          privacyPreferences: true,
        },
      },
    },
  })
}

export async function markAbandonedReminderSent(cartId: number, sentAt: Date) {
  return prisma.cart.update({
    where: { id: cartId },
    data: { abandonedReminderSentAt: sentAt },
    select: { id: true, abandonedReminderSentAt: true },
  })
}

export async function claimAbandonedReminder(
  cartId: number,
  cutoffDate: Date,
  sentAt: Date,
): Promise<number> {
  const updated = await prisma.$executeRaw`
    UPDATE "Cart"
    SET "abandonedReminderSentAt" = ${sentAt}
    WHERE "id" = ${cartId}
      AND "abandonedReminderSentAt" IS NULL
      AND "updatedAt" <= ${cutoffDate}
      AND "items"::text <> '[]'
  `
  return Number(updated)
}

export async function revertAbandonedReminderClaim(
  cartId: number,
  claimedAt: Date,
): Promise<void> {
  await prisma.$executeRaw`
    UPDATE "Cart"
    SET "abandonedReminderSentAt" = NULL
    WHERE "id" = ${cartId}
      AND "abandonedReminderSentAt" = ${claimedAt}
  `
}

export async function deleteStaleGuestCartsBefore(
  cutoffDate: Date,
): Promise<number> {
  const result = await prisma.cart.deleteMany({
    where: {
      userId: null,
      updatedAt: { lt: cutoffDate },
    },
  })
  return result.count
}
