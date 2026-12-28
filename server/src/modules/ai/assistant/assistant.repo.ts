import {
  CourtStatus,
  MatchStatus,
  Prisma,
  ProductStatus,
  SenderType,
  ShopStatus,
  SportType,
  VenueStatus,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { getProvinceQueryAliases } from '@/common/constants/districts'

export async function findRecentChatMessages(
  chatId: number,
  limit: number,
  beforeMessageId?: bigint,
) {
  const rows = await prisma.message.findMany({
    where: {
      chatId,
      senderType: { in: [SenderType.CUSTOMER, SenderType.AI_BOT] },
      ...(beforeMessageId !== undefined ? { id: { lt: beforeMessageId } } : {}),
    },
    orderBy: { id: 'desc' },
    take: limit,
    select: {
      id: true,
      senderType: true,
      content: true,
    },
  })
  return rows.reverse()
}

export async function findRecommendedVenues(params: {
  sportType?: SportType
  province?: string
  district?: string
  maxPricePerHour?: bigint
  sortBy?: 'rating' | 'price_asc'
  limit: number
}) {
  const courtWhere: Prisma.CourtWhereInput = {
    status: CourtStatus.AVAILABLE,
    ...(params.sportType !== undefined ? { sportType: params.sportType } : {}),
    ...(params.maxPricePerHour !== undefined
      ? { basePricePerHour: { lte: params.maxPricePerHour } }
      : {}),
  }

  const venueWhere: Prisma.VenueWhereInput = {
    status: VenueStatus.ACTIVE,
    ...(params.province
      ? {
          province: {
            in: getProvinceQueryAliases(params.province),
            mode: 'insensitive',
          },
        }
      : {}),
    ...(params.district
      ? { district: { contains: params.district, mode: 'insensitive' } }
      : {}),
  }

  const venueSelect = {
    id: true,
    name: true,
    slug: true,
    district: true,
    province: true,
    fullAddress: true,
    averageRating: true,
    reviewCount: true,
    courts: {
      where: courtWhere,
      select: {
        id: true,
        sportType: true,
        basePricePerHour: true,
      },
      orderBy: { basePricePerHour: 'asc' as const },
      take: 3,
    },
  } satisfies Prisma.VenueSelect

  if (params.sortBy === 'price_asc') {
    const cheapestCourts = await prisma.court.findMany({
      where: {
        ...courtWhere,
        venue: venueWhere,
      },
      orderBy: [{ basePricePerHour: 'asc' }, { venue: { averageRating: 'desc' } }],
      take: Math.max(params.limit * 6, 24),
      select: { venueId: true },
    })

    const orderedIds: number[] = []
    const seen = new Set<number>()
    for (const row of cheapestCourts) {
      if (!seen.has(row.venueId)) {
        seen.add(row.venueId)
        orderedIds.push(row.venueId)
        if (orderedIds.length >= params.limit) break
      }
    }
    if (orderedIds.length === 0) return []

    const venues = await prisma.venue.findMany({
      where: { id: { in: orderedIds } },
      select: venueSelect,
    })
    const byId = new Map(venues.map((v) => [v.id, v]))
    return orderedIds
      .map((id) => byId.get(id))
      .filter((v): v is NonNullable<typeof v> => v !== undefined)
  }

  return prisma.venue.findMany({
    where: {
      ...venueWhere,
      courts: { some: courtWhere },
    },
    take: params.limit,
    orderBy: [{ averageRating: 'desc' }, { reviewCount: 'desc' }, { id: 'desc' }],
    select: venueSelect,
  })
}

export async function findRecommendedProducts(params: {
  sportType?: SportType
  keyword?: string
  maxPrice?: bigint
  excludeBeverages?: boolean
  includeRentals?: boolean
  sortBy?: 'rating' | 'price_asc'
  limit: number
}) {
  const tokens = (params.keyword ?? '')
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 2)
    .slice(0, 5)

  const keywordAndClauses: Prisma.ProductWhereInput[] = tokens.map((token) => ({
    OR: [
      { name: { contains: token, mode: 'insensitive' } },
      { brandName: { contains: token, mode: 'insensitive' } },
      { specs: { contains: token, mode: 'insensitive' } },
      { category: { name: { contains: token, mode: 'insensitive' } } },
    ],
  }))

  return prisma.product.findMany({
    where: {
      status: ProductStatus.ACTIVE,
      shop: { status: ShopStatus.ACTIVE },
      ...(params.includeRentals
        ? {
            OR: [
              { isSellOnline: true, onlineStockQty: { gt: 0 } },
              {
                businessType: { in: ['RENTAL_ONLY', 'BOTH'] },
                venueProducts: {
                  some: { isAvailable: true, rentalStockQty: { gt: 0 } },
                },
              },
            ],
          }
        : {
            isSellOnline: true,
            onlineStockQty: { gt: 0 },
          }),
      ...(params.sportType !== undefined ? { sportType: params.sportType } : {}),
      ...(params.maxPrice !== undefined
        ? { salePrice: { lte: params.maxPrice } }
        : {}),
      ...(params.excludeBeverages
        ? { category: { slug: { not: 'nuoc-uong' } } }
        : {}),
      ...(keywordAndClauses.length > 0 ? { AND: keywordAndClauses } : {}),
    },
    take: params.limit,
    orderBy:
      params.sortBy === 'price_asc'
        ? [{ salePrice: 'asc' }, { averageRating: 'desc' }]
        : [{ averageRating: 'desc' }, { reviewCount: 'desc' }, { salePrice: 'asc' }],
    select: {
      id: true,
      name: true,
      slug: true,
      brandName: true,
      sportType: true,
      specs: true,
      salePrice: true,
      thumbnailUrl: true,
      averageRating: true,
      reviewCount: true,
      shop: { select: { id: true, name: true, district: true } },
    },
  })
}

