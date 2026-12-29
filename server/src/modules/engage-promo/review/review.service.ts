import type { Request } from 'express'
import {
  BookingStatus,
  OrderStatus,
  Prisma,
  SecurityActionType,
  SeverityLevel,
  UserRole,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  isUniqueConstraintPrismaError,
} from '@/common/errors'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import {
  notifyShopOwner,
  notifyUser,
  notifyVenueOwner,
} from '@/modules/engage-promo/notification/notification.service'
import { sumActiveReturnQtyByOrderItemId } from '@/modules/marketplace/return/return.service'
import * as reviewRepo from './review.repo'
import type { ReviewRatingTarget } from './review.repo'
import type {
  CreateReviewBodyInput,
  ListReviewsQueryInput,
  ReplyReviewBodyInput,
  ReviewSummaryQueryInput,
  ToggleReviewVisibilityBodyInput,
} from './review.schema'

const REVIEWABLE_BOOKING_STATUSES: ReadonlySet<BookingStatus> = new Set([
  BookingStatus.CHECKED_IN,
  BookingStatus.COMPLETED,
])

export interface ReviewActor {
  userId: number
  role: UserRole
}

async function recalculateTargetRatingInTx(
  tx: Prisma.TransactionClient,
  target: ReviewRatingTarget,
): Promise<{ averageRating: number; reviewCount: number }> {
  await reviewRepo.lockRatingTarget(target, tx)
  const agg = await reviewRepo.aggregateVisibleRating(target, tx)
  const reviewCount = agg._count._all
  const averageRating =
    agg._avg.rating !== null && reviewCount > 0
      ? Math.round(agg._avg.rating * 100) / 100
      : 0

  if ('venueId' in target) {
    await reviewRepo.updateVenueRatingSummary(target.venueId, averageRating, reviewCount, tx)
  } else {
    await reviewRepo.updateProductRatingSummary(
      target.productId,
      averageRating,
      reviewCount,
      tx,
    )
  }

  return { averageRating, reviewCount }
}

export async function listReviews(query: ListReviewsQueryInput, actor?: ReviewActor) {
  const isAdmin = actor?.role === UserRole.ADMIN
  if (!isAdmin && query.venueId === undefined && query.productId === undefined) {
    throw new BadRequestError('Vui lòng truyền venueId hoặc productId để xem danh sách đánh giá')
  }

  const effectiveIsHidden = isAdmin
    ? query.isHidden !== undefined
      ? query.isHidden
      : query.includeHidden
        ? undefined
        : false
    : false

  const skip = (query.page - 1) * query.limit
  const { totalItems, items } = await reviewRepo.findReviews(
    {
      venueId: query.venueId,
      productId: query.productId,
      rating: query.rating,
      isHidden: effectiveIsHidden,
      unrepliedOnly: query.unrepliedOnly,
    },
    skip,
    query.limit,
  )

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      totalItems,
    },
  }
}

export async function getRatingSummary(query: ReviewSummaryQueryInput) {
  const target: ReviewRatingTarget =
    query.venueId !== undefined
      ? { venueId: query.venueId }
      : { productId: query.productId! }

  const [agg, breakdown] = await Promise.all([
    reviewRepo.aggregateVisibleRating(target),
    reviewRepo.getVisibleRatingBreakdown(target),
  ])

  const reviewCount = agg._count._all
  const averageRating =
    agg._avg.rating !== null && reviewCount > 0
      ? Math.round(agg._avg.rating * 100) / 100
      : 0

  const distribution: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  }
  for (const row of breakdown) {
    if (row.rating >= 1 && row.rating <= 5) {
      distribution[row.rating as 1 | 2 | 3 | 4 | 5] = row._count._all
    }
  }

  return {
    averageRating,
    reviewCount,
    distribution,
  }
}

export async function getReviewById(id: number, actor?: ReviewActor) {
  const review = await reviewRepo.findReviewById(id)
  if (!review) {
    throw new NotFoundError('Đánh giá không tồn tại')
  }

  const isPrivileged =
    actor?.role === UserRole.ADMIN ||
    (actor !== undefined &&
      (review.userId === actor.userId ||
        review.venue?.ownerId === actor.userId ||
        review.product?.shop.ownerId === actor.userId))

  if (review.isHidden && !isPrivileged) {
    throw new NotFoundError('Đánh giá không tồn tại')
  }

  return review
}

