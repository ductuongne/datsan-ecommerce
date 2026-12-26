import { z } from 'zod'
import { PaymentProvider, PaymentStatus, TransactionType } from '@/generated/prisma/client'
import { PAGINATION_DEFAULT } from '@/common/constants'

const positiveIdSchema = z.coerce.number().int().positive('ID phải là số nguyên dương')

export const paymentTargetSchema = z
  .object({
    bookingId: positiveIdSchema.optional(),
    orderId: positiveIdSchema.optional(),
    splitShareId: positiveIdSchema.optional(),
    coverRemainingMatchId: positiveIdSchema.optional(),
  })
  .superRefine((data, ctx) => {
    const hasBooking = data.bookingId !== undefined
    const hasOrder = data.orderId !== undefined
    const hasShare = data.splitShareId !== undefined
    const hasCover = data.coverRemainingMatchId !== undefined

    const isCombined = hasBooking && hasOrder && !hasShare && !hasCover
    const count = [hasBooking, hasOrder, hasShare, hasCover].filter(Boolean).length

    if (count === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Cần chọn ít nhất một mục tiêu thanh toán',
      })
      return
    }

    if (count > 1 && !isCombined) {
      ctx.addIssue({
        code: 'custom',
        message: 'Chỉ được thanh toán 1 mục tiêu hoặc cặp gộp bookingId + orderId',
      })
    }
  })

export const payWithWalletBodySchema = paymentTargetSchema
export const createVietQrBodySchema = paymentTargetSchema

export const walletTopupBodySchema = z.object({
  amount: z
    .union([
      z.bigint(),
      z.number().int('Số tiền phải là số nguyên'),
      z.string().trim().regex(/^\d+$/, 'Số tiền phải là chuỗi số nguyên dương'),
    ])
    .transform((val) => BigInt(val))
    .refine((val) => val >= 10_000n, 'Số tiền nạp ví tối thiểu là 10.000đ'),
})

export const sepayWebhookBodySchema = z
  .object({
    id: z.union([z.string().trim().min(1), z.number().int().positive()]).transform(String),
    transferType: z.string().trim().min(1),
    transferAmount: z
      .union([
        z.number().nonnegative(),
        z.string().trim().regex(/^\d+$/),
      ])
      .transform((val) =>
        typeof val === 'string' ? BigInt(val) : BigInt(Math.round(val)),
      ),
    content: z.string().optional().default(''),
    description: z.string().optional(),
    referenceCode: z.string().optional(),
    gateway: z.string().optional(),
    transactionDate: z.string().optional(),
  })
  .passthrough()

export const listMyTransactionsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(PAGINATION_DEFAULT.MAX_LIMIT)
    .default(PAGINATION_DEFAULT.LIMIT),
  scope: z.enum(['mine', 'all']).optional().default('mine'),
  userId: positiveIdSchema.optional(),
  provider: z.enum(PaymentProvider).optional(),
  transactionType: z.enum(TransactionType).optional(),
  status: z.enum(PaymentStatus).optional(),
  search: z.string().trim().max(100).optional(),
  from: z.string().trim().min(1).max(40).optional(),
  to: z.string().trim().min(1).max(40).optional(),
})

export type PaymentTargetInput = z.infer<typeof paymentTargetSchema>
export type WalletTopupBodyInput = z.infer<typeof walletTopupBodySchema>
export type SepayWebhookBodyInput = z.infer<typeof sepayWebhookBodySchema>
export type ListMyTransactionsQueryInput = z.infer<typeof listMyTransactionsQuerySchema>
