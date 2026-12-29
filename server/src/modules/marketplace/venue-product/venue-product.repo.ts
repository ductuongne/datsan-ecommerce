import {
  FulfillmentType,
  OrderStatus,
  Prisma,
  ProductBusinessType,
  ProductStatus,
  ShopStatus,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'

type DbClient = Prisma.TransactionClient | typeof prisma

const venueProductDetailInclude = {
  venue: {
    select: {
      id: true,
      ownerId: true,
      name: true,
      slug: true,
      district: true,
      status: true,
    },
  },
  product: {
    select: {
      id: true,
      shopId: true,
      name: true,
      slug: true,
      brandName: true,
      specs: true,
      businessType: true,
      salePrice: true,
      thumbnailUrl: true,
      status: true,
      shop: {
        select: { id: true, ownerId: true, name: true, status: true },
      },
      category: {
        select: { id: true, name: true, slug: true },
      },
    },
  },
} as const satisfies Prisma.VenueProductInclude

export interface FindVenueProductsFilter {
  venueId: number
  businessType?: ProductBusinessType
  onlyAvailablePublic: boolean
  search?: string
}

export async function findVenueById(venueId: number, db: DbClient = prisma) {
  return db.venue.findUnique({
    where: { id: venueId },
    select: { id: true, ownerId: true, name: true, status: true },
  })
}

export async function findProductWithShopById(productId: number, db: DbClient = prisma) {
  return db.product.findUnique({
    where: { id: productId },
    select: {
      id: true,
      shopId: true,
      name: true,
      businessType: true,
      salePrice: true,
      status: true,
      shop: {
        select: { id: true, ownerId: true, status: true },
      },
    },
  })
}

export async function findVenueProducts(
  filter: FindVenueProductsFilter,
  skip: number,
  take: number,
) {
  const productFilter: Prisma.ProductWhereInput = {
    ...(filter.onlyAvailablePublic
      ? { status: ProductStatus.ACTIVE, shop: { status: ShopStatus.ACTIVE } }
      : {}),
    ...(filter.businessType !== undefined ? { businessType: filter.businessType } : {}),
    ...(filter.search
      ? {
          OR: [
            { name: { contains: filter.search, mode: 'insensitive' } },
            { brandName: { contains: filter.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  }

  const where: Prisma.VenueProductWhereInput = {
    venueId: filter.venueId,
    ...(filter.onlyAvailablePublic ? { isAvailable: true } : {}),
    ...(Object.keys(productFilter).length > 0 ? { product: productFilter } : {}),
  }

  const [totalItems, items] = await Promise.all([
    prisma.venueProduct.count({ where }),
    prisma.venueProduct.findMany({
      where,
      skip,
      take,
      include: venueProductDetailInclude,
      orderBy: [{ isAvailable: 'desc' }, { id: 'desc' }],
    }),
  ])

  return { totalItems, items }
}

export async function findVenueProductById(id: number, db: DbClient = prisma) {
  return db.venueProduct.findUnique({
    where: { id },
    include: venueProductDetailInclude,
  })
}

export async function findVenueProductByKey(
  venueId: number,
  productId: number,
  db: DbClient = prisma,
) {
  return db.venueProduct.findUnique({
    where: { venueId_productId: { venueId, productId } },
    include: venueProductDetailInclude,
  })
}

export async function createVenueProduct(data: {
  venueId: number
  productId: number
  venueStockQty: number
  rentalStockQty: number
  venueSalePrice: bigint | null
  rentalPricePerSlot: bigint | null
  isAvailable: boolean
}) {
  return prisma.venueProduct.create({
    data,
    include: venueProductDetailInclude,
  })
}

export async function updateVenueProduct(
  id: number,
  data: Prisma.VenueProductUpdateInput,
) {
  return prisma.venueProduct.update({
    where: { id },
    data,
    include: venueProductDetailInclude,
  })
}

export async function lockVenueProductForUpdate(
  id: number,
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ id: number }>>`
    SELECT "id" FROM "VenueProduct" WHERE "id" = ${id} FOR UPDATE
  `
  return rows.length > 0
}

export async function countActiveVenueOrdersForProduct(
  venueId: number,
  productId: number,
  db: DbClient = prisma,
): Promise<number> {
  return db.order.count({
    where: {
      venueId,
      fulfillmentType: FulfillmentType.PICKUP_AT_VENUE,
      status: {
        in: [
          OrderStatus.PENDING,
          OrderStatus.CONFIRMED,
          OrderStatus.PREPARING,
          OrderStatus.SHIPPING,
          OrderStatus.DELIVERED,
        ],
      },
      items: {
        some: { productId },
      },
    },
  })
}

export async function deleteVenueProduct(id: number, db: DbClient = prisma) {
  return db.venueProduct.delete({
    where: { id },
  })
}

export async function decrementVenueSaleStockAtomic(
  venueId: number,
  productId: number,
  quantity: number,
  tx: Prisma.TransactionClient,
): Promise<number> {
  const result = await tx.venueProduct.updateMany({
    where: {
      venueId,
      productId,
      isAvailable: true,
      venueStockQty: { gte: quantity },
    },
    data: {
      venueStockQty: { decrement: quantity },
    },
  })
  return result.count
}

export async function incrementVenueSaleStock(
  venueId: number,
  productId: number,
  quantity: number,
  tx: Prisma.TransactionClient,
) {
  return tx.venueProduct.updateMany({
    where: { venueId, productId },
    data: {
      venueStockQty: { increment: quantity },
    },
  })
}

export async function decrementRentalStockAtomic(
  venueId: number,
  productId: number,
  quantity: number,
  tx: Prisma.TransactionClient,
): Promise<number> {
  const result = await tx.venueProduct.updateMany({
    where: {
      venueId,
      productId,
      isAvailable: true,
      rentalStockQty: { gte: quantity },
    },
    data: {
      rentalStockQty: { decrement: quantity },
    },
  })
  return result.count
}

export async function incrementRentalStock(
  venueId: number,
  productId: number,
  quantity: number,
  tx: Prisma.TransactionClient,
) {
  return tx.venueProduct.updateMany({
    where: { venueId, productId },
    data: {
      rentalStockQty: { increment: quantity },
    },
  })
}
