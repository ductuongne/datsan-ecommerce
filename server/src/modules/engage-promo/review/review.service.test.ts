import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Request } from 'express'
import {
  BookingStatus,
  OrderStatus,
  Prisma,
  SecurityActionType,
  SeverityLevel,
  UserRole,
} from '@/generated/prisma/client'
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '@/common/errors'

vi.mock('@/config/env.config', () => ({
  envConfig: {
    NODE_ENV: 'test',
  },
}))

vi.mock('@/database/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}))

vi.mock('@/middlewares/interceptors/audit-log.interceptor', () => ({
  recordSecurityAuditLog: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/modules/engage-promo/notification/notification.service', () => ({
  notifyVenueOwner: vi.fn(),
  notifyShopOwner: vi.fn(),
  notifyUser: vi.fn(),
}))

vi.mock('@/modules/marketplace/return/return.service', () => ({
  sumActiveReturnQtyByOrderItemId: vi.fn().mockResolvedValue(0),
}))

vi.mock('./review.repo')

import { prisma } from '@/database/prisma'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import {
  notifyShopOwner,
  notifyUser,
  notifyVenueOwner,
} from '@/modules/engage-promo/notification/notification.service'
import { sumActiveReturnQtyByOrderItemId } from '@/modules/marketplace/return/return.service'
import * as reviewRepo from './review.repo'
import * as reviewService from './review.service'

type ReviewDetail = NonNullable<Awaited<ReturnType<typeof reviewRepo.findReviewById>>>
type BreakdownResult = Awaited<ReturnType<typeof reviewRepo.getVisibleRatingBreakdown>>

const fakeTx = {} as unknown as Prisma.TransactionClient
const fakeReq = {
  method: 'POST',
  originalUrl: '/api/v1/engage-promo/reviews/1/reply',
  headers: {},
  ip: '127.0.0.1',
} as unknown as Request

function makeReview(overrides: Partial<ReviewDetail> = {}): ReviewDetail {
  return {
    id: 1,
    userId: 50,
    venueId: 10,
    productId: null,
    bookingId: 100,
    orderItemId: null,
    rating: 5,
    content: 'Sân đẹp, mặt cỏ êm và đèn sáng rõ!',
    courtName: 'Sân 5A',
    mediaUrls: [],
    partnerReply: null,
    isHidden: false,
    createdAt: new Date('2026-12-14T10:00:00.000Z'),
    user: { id: 50, fullName: 'Nguyễn Văn A', avatarUrl: null },
    venue: { id: 10, ownerId: 20, name: 'Sân Bóng Phú Mỹ', slug: 'san-bong-phu-my' },
    product: null,
    ...overrides,
  }
}

describe('review.service', () => {
  beforeEach(() => {
    vi.mocked(prisma.$transaction).mockImplementation((async (
      cb: (tx: Prisma.TransactionClient) => Promise<unknown>,
    ) => cb(fakeTx)) as unknown as typeof prisma.$transaction)
  })

  describe('listReviews & getRatingSummary', () => {
    it('chặn người dùng thường gọi listReviews mà không truyền venueId hoặc productId', async () => {
      await expect(
        reviewService.listReviews({ page: 1, limit: 10 }, { userId: 50, role: UserRole.USER }),
      ).rejects.toThrow(BadRequestError)
    })

    it('ép isHidden=false cho khách và cho phép ADMIN xem cả đánh giá ẩn khi includeHidden=true', async () => {
      vi.mocked(reviewRepo.findReviews).mockResolvedValue({ totalItems: 0, items: [] })

      await reviewService.listReviews(
        { page: 1, limit: 10, venueId: 10, includeHidden: true },
        { userId: 50, role: UserRole.USER },
      )
      expect(reviewRepo.findReviews).toHaveBeenLastCalledWith(
        { venueId: 10, productId: undefined, rating: undefined, isHidden: false, unrepliedOnly: undefined },
        0,
        10,
      )

      await reviewService.listReviews(
        { page: 1, limit: 10, includeHidden: true },
        { userId: 1, role: UserRole.ADMIN },
      )
      expect(reviewRepo.findReviews).toHaveBeenLastCalledWith(
        { venueId: undefined, productId: undefined, rating: undefined, isHidden: undefined, unrepliedOnly: undefined },
        0,
        10,
      )

      await reviewService.listReviews(
        { page: 1, limit: 10, venueId: 10, unrepliedOnly: true },
        { userId: 20, role: UserRole.PARTNER },
      )
      expect(reviewRepo.findReviews).toHaveBeenLastCalledWith(
        { venueId: 10, productId: undefined, rating: undefined, isHidden: false, unrepliedOnly: true },
        0,
        10,
      )
    })

    it('tổng hợp điểm trung bình làm tròn 2 chữ số và phân bổ 1-5 sao chính xác', async () => {
      vi.mocked(reviewRepo.aggregateVisibleRating).mockResolvedValue({
        _avg: { rating: 4.6667 },
        _count: { _all: 3 },
      })
      vi.mocked(reviewRepo.getVisibleRatingBreakdown).mockResolvedValue([
        { rating: 5, _count: { _all: 2 } },
        { rating: 4, _count: { _all: 1 } },
      ] as unknown as BreakdownResult)

      const summary = await reviewService.getRatingSummary({ venueId: 10 })

      expect(summary).toEqual({
        averageRating: 4.67,
        reviewCount: 3,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 2 },
      })
    })

    it('getReviewById kiểm tra quyền xem đánh giá ẩn (chỉ chủ, chủ sân/shop hoặc ADMIN được xem)', async () => {
      vi.mocked(reviewRepo.findReviewById).mockResolvedValueOnce(null)
      await expect(reviewService.getReviewById(404)).rejects.toThrow(NotFoundError)

      const hidden = makeReview({ id: 8, userId: 50, isHidden: true })
      vi.mocked(reviewRepo.findReviewById).mockResolvedValueOnce(hidden)
      await expect(
        reviewService.getReviewById(8, { userId: 99, role: UserRole.USER }),
      ).rejects.toThrow(NotFoundError)

      vi.mocked(reviewRepo.findReviewById).mockResolvedValueOnce(hidden)
      await expect(
        reviewService.getReviewById(8, { userId: 20, role: UserRole.PARTNER }),
      ).resolves.toEqual(hidden)
    })
  })

  describe('createReview', () => {
    it('tạo đánh giá sân hợp lệ: lưu courtName, cập nhật Venue averageRating/reviewCount và báo chủ sân', async () => {
      const created = makeReview()
      vi.mocked(reviewRepo.findBookingForReview).mockResolvedValue({
        id: 100,
        userId: 50,
        status: BookingStatus.COMPLETED,
        court: {
          id: 3,
          name: 'Sân 5A',
          venueId: 10,
          venue: { id: 10, ownerId: 20, name: 'Sân Bóng Phú Mỹ' },
        },
      })
      vi.mocked(reviewRepo.findReviewByBookingId).mockResolvedValue(null)
      vi.mocked(reviewRepo.createReview).mockResolvedValue(created)
      vi.mocked(reviewRepo.aggregateVisibleRating).mockResolvedValue({
        _avg: { rating: 4.75 },
        _count: { _all: 4 },
      })
      vi.mocked(reviewRepo.updateVenueRatingSummary).mockResolvedValue({
        id: 10,
        averageRating: new Prisma.Decimal('4.75'),
        reviewCount: 4,
      })

      const result = await reviewService.createReview(50, {
        venueId: 10,
        bookingId: 100,
        rating: 5,
        content: 'Sân đẹp, mặt cỏ êm và đèn sáng rõ!',
        mediaUrls: [],
      })

      expect(reviewRepo.createReview).toHaveBeenCalledWith(
        expect.objectContaining({
          venueId: 10,
          bookingId: 100,
          courtName: 'Sân 5A',
        }),
        fakeTx,
      )
      expect(reviewRepo.lockRatingTarget).toHaveBeenCalledWith({ venueId: 10 }, fakeTx)
      expect(reviewRepo.updateVenueRatingSummary).toHaveBeenCalledWith(10, 4.75, 4, fakeTx)
      expect(notifyVenueOwner).toHaveBeenCalledWith(
        10,
        expect.objectContaining({ type: 'NEW_REVIEW_RECEIVED' }),
      )
      expect(result).toEqual(created)
    })

    it('chặn đánh giá sân nếu booking không thuộc user, sai sân, chưa check-in hoặc đã đánh giá rồi', async () => {
      // Sai chủ booking
      vi.mocked(reviewRepo.findBookingForReview).mockResolvedValueOnce({
        id: 100,
        userId: 999,
        status: BookingStatus.COMPLETED,
        court: { id: 3, name: 'Sân 5A', venueId: 10, venue: { id: 10, ownerId: 20, name: 'Sân A' } },
      })
      await expect(
        reviewService.createReview(
          50,
          {
            venueId: 10,
            bookingId: 100,
            rating: 5,
            content: 'Nội dung đánh giá hợp lệ',
            mediaUrls: [],
          },
          fakeReq,
        ),
      ).rejects.toThrow(ForbiddenError)
      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.ABAC_DENIED,
          targetEntity: 'Booking',
          targetId: 100,
          userId: 50,
        }),
      )

      // Booking chưa check-in (mới CONFIRMED)
      vi.mocked(reviewRepo.findBookingForReview).mockResolvedValueOnce({
        id: 100,
        userId: 50,
        status: BookingStatus.CONFIRMED,
        court: { id: 3, name: 'Sân 5A', venueId: 10, venue: { id: 10, ownerId: 20, name: 'Sân A' } },
      })
      await expect(
        reviewService.createReview(50, {
          venueId: 10,
          bookingId: 100,
          rating: 5,
          content: 'Nội dung đánh giá hợp lệ',
          mediaUrls: [],
        }),
      ).rejects.toThrow(BadRequestError)

      // Đã đánh giá trước đó
      vi.mocked(reviewRepo.findBookingForReview).mockResolvedValueOnce({
        id: 100,
        userId: 50,
        status: BookingStatus.CHECKED_IN,
        court: { id: 3, name: 'Sân 5A', venueId: 10, venue: { id: 10, ownerId: 20, name: 'Sân A' } },
      })
      vi.mocked(reviewRepo.findReviewByBookingId).mockResolvedValueOnce({ id: 9 })
      await expect(
        reviewService.createReview(50, {
          venueId: 10,
          bookingId: 100,
          rating: 5,
          content: 'Nội dung đánh giá hợp lệ',
          mediaUrls: [],
        }),
      ).rejects.toThrow(ConflictError)
    })

    it('tạo đánh giá sản phẩm hợp lệ: cập nhật Product averageRating/reviewCount và báo chủ shop', async () => {
      const productReview = makeReview({
        id: 2,
        venueId: null,
        bookingId: null,
        productId: 200,
        orderItemId: 300,
        courtName: null,
        venue: null,
        product: {
          id: 200,
          shopId: 7,
          name: 'Bóng FIFA',
          slug: 'bong-fifa',
          shop: { id: 7, ownerId: 30, name: 'Shop A' },
        },
      })
      vi.mocked(reviewRepo.findOrderItemForReview).mockResolvedValue({
        id: 300,
        productId: 200,
        quantity: 1,
        order: { id: 88, userId: 50, status: OrderStatus.COMPLETED, shopId: 7 },
        product: { id: 200, shopId: 7, name: 'Bóng FIFA', shop: { id: 7, ownerId: 30 } },
      })
      vi.mocked(reviewRepo.findReviewByOrderItemId).mockResolvedValue(null)
      vi.mocked(reviewRepo.createReview).mockResolvedValue(productReview)
      vi.mocked(reviewRepo.aggregateVisibleRating).mockResolvedValue({
        _avg: { rating: 5 },
        _count: { _all: 1 },
      })
      vi.mocked(reviewRepo.updateProductRatingSummary).mockResolvedValue({
        id: 200,
        averageRating: new Prisma.Decimal('5.00'),
        reviewCount: 1,
      })

      const result = await reviewService.createReview(50, {
        productId: 200,
        orderItemId: 300,
        rating: 5,
        content: 'Bóng đá êm, đúng kích cỡ chuẩn!',
        mediaUrls: [],
      })

      expect(reviewRepo.lockRatingTarget).toHaveBeenCalledWith({ productId: 200 }, fakeTx)
      expect(reviewRepo.updateProductRatingSummary).toHaveBeenCalledWith(200, 5, 1, fakeTx)
      expect(notifyShopOwner).toHaveBeenCalledWith(
        7,
        expect.objectContaining({ type: 'NEW_REVIEW_RECEIVED' }),
      )
      expect(result).toEqual(productReview)
    })

    it('chặn đánh giá sản phẩm nếu đơn hàng chưa DELIVERED/COMPLETED', async () => {
      vi.mocked(reviewRepo.findOrderItemForReview).mockResolvedValue({
        id: 300,
        productId: 200,
        quantity: 1,
        order: { id: 88, userId: 50, status: OrderStatus.SHIPPING, shopId: 7 },
        product: { id: 200, shopId: 7, name: 'Bóng FIFA', shop: { id: 7, ownerId: 30 } },
      })

      await expect(
        reviewService.createReview(50, {
          productId: 200,
          orderItemId: 300,
          rating: 4,
          content: 'Hàng đang giao',
          mediaUrls: [],
        }),
      ).rejects.toThrow(BadRequestError)
    })

    it('cho phép đánh giá sản phẩm khi đơn ở DELIVERED và chặn nếu đã hoàn trả toàn bộ', async () => {
      const deliveredReview = makeReview({
        id: 20,
        venueId: null,
        bookingId: null,
        productId: 200,
        orderItemId: 300,
        venue: null,
        product: {
          id: 200,
          shopId: 7,
          name: 'Bóng FIFA',
          slug: 'bong-fifa',
          shop: { id: 7, ownerId: 30, name: 'Shop A' },
        },
      })
      vi.mocked(reviewRepo.findOrderItemForReview).mockResolvedValueOnce({
        id: 300,
        productId: 200,
        quantity: 2,
        order: { id: 88, userId: 50, status: OrderStatus.DELIVERED, shopId: 7 },
        product: { id: 200, shopId: 7, name: 'Bóng FIFA', shop: { id: 7, ownerId: 30 } },
      })
      vi.mocked(reviewRepo.findReviewByOrderItemId).mockResolvedValueOnce(null)
      vi.mocked(sumActiveReturnQtyByOrderItemId).mockResolvedValueOnce(1)
      vi.mocked(reviewRepo.createReview).mockResolvedValueOnce(deliveredReview)
      vi.mocked(reviewRepo.aggregateVisibleRating).mockResolvedValueOnce({
        _avg: { rating: 5 },
        _count: { _all: 1 },
      })
      vi.mocked(reviewRepo.updateProductRatingSummary).mockResolvedValueOnce({
        id: 200,
        averageRating: new Prisma.Decimal('5.00'),
        reviewCount: 1,
      })

      await expect(
        reviewService.createReview(50, {
          productId: 200,
          orderItemId: 300,
          rating: 5,
          content: 'Đã nhận hàng rất ưng ý!',
          mediaUrls: [],
        }),
      ).resolves.toEqual(deliveredReview)

      vi.mocked(reviewRepo.findOrderItemForReview).mockResolvedValueOnce({
        id: 300,
        productId: 200,
        quantity: 2,
        order: { id: 88, userId: 50, status: OrderStatus.DELIVERED, shopId: 7 },
        product: { id: 200, shopId: 7, name: 'Bóng FIFA', shop: { id: 7, ownerId: 30 } },
      })
      vi.mocked(reviewRepo.findReviewByOrderItemId).mockResolvedValueOnce(null)
      vi.mocked(sumActiveReturnQtyByOrderItemId).mockResolvedValueOnce(2)

      await expect(
        reviewService.createReview(50, {
          productId: 200,
          orderItemId: 300,
          rating: 1,
          content: 'Đã hoàn trả toàn bộ',
          mediaUrls: [],
        }),
      ).rejects.toThrow(BadRequestError)
    })

    it('ném ConflictError khi lỗi unique constraint (P2002) xảy ra do đánh giá đồng thời cùng bookingId', async () => {
      vi.mocked(reviewRepo.updateVenueRatingSummary).mockClear()
      vi.mocked(reviewRepo.findBookingForReview).mockResolvedValueOnce({
        id: 100,
        userId: 50,
        status: BookingStatus.COMPLETED,
        court: {
          id: 3,
          name: 'Sân 5A',
          venueId: 10,
          venue: { id: 10, ownerId: 20, name: 'Sân Bóng Phú Mỹ' },
        },
      })
      vi.mocked(reviewRepo.findReviewByBookingId).mockResolvedValueOnce(null)
      vi.mocked(reviewRepo.createReview).mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      )

      await expect(
        reviewService.createReview(50, {
          venueId: 10,
          bookingId: 100,
          rating: 5,
          content: 'Sân đẹp, mặt cỏ êm và đèn sáng rõ!',
          mediaUrls: [],
        }),
      ).rejects.toThrow(ConflictError)

      expect(reviewRepo.updateVenueRatingSummary).not.toHaveBeenCalled()
    })

    it('chặn chủ cụm sân tự đánh giá sân và chủ shop tự đánh giá sản phẩm của chính mình', async () => {
      vi.mocked(reviewRepo.findBookingForReview).mockResolvedValueOnce({
        id: 100,
        userId: 20,
        status: BookingStatus.COMPLETED,
        court: {
          id: 3,
          name: 'Sân 5A',
          venueId: 10,
          venue: { id: 10, ownerId: 20, name: 'Sân Bóng Phú Mỹ' },
        },
      })
      await expect(
        reviewService.createReview(20, {
          venueId: 10,
          bookingId: 100,
          rating: 5,
          content: 'Tự đánh giá sân của mình',
          mediaUrls: [],
        }),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(reviewRepo.findOrderItemForReview).mockResolvedValueOnce({
        id: 300,
        productId: 200,
        quantity: 1,
        order: { id: 88, userId: 30, status: OrderStatus.COMPLETED, shopId: 7 },
        product: { id: 200, shopId: 7, name: 'Bóng FIFA', shop: { id: 7, ownerId: 30 } },
      })
      await expect(
        reviewService.createReview(30, {
          productId: 200,
          orderItemId: 300,
          rating: 5,
          content: 'Tự đánh giá sản phẩm của mình',
          mediaUrls: [],
        }),
      ).rejects.toThrow(BadRequestError)
    })
  })

  describe('replyToReview & toggleReviewVisibility', () => {
    it('chặn PARTNER không phải chủ sân/shop phản hồi đánh giá và ghi SecurityAuditLog ABAC_DENIED', async () => {
      vi.mocked(reviewRepo.findReviewById).mockResolvedValue(makeReview({ id: 5 }))

      await expect(
        reviewService.replyToReview(
          5,
          { partnerReply: 'Cảm ơn bạn!' },
          { userId: 999, role: UserRole.PARTNER },
          fakeReq,
        ),
      ).rejects.toThrow(ForbiddenError)

      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.ABAC_DENIED,
          targetEntity: 'Review',
          targetId: 5,
          severity: SeverityLevel.WARNING,
        }),
      )
    })

    it('cho phép chủ sân phản hồi đánh giá và thông báo cho khách hàng', async () => {
      const review = makeReview({ id: 5, userId: 50 })
      const replied = makeReview({ id: 5, partnerReply: 'Cảm ơn bạn đã ủng hộ!' })
      vi.mocked(reviewRepo.findReviewById).mockResolvedValue(review)
      vi.mocked(reviewRepo.updatePartnerReply).mockResolvedValue(replied)

      const result = await reviewService.replyToReview(
        5,
        { partnerReply: 'Cảm ơn bạn đã ủng hộ!' },
        { userId: 20, role: UserRole.PARTNER },
        fakeReq,
      )

      expect(reviewRepo.updatePartnerReply).toHaveBeenCalledWith(5, 'Cảm ơn bạn đã ủng hộ!')
      expect(notifyUser).toHaveBeenCalledWith(
        50,
        expect.objectContaining({ type: 'NEW_REVIEW_RECEIVED' }),
      )
      expect(result).toEqual(replied)
    })

    it('Admin ẩn đánh giá: cập nhật isHidden, tính lại rating về 0 nếu không còn review hiện và ghi audit log HIDE_REVIEW', async () => {
      const review = makeReview({ id: 5, venueId: 10 })
      const hidden = makeReview({ id: 5, venueId: 10, isHidden: true })
      vi.mocked(reviewRepo.findReviewById).mockResolvedValue(review)
      vi.mocked(reviewRepo.updateReviewVisibility).mockResolvedValue(hidden)
      vi.mocked(reviewRepo.aggregateVisibleRating).mockResolvedValue({
        _avg: { rating: null },
        _count: { _all: 0 },
      })
      vi.mocked(reviewRepo.updateVenueRatingSummary).mockResolvedValue({
        id: 10,
        averageRating: new Prisma.Decimal('0.00'),
        reviewCount: 0,
      })

      const result = await reviewService.toggleReviewVisibility(
        5,
        { isHidden: true, reason: 'Ngôn từ không phù hợp' },
        1,
        fakeReq,
      )

      expect(reviewRepo.updateVenueRatingSummary).toHaveBeenCalledWith(10, 0, 0, fakeTx)
      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.HIDE_REVIEW,
          targetEntity: 'Review',
          targetId: 5,
          severity: SeverityLevel.WARNING,
          userId: 1,
        }),
      )
      expect(result.ratingSummary).toEqual({ averageRating: 0, reviewCount: 0 })
    })

    it('ném NotFoundError khi ẩn đánh giá không tồn tại', async () => {
      vi.mocked(reviewRepo.findReviewById).mockResolvedValue(null)

      await expect(
        reviewService.toggleReviewVisibility(404, { isHidden: true }, 1, fakeReq),
      ).rejects.toThrow(NotFoundError)
    })

    it('Admin hiện lại đánh giá sản phẩm (isHidden=false): tính lại rating Product và ghi log mức INFO', async () => {
      const productReview = makeReview({
        id: 6,
        venueId: null,
        productId: 200,
        venue: null,
        isHidden: true,
        product: {
          id: 200,
          shopId: 7,
          name: 'Bóng FIFA',
          slug: 'bong-fifa',
          shop: { id: 7, ownerId: 30, name: 'Shop A' },
        },
      })
      const unhidden = makeReview({
        ...productReview,
        isHidden: false,
      })
      vi.mocked(reviewRepo.findReviewById).mockResolvedValue(productReview)
      vi.mocked(reviewRepo.updateReviewVisibility).mockResolvedValue(unhidden)
      vi.mocked(reviewRepo.aggregateVisibleRating).mockResolvedValue({
        _avg: { rating: 4.5 },
        _count: { _all: 2 },
      })
      vi.mocked(reviewRepo.updateProductRatingSummary).mockResolvedValue({
        id: 200,
        averageRating: new Prisma.Decimal('4.50'),
        reviewCount: 2,
      })

      const result = await reviewService.toggleReviewVisibility(
        6,
        { isHidden: false },
        1,
        fakeReq,
      )

      expect(reviewRepo.updateProductRatingSummary).toHaveBeenCalledWith(200, 4.5, 2, fakeTx)
      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.HIDE_REVIEW,
          severity: SeverityLevel.INFO,
          targetId: 6,
        }),
      )
      expect(result.ratingSummary).toEqual({ averageRating: 4.5, reviewCount: 2 })
    })
  })
})
