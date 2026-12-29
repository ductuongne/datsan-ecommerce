import {
  BookingStatus,
  CourtStatus,
  PaymentMode,
  Prisma,
  ProductStatus,
  ShopStatus,
  SportType,
  UserRole,
  VenueStatus,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { getProvinceQueryAliases } from '@/common/constants/districts'

type DbClient = Prisma.TransactionClient | typeof prisma

const venueSummaryInclude = {
  owner: {
    select: { id: true, fullName: true, avatarUrl: true },
  },
  _count: {
    select: {
      courts: {
        where: { status: CourtStatus.AVAILABLE },
      },
    },
  },
} as const satisfies Prisma.VenueInclude

const venueDetailInclude = {
  owner: {
    select: { id: true, fullName: true, avatarUrl: true },
  },
  courts: {
    where: { status: CourtStatus.AVAILABLE },
    orderBy: [{ sportType: 'asc' }, { id: 'asc' }],
  },
} as const satisfies Prisma.VenueInclude

export interface NearbyVenueIdRow {
  id: number
  distanceMeters: number
}

export async function searchVenues(
  filter: {
    province?: string
    district?: string
    sportType?: SportType
    search?: string
    status?: VenueStatus
    onlyActive?: boolean
  },
  skip: number,
  take: number,
) {
  const where: Prisma.VenueWhereInput = {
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
    ...(filter.sportType
      ? {
          courts: {
            some: {
              sportType: filter.sportType,
              status: CourtStatus.AVAILABLE,
            },
          },
        }
      : {}),
    ...(filter.onlyActive
      ? { status: VenueStatus.ACTIVE }
      : filter.status !== undefined
        ? { status: filter.status }
        : {}),
    ...(filter.search
      ? {
          OR: [
            { name: { contains: filter.search, mode: 'insensitive' } },
            { district: { contains: filter.search, mode: 'insensitive' } },
            { fullAddress: { contains: filter.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  }

  const [totalItems, items] = await Promise.all([
    prisma.venue.count({ where }),
    prisma.venue.findMany({
      where,
      skip,
      take,
      include: venueSummaryInclude,
      orderBy: { createdAt: 'desc' },
    }),
  ])

  return { totalItems, items }
}

export async function searchVenuesNearby(params: {
  lat: number
  lng: number
  minLat: number
  maxLat: number
  minLng: number
  maxLng: number
  radiusMeters: number
  province?: string
  district?: string
  sportType?: SportType
  search?: string
}): Promise<NearbyVenueIdRow[]> {
  const provinceAliases = params.province
    ? getProvinceQueryAliases(params.province).map((p) => p.toLowerCase())
    : []
  const provinceClause =
    provinceAliases.length > 0
      ? Prisma.sql`AND LOWER(v."province") IN (${Prisma.join(provinceAliases)})`
      : Prisma.empty

  const districtClause = params.district
    ? Prisma.sql`AND LOWER(v."district") = LOWER(${params.district})`
    : Prisma.empty

  const sportTypeClause = params.sportType
    ? Prisma.sql`AND EXISTS (
        SELECT 1 FROM "Court" c
        WHERE c."venueId" = v."id"
          AND c."status" = 'AVAILABLE'
          AND c."sportType" = ${params.sportType}::"SportType"
      )`
    : Prisma.empty

  const searchPattern = params.search ? `%${params.search}%` : null
  const searchClause = searchPattern
    ? Prisma.sql`AND (
        v."name" ILIKE ${searchPattern}
        OR v."district" ILIKE ${searchPattern}
        OR v."fullAddress" ILIKE ${searchPattern}
      )`
    : Prisma.empty

  return prisma.$queryRaw<NearbyVenueIdRow[]>`
    SELECT id, meters AS "distanceMeters" FROM (
      SELECT v."id",
        6371000 * 2 * ASIN(SQRT(LEAST(1.0::float8,
          POWER(SIN(RADIANS(v."latitude"::float8 - ${params.lat}::float8) / 2), 2) +
          COS(RADIANS(${params.lat}::float8)) * COS(RADIANS(v."latitude"::float8)) *
          POWER(SIN(RADIANS(v."longitude"::float8 - ${params.lng}::float8) / 2), 2)
        ))) AS meters
      FROM "Venue" v
      WHERE v."status" = 'ACTIVE'
        AND v."latitude" BETWEEN ${params.minLat}::numeric AND ${params.maxLat}::numeric
        AND v."longitude" BETWEEN ${params.minLng}::numeric AND ${params.maxLng}::numeric
        ${provinceClause}
        ${districtClause}
        ${sportTypeClause}
        ${searchClause}
    ) t
    WHERE meters <= ${params.radiusMeters}::float8
    ORDER BY meters ASC
  `
}

export async function findVenuesByIds(ids: number[]) {
  if (ids.length === 0) {
    return []
  }
  return prisma.venue.findMany({
    where: { id: { in: ids } },
    include: venueSummaryInclude,
  })
}

export async function findVenueBySlug(slug: string, db: DbClient = prisma) {
  return db.venue.findUnique({
    where: { slug },
    include: venueDetailInclude,
  })
}

export async function findVenueById(id: number, db: DbClient = prisma) {
  return db.venue.findUnique({
    where: { id },
    include: venueDetailInclude,
  })
}

export async function findVenuesByOwner(
  ownerId: number,
  filter: { status?: VenueStatus },
  skip: number,
  take: number,
) {
  const where: Prisma.VenueWhereInput = {
    ownerId,
    ...(filter.status !== undefined ? { status: filter.status } : {}),
  }

  const [totalItems, items] = await Promise.all([
    prisma.venue.count({ where }),
    prisma.venue.findMany({
      where,
      skip,
      take,
      include: venueSummaryInclude,
      orderBy: { createdAt: 'desc' },
    }),
  ])

  return { totalItems, items }
}

export async function findSlugOwner(slug: string, db: DbClient = prisma) {
  return db.venue.findUnique({
    where: { slug },
    select: { id: true, slug: true },
  })
}

export async function createVenue(
  data: {
    ownerId: number
    name: string
    slug: string
    description: string
    phoneNumber: string
    province: string
    district: string
    fullAddress: string
    latitude: number
    longitude: number
    openTime: Date
    closeTime: Date
    amenities: Prisma.InputJsonValue
    imageUrls: Prisma.InputJsonValue
    commissionRate: number
    seoMetadata: Prisma.InputJsonValue
    status: VenueStatus
  },
  db: DbClient = prisma,
) {
  return db.venue.create({
    data,
    include: venueDetailInclude,
  })
}

export async function updateVenue(
  id: number,
  data: Prisma.VenueUpdateInput,
  db: DbClient = prisma,
) {
  return db.venue.update({
    where: { id },
    data,
    include: venueDetailInclude,
  })
}

export async function updateVenueStatus(
  id: number,
  status: VenueStatus,
  db: DbClient = prisma,
) {
  return db.venue.update({
    where: { id },
    data: { status },
    include: venueDetailInclude,
  })
}

export async function findPendingCounterShopByOwner(
  ownerId: number,
  tx: Prisma.TransactionClient,
  expectedVenueName?: string,
) {
  return tx.shop.findFirst({
    where: {
      ownerId,
      status: ShopStatus.PENDING,
      allowDelivery: false,
      ...(expectedVenueName
        ? { name: `Quầy dịch vụ ${expectedVenueName}`.slice(0, 200) }
        : {}),
    },
    select: { id: true },
  })
}

export async function activateShopInTx(
  shopId: number,
  tx: Prisma.TransactionClient,
) {
  return tx.shop.update({
    where: { id: shopId },
    data: { status: ShopStatus.ACTIVE },
  })
}

export async function renameShopInTx(
  shopId: number,
  name: string,
  tx: Prisma.TransactionClient,
) {
  return tx.shop.update({
    where: { id: shopId },
    data: { name },
  })
}

const activeVenueProductWhere: Prisma.VenueProductWhereInput = {
  isAvailable: true,
  product: {
    status: ProductStatus.ACTIVE,
    shop: { status: ShopStatus.ACTIVE },
  },
}

export interface MapPinCandidatesFilter {
  minLat?: number
  maxLat?: number
  minLng?: number
  maxLng?: number
  province?: string
  district?: string
  sportType?: SportType
  surfaceType?: string
  search?: string
  hasProducts?: boolean
  bookingDate?: Date
  slotStartTime?: Date
  slotEndTime?: Date
  now?: Date
}

export async function findMapMetaCounts(params: {
  province?: string
  sportType?: SportType
}) {
  const provinceFilter: Prisma.VenueWhereInput = params.province
    ? {
        province: {
          in: getProvinceQueryAliases(params.province),
          mode: 'insensitive',
        },
      }
    : {}
  const hasAvailableCourt: Prisma.VenueWhereInput = {
    courts: { some: { status: CourtStatus.AVAILABLE } },
  }
  const sportFilter: Prisma.VenueWhereInput = params.sportType
    ? {
        courts: {
          some: {
            status: CourtStatus.AVAILABLE,
            sportType: params.sportType,
          },
        },
      }
    : hasAvailableCourt

  const [
    totalActiveVenues,
    totalNationwide,
    totalInSelectedProvince,
    provinceGroups,
    distinctVenueSports,
  ] = await Promise.all([
    prisma.venue.count({
      where: { status: VenueStatus.ACTIVE, ...provinceFilter, ...sportFilter },
    }),
    prisma.venue.count({
      where: { status: VenueStatus.ACTIVE, ...sportFilter },
    }),
    prisma.venue.count({
      where: {
        status: VenueStatus.ACTIVE,
        ...provinceFilter,
        ...hasAvailableCourt,
      },
    }),
    prisma.venue.groupBy({
      by: ['province'],
      where: { status: VenueStatus.ACTIVE, ...sportFilter },
      _count: { _all: true },
    }),
    prisma.court.findMany({
      where: {
        status: CourtStatus.AVAILABLE,
        venue: { status: VenueStatus.ACTIVE, ...provinceFilter },
      },
      distinct: ['venueId', 'sportType'],
      select: { sportType: true },
    }),
  ])

  const sportCountMap = new Map<SportType, number>()
  for (const row of distinctVenueSports) {
    sportCountMap.set(row.sportType, (sportCountMap.get(row.sportType) ?? 0) + 1)
  }

  const sportRows = Object.values(SportType).map((sportType) => ({
    sportType,
    count: sportCountMap.get(sportType) ?? 0,
  }))

  return {
    totalActiveVenues,
    totalNationwide,
    totalInSelectedProvince,
    provinceRows: provinceGroups.map((row) => ({
      province: row.province,
      count: row._count._all,
    })),
    sportRows,
  }
}

export async function findMapVenuePinCandidates(
  filter: MapPinCandidatesFilter,
) {
  const effectiveNow = filter.now ?? new Date()
  const availableInSlotFilter: Prisma.CourtWhereInput =
    filter.bookingDate && filter.slotStartTime && filter.slotEndTime
      ? {
          bookings: {
            none: {
              status: { not: BookingStatus.CANCELLED },
              bookingDate: filter.bookingDate,
              startTime: { lt: filter.slotEndTime },
              endTime: { gt: filter.slotStartTime },
              OR: [
                { status: { not: BookingStatus.PENDING_HOLD } },
                { paymentMode: { not: PaymentMode.FULL_PAYMENT } },
                { holdExpiresAt: null },
                { holdExpiresAt: { gte: effectiveNow } },
              ],
            },
          },
        }
      : {}

  const openWindowFilter: Prisma.VenueWhereInput =
    filter.slotStartTime && filter.slotEndTime
      ? {
          openTime: { lte: filter.slotStartTime },
          closeTime: { gte: filter.slotEndTime },
        }
      : {}

  const where: Prisma.VenueWhereInput = {
    status: VenueStatus.ACTIVE,
    ...openWindowFilter,
    ...(filter.minLat !== undefined && filter.maxLat !== undefined
      ? { latitude: { gte: filter.minLat, lte: filter.maxLat } }
      : {}),
    ...(filter.minLng !== undefined && filter.maxLng !== undefined
      ? { longitude: { gte: filter.minLng, lte: filter.maxLng } }
      : {}),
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
    courts: {
      some: {
        status: CourtStatus.AVAILABLE,
        ...(filter.sportType ? { sportType: filter.sportType } : {}),
        ...(filter.surfaceType
          ? {
              OR: [
                {
                  surfaceType: {
                    contains: filter.surfaceType,
                    mode: 'insensitive',
                  },
                },
                {
                  name: {
                    contains: filter.surfaceType,
                    mode: 'insensitive',
                  },
                },
              ],
            }
          : {}),
        ...availableInSlotFilter,
      },
    },
    ...(filter.hasProducts
      ? { venueProducts: { some: activeVenueProductWhere } }
      : {}),
    ...(filter.search
      ? {
          OR: [
            { name: { contains: filter.search, mode: 'insensitive' } },
            { district: { contains: filter.search, mode: 'insensitive' } },
            { province: { contains: filter.search, mode: 'insensitive' } },
            { fullAddress: { contains: filter.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  }

  return prisma.venue.findMany({
    where,
    orderBy: [{ averageRating: 'desc' }, { reviewCount: 'desc' }, { id: 'asc' }],
    select: {
      id: true,
      name: true,
      slug: true,
      latitude: true,
      longitude: true,
      openTime: true,
      closeTime: true,
      amenities: true,
      averageRating: true,
      reviewCount: true,
      _count: {
        select: {
          courts: { where: { status: CourtStatus.AVAILABLE } },
        },
      },
      courts: {
        where: {
          status: CourtStatus.AVAILABLE,
          ...availableInSlotFilter,
        },
        select: {
          name: true,
          surfaceType: true,
          sportType: true,
          basePricePerHour: true,
        },
      },
    },
  })
}

export async function findMapVenuesByIds(ids: number[]) {
  if (ids.length === 0) {
    return []
  }
  return prisma.venue.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      name: true,
      slug: true,
      phoneNumber: true,
      province: true,
      district: true,
      fullAddress: true,
      latitude: true,
      longitude: true,
      openTime: true,
      closeTime: true,
      imageUrls: true,
      averageRating: true,
      reviewCount: true,
      _count: {
        select: {
          venueProducts: { where: activeVenueProductWhere },
        },
      },
    },
  })
}

export async function findMapVenueDetailById(venueId: number) {
  return prisma.venue.findFirst({
    where: {
      id: venueId,
      status: VenueStatus.ACTIVE,
    },
    include: {
      owner: {
        select: { id: true, fullName: true, avatarUrl: true },
      },
      courts: {
        where: { status: CourtStatus.AVAILABLE },
        orderBy: [{ sportType: 'asc' }, { id: 'asc' }],
      },
      venueProducts: {
        where: activeVenueProductWhere,
        orderBy: { id: 'desc' },
        include: {
          product: {
            select: {
              id: true,
              shopId: true,
              brandName: true,
              sportType: true,
              name: true,
              slug: true,
              specs: true,
              businessType: true,
              salePrice: true,
              thumbnailUrl: true,
              averageRating: true,
              reviewCount: true,
              category: {
                select: { id: true, name: true, slug: true, iconUrl: true },
              },
              shop: {
                select: { id: true, name: true, slug: true },
              },
            },
          },
        },
      },
    },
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

export async function lockUserRowInTx(
  userId: number,
  tx: Prisma.TransactionClient,
): Promise<void> {
  await tx.$executeRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR UPDATE`
}

export async function countPendingVenuesByOwnerInTx(
  ownerId: number,
  tx: Prisma.TransactionClient,
): Promise<number> {
  return tx.venue.count({
    where: { ownerId, status: VenueStatus.PENDING },
  })
}
