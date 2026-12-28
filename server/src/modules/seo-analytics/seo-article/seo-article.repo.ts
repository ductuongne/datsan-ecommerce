import {
  ArticleStatus,
  CourtStatus,
  Prisma,
  ProductStatus,
  ShopStatus,
  SportType,
  VenueStatus,
  VoucherAppliesTo,
  VoucherCategory,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { getProvinceQueryAliases } from '@/common/constants/districts'

const authorSelect = {
  id: true,
  fullName: true,
  avatarUrl: true,
} as const

const articleListSelect = {
  id: true,
  authorId: true,
  targetDistrict: true,
  sportType: true,
  title: true,
  slug: true,
  thumbnailUrl: true,
  seoMetadata: true,
  viewCount: true,
  status: true,
  publishedAt: true,
  author: { select: authorSelect },
} as const satisfies Prisma.SeoArticleSelect

const articleDetailInclude = {
  author: { select: authorSelect },
} as const satisfies Prisma.SeoArticleInclude

export interface FindArticlesFilter {
  targetDistrict?: string
  sportType?: SportType
  status?: ArticleStatus
  search?: string
}

export async function findArticles(
  filter: FindArticlesFilter,
  skip: number,
  take: number,
) {
  const where: Prisma.SeoArticleWhereInput = {
    ...(filter.targetDistrict
      ? { targetDistrict: { equals: filter.targetDistrict, mode: 'insensitive' } }
      : {}),
    ...(filter.sportType !== undefined ? { sportType: filter.sportType } : {}),
    ...(filter.status !== undefined ? { status: filter.status } : {}),
    ...(filter.search
      ? {
          OR: [
            { title: { contains: filter.search, mode: 'insensitive' } },
            { targetDistrict: { contains: filter.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  }

  const [totalItems, items] = await Promise.all([
    prisma.seoArticle.count({ where }),
    prisma.seoArticle.findMany({
      where,
      skip,
      take,
      select: articleListSelect,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
    }),
  ])

  return { totalItems, items }
}

export async function findPublishedSitemapEntries() {
  return prisma.seoArticle.findMany({
    where: { status: ArticleStatus.PUBLISHED },
    select: {
      slug: true,
      targetDistrict: true,
      sportType: true,
      publishedAt: true,
    },
    orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
  })
}

export async function findArticleById(id: number) {
  return prisma.seoArticle.findUnique({
    where: { id },
    include: articleDetailInclude,
  })
}

export async function findArticleBySlug(slug: string) {
  return prisma.seoArticle.findUnique({
    where: { slug },
    include: articleDetailInclude,
  })
}

export async function findArticleSlugOwner(slug: string) {
  return prisma.seoArticle.findUnique({
    where: { slug },
    select: { id: true, slug: true },
  })
}

export async function incrementViewCount(id: number) {
  return prisma.seoArticle.update({
    where: { id },
    data: { viewCount: { increment: 1 } },
    select: { id: true, viewCount: true },
  })
}

export async function createArticle(data: {
  authorId: number
  targetDistrict: string
  sportType: SportType | null
  title: string
  slug: string
  content: string
  thumbnailUrl: string
  seoMetadata: Prisma.InputJsonValue
  status: ArticleStatus
  publishedAt: Date | null
}) {
  return prisma.seoArticle.create({
    data,
    include: articleDetailInclude,
  })
}

export async function updateArticle(
  id: number,
  data: Prisma.SeoArticleUpdateInput,
) {
  return prisma.seoArticle.update({
    where: { id },
    data,
    include: articleDetailInclude,
  })
}

export async function deleteArticle(id: number) {
  return prisma.seoArticle.delete({
    where: { id },
  })
}

export async function findFullSitemapSources() {
  const [articles, venues, shops, products] = await Promise.all([
    prisma.seoArticle.findMany({
      where: { status: ArticleStatus.PUBLISHED },
      select: { slug: true, targetDistrict: true, sportType: true, publishedAt: true },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.venue.findMany({
      where: { status: VenueStatus.ACTIVE },
      select: {
        slug: true,
        province: true,
        district: true,
        createdAt: true,
        courts: {
          where: { status: CourtStatus.AVAILABLE },
          select: { sportType: true },
        },
      },
      orderBy: { id: 'desc' },
    }),
    prisma.shop.findMany({
      where: { status: ShopStatus.ACTIVE },
      select: { slug: true, createdAt: true },
      orderBy: { id: 'desc' },
    }),
    prisma.product.findMany({
      where: {
        status: ProductStatus.ACTIVE,
        isSellOnline: true,
        shop: { status: ShopStatus.ACTIVE },
      },
      select: { slug: true, createdAt: true },
      orderBy: { id: 'desc' },
    }),
  ])
  return { articles, venues, shops, products }
}

export async function findLandingPageSources(params: {
  province?: string
  district?: string
  sportType?: SportType
  now: Date
  limit: number
}) {
  const courtWhere: Prisma.CourtWhereInput = {
    status: CourtStatus.AVAILABLE,
    ...(params.sportType !== undefined ? { sportType: params.sportType } : {}),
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
    ...(params.district ? { district: { equals: params.district, mode: 'insensitive' } } : {}),
    courts: { some: courtWhere },
  }

  const [totalVenues, venues, offPeakVouchers] = await Promise.all([
    prisma.venue.count({ where: venueWhere }),
    prisma.venue.findMany({
      where: venueWhere,
      take: params.limit,
      orderBy: [{ averageRating: 'desc' }, { reviewCount: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        name: true,
        slug: true,
        province: true,
        district: true,
        fullAddress: true,
        latitude: true,
        longitude: true,
        imageUrls: true,
        averageRating: true,
        reviewCount: true,
        seoMetadata: true,
        courts: {
          where: courtWhere,
          select: { id: true, sportType: true, basePricePerHour: true },
          orderBy: { basePricePerHour: 'asc' },
        },
      },
    }),
    prisma.voucher.findMany({
      where: {
        isActive: true,
        ownerUserId: null,
        startDate: { lte: params.now },
        endDate: { gte: params.now },
        usedCount: { lt: prisma.voucher.fields.totalUsageLimit },
        appliesTo: { in: [VoucherAppliesTo.BOOKING, VoucherAppliesTo.BOTH] },
        voucherCategory: { in: [VoucherCategory.OFF_PEAK, VoucherCategory.GENERAL] },
      },
      take: 5,
      orderBy: [{ voucherCategory: 'asc' }, { discountValue: 'desc' }],
      select: {
        id: true,
        code: true,
        voucherCategory: true,
        discountType: true,
        discountValue: true,
        minOrderValue: true,
        maxDiscountAmt: true,
        applicableStartTime: true,
        applicableEndTime: true,
        endDate: true,
      },
    }),
  ])

  const provinceDistricts =
    !params.district && params.province
      ? Array.from(new Set(venues.map((v) => v.district).filter(Boolean)))
      : []

  const articles =
    !params.district && params.province && provinceDistricts.length === 0
      ? []
      : await prisma.seoArticle.findMany({
          where: {
            status: ArticleStatus.PUBLISHED,
            ...(params.district
              ? { targetDistrict: { equals: params.district, mode: 'insensitive' } }
              : provinceDistricts.length > 0
                ? { targetDistrict: { in: provinceDistricts, mode: 'insensitive' } }
                : {}),
            ...(params.sportType !== undefined ? { sportType: params.sportType } : {}),
          },
          take: 6,
          orderBy: [{ viewCount: 'desc' }, { publishedAt: 'desc' }],
          select: articleListSelect,
        })

  return { totalVenues, venues, articles, offPeakVouchers }
}
