import { z } from 'zod'
import { PAGINATION_DEFAULT } from '@/common/constants'
import { httpUrlSchema } from '@/common/schemas'

const booleanQuerySchema = z
  .enum(['true', 'false'])
  .transform((val) => val === 'true')
  .optional()

export const reviewIdParamsSchema = z.object({
  reviewId: z.coerce.number().int().positive('reviewId phải là số nguyên dương'),
})

export const listReviewsQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
    limit: z.coerce
      .number()
      .int()
      .positive()
      .max(PAGINATION_DEFAULT.MAX_LIMIT)
      .default(PAGINATION_DEFAULT.LIMIT),
    venueId: z.coerce.number().int().positive().optional(),
    productId: z.coerce.number().int().positive().optional(),
    rating: z.coerce.number().int().min(1).max(5).optional(),
    isHidden: booleanQuerySchema,
    includeHidden: booleanQuerySchema,
    unrepliedOnly: booleanQuerySchema,
  })
  .superRefine((data, ctx) => {
    if (data.venueId !== undefined && data.productId !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['productId'],
        message: 'Chỉ được lọc theo venueId hoặc productId, không truyền đồng thời cả hai',
      })
    }
  })

export const reviewSummaryQuerySchema = z
  .object({
    venueId: z.coerce.number().int().positive().optional(),
    productId: z.coerce.number().int().positive().optional(),
  })
  .superRefine((data, ctx) => {
    const hasVenue = data.venueId !== undefined
    const hasProduct = data.productId !== undefined
    if (hasVenue === hasProduct) {
      ctx.addIssue({
        code: 'custom',
        path: ['venueId'],
        message: 'Phải truyền đúng một trong hai tham số venueId hoặc productId',
      })
    }
  })

export const createReviewBodySchema = z
  .object({
    venueId: z.coerce.number().int().positive().optional(),
    productId: z.coerce.number().int().positive().optional(),
    bookingId: z.coerce.number().int().positive().optional(),
    orderItemId: z.coerce.number().int().positive().optional(),
    rating: z.coerce
      .number()
      .int('Số sao phải là số nguyên')
      .min(1, 'Số sao tối thiểu là 1')
      .max(5, 'Số sao tối đa là 5'),
    content: z
      .string()
      .trim()
      .min(5, 'Nội dung đánh giá tối thiểu 5 ký tự')
      .max(2000, 'Nội dung đánh giá tối đa 2000 ký tự'),
    mediaUrls: z
      .array(httpUrlSchema('URL media không hợp lệ'))
      .max(6, 'Tối đa 6 ảnh/video đính kèm')
      .optional()
      .default([]),
  })
  .superRefine((data, ctx) => {
    const hasVenue = data.venueId !== undefined
    const hasProduct = data.productId !== undefined

    if (hasVenue === hasProduct) {
      ctx.addIssue({
        code: 'custom',
        path: ['venueId'],
        message: 'Phải chọn đúng một đối tượng đánh giá: cụm sân (venueId) hoặc sản phẩm (productId)',
      })
      return
    }

    if (hasVenue) {
      if (!data.bookingId) {
        ctx.addIssue({
          code: 'custom',
          path: ['bookingId'],
          message: 'Đánh giá cụm sân bắt buộc phải kèm bookingId đã đặt',
        })
      }
      if (data.orderItemId !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['orderItemId'],
          message: 'Đánh giá cụm sân không được truyền orderItemId',
        })
      }
    }

    if (hasProduct) {
      if (!data.orderItemId) {
        ctx.addIssue({
          code: 'custom',
          path: ['orderItemId'],
          message: 'Đánh giá sản phẩm bắt buộc phải kèm orderItemId đã mua',
        })
      }
      if (data.bookingId !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['bookingId'],
          message: 'Đánh giá sản phẩm không được truyền bookingId',
        })
      }
    }
  })

export const replyReviewBodySchema = z.object({
  partnerReply: z
    .string()
    .trim()
    .min(2, 'Nội dung phản hồi tối thiểu 2 ký tự')
    .max(1500, 'Nội dung phản hồi tối đa 1500 ký tự'),
})

export const toggleReviewVisibilityBodySchema = z.object({
  isHidden: z.boolean(),
  reason: z.string().trim().max(300).optional(),
})

export type ReviewIdParamsInput = z.infer<typeof reviewIdParamsSchema>
export type ListReviewsQueryInput = z.infer<typeof listReviewsQuerySchema>
export type ReviewSummaryQueryInput = z.infer<typeof reviewSummaryQuerySchema>
export type CreateReviewBodyInput = z.infer<typeof createReviewBodySchema>
export type ReplyReviewBodyInput = z.infer<typeof replyReviewBodySchema>
export type ToggleReviewVisibilityBodyInput = z.infer<typeof toggleReviewVisibilityBodySchema>