export async function findActivePublicVouchers(
  now: Date,
  limit: number,
  appliesTo?: 'BOOKING' | 'ORDER',
) {
  return prisma.voucher.findMany({
    where: {
      isActive: true,
      ownerUserId: null,
      startDate: { lte: now },
      endDate: { gte: now },
      usedCount: { lt: prisma.voucher.fields.totalUsageLimit },
      ...(appliesTo ? { appliesTo: { in: [appliesTo, 'BOTH'] } } : {}),
    },
    take: limit,
    orderBy: [{ endDate: 'asc' }, { discountValue: 'desc' }],
    select: {
      id: true,
      code: true,
      voucherCategory: true,
      appliesTo: true,
      discountType: true,
      discountValue: true,
      minOrderValue: true,
      maxDiscountAmt: true,
      totalUsageLimit: true,
      usedCount: true,
      endDate: true,
    },
  })
}

export async function findOpenPublicMatches(params: {
  sportType?: SportType
  province?: string
  district?: string
  now: Date
  limit: number
}) {
  return prisma.teamMatch.findMany({
    where: {
      isPublic: true,
      status: MatchStatus.WAITING_OPPONENT,
      matchDeadline: { gt: params.now },
      ...(params.sportType !== undefined ? { sportType: params.sportType } : {}),
      ...(params.province
        ? {
            province: {
              in: getProvinceQueryAliases(params.province),
              mode: 'insensitive',
            },
          }
        : {}),
      ...(params.district
        ? { district: { contains: params.district, mode: 'insensitive' } }
        : {}),
    },
    take: params.limit,
    orderBy: { matchDeadline: 'asc' },
    select: {
      id: true,
      hostTeamName: true,
      sportType: true,
      skillLevel: true,
      province: true,
      district: true,
      matchDate: true,
      preferredStartTime: true,
      preferredEndTime: true,
      hostSlots: true,
      targetSlots: true,
      currentSlots: true,
      inviteCode: true,
      matchDeadline: true,
      booking: {
        select: {
          bookingDate: true,
          startTime: true,
          endTime: true,
          district: true,
          finalAmount: true,
          court: {
            select: {
              name: true,
              venue: { select: { id: true, name: true, slug: true } },
            },
          },
        },
      },
    },
  })
}