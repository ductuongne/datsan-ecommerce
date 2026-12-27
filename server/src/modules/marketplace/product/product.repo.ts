import {
  Prisma,
  ProductBusinessType,
  ProductStatus,
  ShopStatus,
  SportType,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'

type DbClient = Prisma.TransactionClient | typeof prisma

const productDetailInclude = {
  shop: {
    select: {
      id: true,
      ownerId: true,
      name: true,
      slug: true,
      district: true,
      province: true,
      allowDelivery: true,
      status: true,
    },
  },
  category: {
    select: {
      id: true,
      name: true,
      slug: true,
    },
  },
  _count: {
    select: {
      orderItems: true,
      venueProducts: true,
    },
  },
} as const satisfies Prisma.ProductInclude

export interface FindProductsFilter {
  shopId?: number
  categoryId?: number
  sportType?: SportType
  businessType?: ProductBusinessType
  status?: ProductStatus
  brandName?: string
  minPrice?: bigint
  maxPrice?: bigint
  onlyMarketplaceEligible?: boolean
  search?: string
  sortBy: 'newest' | 'price_asc' | 'price_desc' | 'rating_desc'
}

function buildOrderBy(
  sortBy: FindProductsFilter['sortBy'],
): Prisma.ProductOrderByWithRelationInput[] {
  if (sortBy === 'price_asc') {
    return [{ salePrice: 'asc' }, { id: 'desc' }]
  }
  if (sortBy === 'price_desc') {
    return [{ salePrice: 'desc' }, { id: 'desc' }]
  }
  if (sortBy === 'rating_desc') {
    return [{ averageRating: 'desc' }, { reviewCount: 'desc' }, { id: 'desc' }]
  }
  return [{ createdAt: 'desc' }, { id: 'desc' }]
}

async function resolveCategoryDescendantIds(
  categoryId: number,
): Promise<number[]> {
  const rows = await prisma.$queryRaw<Array<{ id: number }>>`
    WITH RECURSIVE cat_tree AS (
      SELECT "id" FROM "Category" WHERE "id" = ${categoryId}
      UNION ALL
      SELECT c."id"
      FROM "Category" c
      INNER JOIN cat_tree ct ON c."parentId" = ct."id"
    )
    SELECT "id" FROM cat_tree
  `
  return rows.length > 0 ? rows.map((r) => r.id) : [categoryId]
}

export async function findProducts(
  filter: FindProductsFilter,
  skip: number,
  take: number,
) {
  const categoryIds =
    filter.categoryId !== undefined
      ? await resolveCategoryDescendantIds(filter.categoryId)
      : undefined

  const salePriceFilter: Prisma.BigIntFilter | undefined =
    filter.minPrice !== undefined || filter.maxPrice !== undefined
      ? {
          ...(filter.minPrice !== undefined ? { gte: filter.minPrice } : {}),
          ...(filter.maxPrice !== undefined ? { lte: filter.maxPrice } : {}),
        }
      : undefined

  const where: Prisma.ProductWhereInput = {
    ...(filter.shopId !== undefined ? { shopId: filter.shopId } : {}),
    ...(categoryIds !== undefined ? { categoryId: { in: categoryIds } } : {}),
    ...(filter.sportType !== undefined ? { sportType: filter.sportType } : {}),
    ...(filter.businessType !== undefined ? { businessType: filter.businessType } : {}),
    ...(filter.status !== undefined ? { status: filter.status } : {}),
    ...(filter.brandName
      ? { brandName: { equals: filter.brandName, mode: 'insensitive' } }
      : {}),
    ...(salePriceFilter ? { salePrice: salePriceFilter } : {}),
    ...(filter.onlyMarketplaceEligible
      ? {
          status: ProductStatus.ACTIVE,
          shop: { status: ShopStatus.ACTIVE },
          ...(filter.businessType === ProductBusinessType.RENTAL_ONLY
            ? {}
            : filter.businessType === undefined
              ? {
                  AND: [
                    {
                      OR: [
                        { isSellOnline: true },
                        { businessType: ProductBusinessType.RENTAL_ONLY },
                      ],
                    },
                  ],
                }
              : { isSellOnline: true }),
        }
      : {}),
    ...(filter.search
      ? {
          OR: [
            { name: { contains: filter.search, mode: 'insensitive' } },
            { brandName: { contains: filter.search, mode: 'insensitive' } },
            { specs: { contains: filter.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  }

  const [totalItems, items] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      skip,
      take,
      include: productDetailInclude,
      orderBy: buildOrderBy(filter.sortBy),
    }),
  ])

  return { totalItems, items }
}

export async function findProductById(id: number, db: DbClient = prisma) {
  return db.product.findUnique({
    where: { id },
    include: productDetailInclude,
  })
}

export async function findProductBySlug(slug: string, db: DbClient = prisma) {
  return db.product.findUnique({
    where: { slug },
    include: productDetailInclude,
  })
}

export async function findProductSlugOwner(slug: string, db: DbClient = prisma) {
  return db.product.findUnique({
    where: { slug },
    select: { id: true, slug: true },
  })
}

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

export async function findCategoryById(categoryId: number, db: DbClient = prisma) {
  return db.category.findUnique({
    where: { id: categoryId },
    select: { id: true, isVisible: true },
  })
}

export async function createProduct(data: {
  shopId: number
  categoryId: number
  brandName: string
  sportType: SportType | null
  name: string
  slug: string
  specs: string | null
  businessType: ProductBusinessType
  salePrice: bigint
  onlineStockQty: number
  isSellOnline: boolean
  description: string
  thumbnailUrl: string
  imageUrls: Prisma.InputJsonValue
  seoMetadata: Prisma.InputJsonValue
  status: ProductStatus
}) {
  return prisma.product.create({
    data,
    include: productDetailInclude,
  })
}

export async function updateProduct(id: number, data: Prisma.ProductUpdateInput) {
  return prisma.product.update({
    where: { id },
    data,
    include: productDetailInclude,
  })
}

export async function findVenueProductStockSummary(productId: number) {
  return prisma.venueProduct.aggregate({
    where: { productId },
    _sum: {
      venueStockQty: true,
      rentalStockQty: true,
    },
  })
}

export async function countVenueProductsInheritingBasePrice(
  productId: number,
): Promise<number> {
  return prisma.venueProduct.count({
    where: {
      productId,
      venueStockQty: { gt: 0 },
      venueSalePrice: null,
    },
  })
}

export async function deleteProduct(id: number) {
  return prisma.product.delete({
    where: { id },
  })
}

export async function decrementOnlineStockAtomic(
  productId: number,
  quantity: number,
  tx: Prisma.TransactionClient,
): Promise<number> {
  const result = await tx.product.updateMany({
    where: {
      id: productId,
      isSellOnline: true,
      status: ProductStatus.ACTIVE,
      onlineStockQty: { gte: quantity },
    },
    data: {
      onlineStockQty: { decrement: quantity },
    },
  })
  return result.count
}

export async function incrementOnlineStock(
  productId: number,
  quantity: number,
  tx: Prisma.TransactionClient,
) {
  return tx.product.update({
    where: { id: productId },
    data: {
      onlineStockQty: { increment: quantity },
    },
    select: { id: true, onlineStockQty: true },
  })
}
