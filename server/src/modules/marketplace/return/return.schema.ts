import { z } from 'zod'
import { ReturnMediaType, ReturnStatus } from '@/generated/prisma/client'
import { PAGINATION_DEFAULT } from '@/common/constants'
import { httpUrlSchema } from '@/common/schemas'

const emptyToUndefined = (val: unknown): unknown =>
  typeof val === 'string' && val.trim() === '' ? undefined : val

export const returnIdParamsSchema = z.object({
  returnId: z.coerce.number().int().positive('returnId phải là số nguyên dương'),
})

export const returnMediaItemSchema = z.object({
  mediaUrl: httpUrlSchema('URL ảnh/video minh chứng không hợp lệ', 500),
  mediaType: z.enum(ReturnMediaType),
})

export const createReturnRequestBodySchema = z.object({
  orderItemId: z.coerce.number().int().positive('orderItemId phải là số nguyên dương'),
  quantity: z.coerce
    .number()
    .int('Số lượng phải là số nguyên')
    .positive('Số lượng trả phải lớn hơn 0'),
  reason: z
    .string()
    .trim()
    .min(3, 'Lý do trả hàng tối thiểu 3 ký tự')
    .max(255, 'Lý do tối đa 255 ký tự'),
  description: z
    .string()
    .trim()
    .min(10, 'Mô tả chi tiết tối thiểu 10 ký tự')
    .max(2000, 'Mô tả tối đa 2000 ký tự'),
  media: z
    .array(returnMediaItemSchema)
    .min(1, 'Cần đính kèm ít nhất 1 ảnh hoặc video minh chứng')
    .max(6, 'Tối đa 6 ảnh/video minh chứng'),
})

export const listReturnRequestsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(PAGINATION_DEFAULT.MAX_LIMIT)
    .default(PAGINATION_DEFAULT.LIMIT),
  scope: z.enum(['my', 'shop', 'all']).optional().default('my'),
  shopId: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional()),
  orderId: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional()),
  status: z.preprocess(emptyToUndefined, z.enum(ReturnStatus).optional()),
  search: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
})

export const approveReturnBodySchema = z.object({
  restock: z.boolean().optional().default(false),
})

export const rejectReturnBodySchema = z.object({
  rejectReason: z
    .string()
    .trim()
    .min(5, 'Lý do từ chối tối thiểu 5 ký tự')
    .max(500, 'Lý do từ chối tối đa 500 ký tự'),
})

export type ReturnIdParamsInput = z.infer<typeof returnIdParamsSchema>
export type CreateReturnRequestBodyInput = z.infer<typeof createReturnRequestBodySchema>
export type ListReturnRequestsQueryInput = z.infer<typeof listReturnRequestsQuerySchema>
export type ApproveReturnBodyInput = z.infer<typeof approveReturnBodySchema>
export type RejectReturnBodyInput = z.infer<typeof rejectReturnBodySchema>