export async function createReview(
  userId: number,
  input: CreateReviewBodyInput,
  req?: Request,
) {
  let abacDeniedInfo: {
    targetEntity: 'Booking' | 'OrderItem'
    targetId: number
    details: string
  } | null = null

  const createdResult = await prisma.$transaction(async (tx) => {
    // 1. Đánh giá cụm sân theo bookingId
    if (input.venueId !== undefined && input.bookingId !== undefined) {
      const [booking, existing] = await Promise.all([
        reviewRepo.findBookingForReview(input.bookingId, tx),
        reviewRepo.findReviewByBookingId(input.bookingId, tx),
      ])
      if (!booking) {
        throw new NotFoundError(`Lịch đặt sân #${input.bookingId} không tồn tại`)
      }
      if (booking.userId !== userId) {
        abacDeniedInfo = {
          targetEntity: 'Booking',
          targetId: input.bookingId,
          details: `User #${userId} attempted to review Booking #${input.bookingId} owned by User #${booking.userId}`,
        }
        return null
      }
      if (booking.court.venue.ownerId === userId) {
        throw new BadRequestError(
          'Chủ cụm sân không thể tự đánh giá cụm sân của chính mình',
        )
      }
      if (booking.court.venueId !== input.venueId) {
        throw new BadRequestError('Lịch đặt sân không thuộc cụm sân bạn đang đánh giá')
      }
      if (!REVIEWABLE_BOOKING_STATUSES.has(booking.status)) {
        throw new BadRequestError(
          'Chỉ có thể đánh giá cụm sân sau khi đã check-in (CHECKED_IN) hoặc hoàn tất (COMPLETED)',
        )
      }

      if (existing) {
        throw new ConflictError('Bạn đã đánh giá cho lịch đặt sân này rồi')
      }

      let review
      try {
        review = await reviewRepo.createReview(
          {
            userId,
            venueId: input.venueId,
            productId: null,
            bookingId: input.bookingId,
            orderItemId: null,
            rating: input.rating,
            content: input.content,
            courtName: booking.court.name,
            mediaUrls: input.mediaUrls as Prisma.InputJsonValue,
          },
          tx,
        )
      } catch (error) {
        if (isUniqueConstraintPrismaError(error)) {
          throw new ConflictError('Bạn đã đánh giá cho lịch đặt sân này rồi')
        }
        throw error
      }

      const ratingSummary = await recalculateTargetRatingInTx(tx, { venueId: input.venueId })

      return {
        review,
        ratingSummary,
        notifyTarget: { kind: 'venue' as const, id: input.venueId },
      }
    }

    // 2. Đánh giá sản phẩm theo orderItemId
    if (input.productId !== undefined && input.orderItemId !== undefined) {
      const [orderItem, existing] = await Promise.all([
        reviewRepo.findOrderItemForReview(input.orderItemId, tx),
        reviewRepo.findReviewByOrderItemId(input.orderItemId, tx),
      ])
      if (!orderItem) {
        throw new NotFoundError(`Dòng đơn hàng #${input.orderItemId} không tồn tại`)
      }
      if (orderItem.order.userId !== userId) {
        abacDeniedInfo = {
          targetEntity: 'OrderItem',
          targetId: input.orderItemId,
          details: `User #${userId} attempted to review OrderItem #${input.orderItemId} owned by User #${orderItem.order.userId}`,
        }
        return null
      }
      if (orderItem.product.shop.ownerId === userId) {
        throw new BadRequestError(
          'Chủ cửa hàng không thể tự đánh giá sản phẩm của chính mình',
        )
      }
      if (orderItem.productId !== input.productId) {
        throw new BadRequestError('Dòng đơn hàng không khớp với sản phẩm bạn đang đánh giá')
      }
      if (
        orderItem.order.status !== OrderStatus.DELIVERED &&
        orderItem.order.status !== OrderStatus.COMPLETED
      ) {
        throw new BadRequestError(
          'Chỉ có thể đánh giá sản phẩm sau khi đơn hàng đã được giao (DELIVERED) hoặc hoàn tất (COMPLETED)',
        )
      }

      await reviewRepo.lockOrderForReviewInTx(orderItem.order.id, tx)
      const activeReturnQty = await sumActiveReturnQtyByOrderItemId(orderItem.id, tx)
      if (activeReturnQty >= orderItem.quantity) {
        throw new BadRequestError(
          'Không thể đánh giá sản phẩm đang có yêu cầu trả hàng hoặc đã hoàn trả toàn bộ',
        )
      }

      if (existing) {
        throw new ConflictError('Bạn đã đánh giá sản phẩm này trong đơn hàng này rồi')
      }

      let review
      try {
        review = await reviewRepo.createReview(
          {
            userId,
            venueId: null,
            productId: input.productId,
            bookingId: null,
            orderItemId: input.orderItemId,
            rating: input.rating,
            content: input.content,
            courtName: null,
            mediaUrls: input.mediaUrls as Prisma.InputJsonValue,
          },
          tx,
        )
      } catch (error) {
        if (isUniqueConstraintPrismaError(error)) {
          throw new ConflictError('Bạn đã đánh giá sản phẩm này trong đơn hàng này rồi')
        }
        throw error
      }

      const ratingSummary = await recalculateTargetRatingInTx(tx, {
        productId: input.productId,
      })

      return {
        review,
        ratingSummary,
        notifyTarget: { kind: 'shop' as const, id: orderItem.product.shopId },
      }
    }

    throw new BadRequestError('Dữ liệu đối tượng đánh giá không hợp lệ')
  })

  if (!createdResult && abacDeniedInfo !== null) {
    const denied: {
      targetEntity: 'Booking' | 'OrderItem'
      targetId: number
      details: string
    } = abacDeniedInfo
    if (req) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: denied.targetEntity,
        targetId: denied.targetId,
        details: denied.details,
        severity: SeverityLevel.WARNING,
        userId,
      })
    }
    throw new ForbiddenError(
      denied.targetEntity === 'Booking'
        ? 'Bạn chỉ được đánh giá lịch đặt sân do chính mình đặt'
        : 'Bạn chỉ được đánh giá sản phẩm từ đơn hàng của chính mình',
    )
  }

  if (!createdResult) {
    throw new BadRequestError('Dữ liệu đối tượng đánh giá không hợp lệ')
  }

  if (createdResult.notifyTarget.kind === 'venue') {
    notifyVenueOwner(createdResult.notifyTarget.id, {
      type: 'NEW_REVIEW_RECEIVED',
      title: 'Đánh giá mới cho cụm sân',
      message: `Khách hàng vừa đánh giá ${createdResult.review.rating} sao cho cụm sân của bạn`,
      data: { reviewId: createdResult.review.id, rating: createdResult.review.rating },
    })
  } else {
    notifyShopOwner(createdResult.notifyTarget.id, {
      type: 'NEW_REVIEW_RECEIVED',
      title: 'Đánh giá mới cho sản phẩm',
      message: `Khách hàng vừa đánh giá ${createdResult.review.rating} sao cho sản phẩm của cửa hàng`,
      data: { reviewId: createdResult.review.id, rating: createdResult.review.rating },
    })
  }

  return createdResult.review
}

