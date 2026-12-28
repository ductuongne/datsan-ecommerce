import {
  CourtStatus,
  MatchStatus,
  Prisma,
  ProductStatus,
  ShopStatus,
  SportType,
  VenueStatus,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { getProvinceQueryAliases } from '@/common/constants/districts'

export async function findRecommendedVenues(params: {
  sportType?: SportType
  province?: string
  district?: string
  maxPricePerHour?: bigint
  limit: number
}) {
  const courtWhere: Prisma.CourtWhereInput = {
    status: CourtStatus.AVAILABLE,
    ...(params.sportType !== undefined ? { sportType: params.sportType } : {}),
    ...(params.maxPricePerHour !== undefined
      ? { basePricePerHour: { lte: params.maxPricePerHour } }
      : {}),
  }

  return prisma.venue.findMany({
    where: {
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
      courts: { some: courtWhere },
    },
    take: params.limit,
    orderBy: [{ averageRating: 'desc' }, { reviewCount: 'desc' }, { id: 'desc' }],
    select: {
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
        orderBy: { basePricePerHour: 'asc' },
        take: 3,
      },
    },
  })
}

export async function findRecommendedProducts(params: {
  sportType?: SportType
  keyword?: string
  maxPrice?: bigint
  limit: number
}) {
  return prisma.product.findMany({
    where: {
      isSellOnline: true,
      status: ProductStatus.ACTIVE,
      onlineStockQty: { gt: 0 },
      shop: { status: ShopStatus.ACTIVE },
      ...(params.sportType !== undefined ? { sportType: params.sportType } : {}),
      ...(params.maxPrice !== undefined ? { salePrice: { lte: params.maxPrice } } : {}),
      ...(params.keyword
        ? {
            OR: [
              { name: { contains: params.keyword, mode: 'insensitive' } },
              { brandName: { contains: params.keyword, mode: 'insensitive' } },
              { specs: { contains: params.keyword, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    take: params.limit,
    orderBy: [{ averageRating: 'desc' }, { reviewCount: 'desc' }, { salePrice: 'asc' }],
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
      shop: {
        select: { id: true, name: true, district: true },
      },
    },
  })
}

export async function findActivePublicVouchers(now: Date, limit: number) {
  return prisma.voucher.findMany({
    where: {
      isActive: true,
      ownerUserId: null,
      startDate: { lte: now },
      endDate: { gte: now },
      usedCount: { lt: prisma.voucher.fields.totalUsageLimit },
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
