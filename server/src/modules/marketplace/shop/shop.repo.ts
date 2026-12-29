import { Prisma, ProductStatus, ShopStatus, UserRole } from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { getProvinceQueryAliases } from '@/common/constants/districts'

type DbClient = Prisma.TransactionClient | typeof prisma

const shopDetailInclude = {
  owner: {
    select: { id: true, fullName: true, avatarUrl: true },
  },
  _count: {
    select: {
      products: {
        where: { isSellOnline: true, status: ProductStatus.ACTIVE },
      },
    },
  },
} as const satisfies Prisma.ShopInclude

export interface FindShopsFilter {
  province?: string
  district?: string
  allowDelivery?: boolean
  status?: ShopStatus
  onlyMarketplaceEligible?: boolean
  search?: string
}

export interface NearbyShopIdRow {
  id: number
  distanceMeters: number
}

export interface ShopRatingAggRow {
  shopId: number
  averageRating: number
  reviewCount: number
}

export async function findShops(
  filter: FindShopsFilter,
  skip: number,
  take: number,
) {
  const where: Prisma.ShopWhereInput = {
    ...(filter.province
      ? {
          province: {
            in: getProvinceQueryAliases(filter.province),
            mode: 'insensitive',
          },
        }
      : {}),
    ...(filter.district
      ? { district: { equals: filter.district, mode: 'insensitive' } }
      : {}),
    ...(filter.allowDelivery !== undefined
      ? { allowDelivery: filter.allowDelivery }
      : {}),
    ...(filter.status !== undefined ? { status: filter.status } : {}),
    ...(filter.onlyMarketplaceEligible
      ? {
          status: ShopStatus.ACTIVE,
          products: {
            some: {
              isSellOnline: true,
              status: ProductStatus.ACTIVE,
            },
          },
        }
      : {}),
    ...(filter.search
      ? {
          OR: [
            { name: { contains: filter.search, mode: 'insensitive' } },
            { district: { contains: filter.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  }

  const [totalItems, items] = await Promise.all([
    prisma.shop.count({ where }),
    prisma.shop.findMany({
      where,
      skip,
      take,
      include: shopDetailInclude,
      orderBy: { createdAt: 'desc' },
    }),
  ])

  return { totalItems, items }
}

export async function findNearbyShopIds(params: {
  lat: number
  lng: number
  minLat: number
  maxLat: number
  minLng: number
  maxLng: number
  radiusMeters: number
  allowDelivery?: boolean
}): Promise<NearbyShopIdRow[]> {
  const deliveryClause =
    params.allowDelivery !== undefined
      ? Prisma.sql`AND s."allowDelivery" = ${params.allowDelivery}`
      : Prisma.empty

  return prisma.$queryRaw<NearbyShopIdRow[]>`
    SELECT id, meters AS "distanceMeters" FROM (
      SELECT s."id",
        6371000 * 2 * ASIN(SQRT(LEAST(1.0::float8,
          POWER(SIN(RADIANS(s."latitude"::float8 - ${params.lat}::float8) / 2), 2) +
          COS(RADIANS(${params.lat}::float8)) * COS(RADIANS(s."latitude"::float8)) *
          POWER(SIN(RADIANS(s."longitude"::float8 - ${params.lng}::float8) / 2), 2)
        ))) AS meters
      FROM "Shop" s
      WHERE s."status" = 'ACTIVE'
        AND s."latitude" BETWEEN ${params.minLat}::numeric AND ${params.maxLat}::numeric
        AND s."longitude" BETWEEN ${params.minLng}::numeric AND ${params.maxLng}::numeric
        ${deliveryClause}
        AND EXISTS (
          SELECT 1 FROM "Product" p
          WHERE p."shopId" = s."id"
            AND p."isSellOnline" = true
            AND p."status" = 'ACTIVE'
        )
    ) t
    WHERE meters <= ${params.radiusMeters}::float8
    ORDER BY meters ASC
  `
}

export async function findShopsByIds(ids: number[]) {
  if (ids.length === 0) {
    return []
  }
  return prisma.shop.findMany({
    where: { id: { in: ids } },
    include: shopDetailInclude,
  })
}

export async function findShopRatingsByShopIds(
  shopIds: number[],
): Promise<ShopRatingAggRow[]> {
  if (shopIds.length === 0) {
    return []
  }

  return prisma.$queryRaw<ShopRatingAggRow[]>`
    SELECT p."shopId" AS "shopId",
           COALESCE(ROUND(AVG(r."rating")::numeric, 2), 0)::float8 AS "averageRating",
           COUNT(r."id")::int AS "reviewCount"
    FROM "Review" r
    JOIN "Product" p ON p."id" = r."productId"
    WHERE r."isHidden" = false
      AND p."shopId" IN (${Prisma.join(shopIds)})
    GROUP BY p."shopId"
  `
}

export async function findShopById(id: number, db: DbClient = prisma) {
  return db.shop.findUnique({
    where: { id },
    include: shopDetailInclude,
  })
}

export async function findShopBySlug(slug: string, db: DbClient = prisma) {
  return db.shop.findUnique({
    where: { slug },
    include: shopDetailInclude,
  })
}

export async function findShopSlugOwner(slug: string, db: DbClient = prisma) {
  return db.shop.findUnique({
    where: { slug },
    select: { id: true, slug: true },
  })
}

export async function findShopByOwnerId(ownerId: number, db: DbClient = prisma) {
  return db.shop.findUnique({
    where: { ownerId },
    include: shopDetailInclude,
  })
}

export async function createShop(
  data: {
    ownerId: number
    name: string
    slug: string
    commissionRate: number
    allowDelivery: boolean
    phoneNumber: string
    province: string
    district: string
    fullAddress: string
    latitude: number
    longitude: number
    openTime: Date
    closeTime: Date
    logoUrl: string
    seoMetadata: Prisma.InputJsonValue
    status: ShopStatus
  },
  db: DbClient = prisma,
) {
  return db.shop.create({
    data,
    include: shopDetailInclude,
  })
}

export async function updateShop(
  id: number,
  data: Prisma.ShopUpdateInput,
  db: DbClient = prisma,
) {
  return db.shop.update({
    where: { id },
    data,
    include: shopDetailInclude,
  })
}

export async function promoteUserToPartnerInTx(
  userId: number,
  tx: Prisma.TransactionClient,
): Promise<number> {
  const res = await tx.user.updateMany({
    where: { id: userId, role: UserRole.USER },
    data: { role: UserRole.PARTNER, tokenVersion: { increment: 1 } },
  })
  return res.count
}