export async function replyToReview(
  reviewId: number,
  input: ReplyReviewBodyInput,
  actor: ReviewActor,
  req: Request,
) {
  const review = await reviewRepo.findReviewById(reviewId)
  if (!review) {
    throw new NotFoundError('Đánh giá không tồn tại')
  }

  const ownerId = review.venue ? review.venue.ownerId : review.product?.shop.ownerId ?? null
  const canReply = actor.role === UserRole.ADMIN || ownerId === actor.userId

  if (!canReply) {
    await recordSecurityAuditLog({
      req,
      actionType: SecurityActionType.ABAC_DENIED,
      targetEntity: 'Review',
      targetId: reviewId,
      details: `User #${actor.userId} (${actor.role}) attempted unauthorized reply on Review #${reviewId}`,
      severity: SeverityLevel.WARNING,
      userId: actor.userId,
    })
    throw new ForbiddenError('Bạn không có quyền phản hồi đánh giá này')
  }

  const updated = await reviewRepo.updatePartnerReply(reviewId, input.partnerReply)

  notifyUser(review.userId, {
    type: 'NEW_REVIEW_RECEIVED',
    title: 'Đánh giá của bạn vừa có phản hồi',
    message: 'Chủ sân/cửa hàng vừa phản hồi đánh giá của bạn',
    data: { reviewId: review.id },
  })

  return updated
}

export async function toggleReviewVisibility(
  reviewId: number,
  input: ToggleReviewVisibilityBodyInput,
  adminId: number,
  req: Request,
) {
  const result = await prisma.$transaction(async (tx) => {
    const existing = await reviewRepo.findReviewById(reviewId, tx)
    if (!existing) {
      throw new NotFoundError('Đánh giá không tồn tại')
    }

    const updated = await reviewRepo.updateReviewVisibility(reviewId, input.isHidden, tx)

    const target: ReviewRatingTarget =
      existing.venueId !== null
        ? { venueId: existing.venueId }
        : { productId: existing.productId! }

    const ratingSummary = await recalculateTargetRatingInTx(tx, target)

    return { updated, ratingSummary }
  })

  await recordSecurityAuditLog({
    req,
    actionType: SecurityActionType.HIDE_REVIEW,
    targetEntity: 'Review',
    targetId: reviewId,
    details: `[ADMIN_REVIEW_VISIBILITY] Admin #${adminId} set Review #${reviewId} isHidden=${String(input.isHidden)}${input.reason ? ` (${input.reason})` : ''}`,
    severity: input.isHidden ? SeverityLevel.WARNING : SeverityLevel.INFO,
    userId: adminId,
  })

  return {
    review: result.updated,
    ratingSummary: result.ratingSummary,
  }
}
