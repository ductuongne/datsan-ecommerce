import { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'

type DbClient = Prisma.TransactionClient | typeof prisma

export type ReviewRatingTarget = { venueId: number } | { productId: number }

const reviewDetailInclude = {
  user: {
    select: { id: true, fullName: true, avatarUrl: true },
  },
  venue: {
    select: { id: true, ownerId: true, name: true, slug: true },
  },
  product: {
    select: {
      id: true,
      shopId: true,
      name: true,
      slug: true,
      shop: { select: { id: true, ownerId: true, name: true } },
    },
  },
} as const satisfies Prisma.ReviewInclude

export interface FindReviewsFilter {
  venueId?: number
  productId?: number
  rating?: number
  isHidden?: boolean
  unrepliedOnly?: boolean
}

export async function findReviews(
  filter: FindReviewsFilter,
  skip: number,
  take: number,
) {
  const where: Prisma.ReviewWhereInput = {
    ...(filter.venueId !== undefined ? { venueId: filter.venueId } : {}),
    ...(filter.productId !== undefined ? { productId: filter.productId } : {}),
    ...(filter.rating !== undefined ? { rating: filter.rating } : {}),
    ...(filter.isHidden !== undefined ? { isHidden: filter.isHidden } : {}),
    ...(filter.unrepliedOnly ? { partnerReply: null } : {}),
  }

  const [totalItems, items] = await Promise.all([
    prisma.review.count({ where }),
    prisma.review.findMany({
      where,
      skip,
      take,
      include: reviewDetailInclude,
      orderBy: { createdAt: 'desc' },
    }),
  ])

  return { totalItems, items }
}

export async function findReviewById(id: number, db: DbClient = prisma) {
  return db.review.findUnique({
    where: { id },
    include: reviewDetailInclude,
  })
}

export async function findReviewByBookingId(bookingId: number, db: DbClient = prisma) {
  return db.review.findUnique({
    where: { bookingId },
    select: { id: true },
  })
}

export async function findReviewByOrderItemId(orderItemId: number, db: DbClient = prisma) {
  return db.review.findUnique({
    where: { orderItemId },
    select: { id: true },
  })
}

export async function findBookingForReview(bookingId: number, db: DbClient = prisma) {
  return db.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      userId: true,
      status: true,
      court: {
        select: {
          id: true,
          name: true,
          venueId: true,
          venue: {
            select: { id: true, ownerId: true, name: true },
          },
        },
      },
    },
  })
}

export async function lockOrderForReviewInTx(
  orderId: number,
  tx: Prisma.TransactionClient,
): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`
}

export async function findOrderItemForReview(orderItemId: number, db: DbClient = prisma) {
  return db.orderItem.findUnique({
    where: { id: orderItemId },
    select: {
      id: true,
      productId: true,
      quantity: true,
      order: {
        select: { id: true, userId: true, status: true, shopId: true },
      },
      product: {
        select: {
          id: true,
          shopId: true,
          name: true,
          shop: { select: { id: true, ownerId: true } },
        },
      },
    },
  })
}

export async function createReview(
  data: {
    userId: number
    venueId: number | null
    productId: number | null
    bookingId: number | null
    orderItemId: number | null
    rating: number
    content: string
    courtName: string | null
    mediaUrls: Prisma.InputJsonValue
  },
  db: DbClient = prisma,
) {
  return db.review.create({
    data,
    include: reviewDetailInclude,
  })
}

export async function updatePartnerReply(
  id: number,
  partnerReply: string,
  db: DbClient = prisma,
) {
  return db.review.update({
    where: { id },
    data: { partnerReply },
    include: reviewDetailInclude,
  })
}

export async function updateReviewVisibility(
  id: number,
  isHidden: boolean,
  db: DbClient = prisma,
) {
  return db.review.update({
    where: { id },
    data: { isHidden },
    include: reviewDetailInclude,
  })
}

export async function lockRatingTarget(
  target: ReviewRatingTarget,
  tx: Prisma.TransactionClient,
) {
  if ('venueId' in target) {
    await tx.$queryRaw`SELECT "id" FROM "Venue" WHERE "id" = ${target.venueId} FOR UPDATE`
    return
  }
  await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${target.productId} FOR UPDATE`
}

export async function aggregateVisibleRating(
  target: ReviewRatingTarget,
  db: DbClient = prisma,
) {
  return db.review.aggregate({
    where: {
      ...target,
      isHidden: false,
    },
    _avg: { rating: true },
    _count: { _all: true },
  })
}

export async function getVisibleRatingBreakdown(target: ReviewRatingTarget) {
  return prisma.review.groupBy({
    by: ['rating'],
    where: {
      ...target,
      isHidden: false,
    },
    _count: { _all: true },
  })
}

export async function updateVenueRatingSummary(
  venueId: number,
  averageRating: number,
  reviewCount: number,
  db: DbClient = prisma,
) {
  return db.venue.update({
    where: { id: venueId },
    data: { averageRating, reviewCount },
    select: { id: true, averageRating: true, reviewCount: true },
  })
}

export async function updateProductRatingSummary(
  productId: number,
  averageRating: number,
  reviewCount: number,
  db: DbClient = prisma,
) {
  return db.product.update({
    where: { id: productId },
    data: { averageRating, reviewCount },
    select: { id: true, averageRating: true, reviewCount: true },
  })
}
