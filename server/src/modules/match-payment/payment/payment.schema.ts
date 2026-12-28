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
        z.string().trim().regex(/^\d+(?:\.0+)?$/),
      ])
      .transform((val) => {
        if (typeof val === 'string') {
          return BigInt(val.split('.')[0])
        }
        return BigInt(Math.round(val))
      }),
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
  transactionType: z.enum(TransactionType).optional(),
  status: z.enum(PaymentStatus).optional(),
  onlyPayouts: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
})

export type PaymentTargetInput = z.infer<typeof paymentTargetSchema>
export type WalletTopupBodyInput = z.infer<typeof walletTopupBodySchema>
export const walletTopupStatusQuerySchema = z.object({
  transferContent: z
    .string()
    .trim()
    .regex(
      /^NAPVI\d+X[0-9A-F]{6}$/i,
      'Nội dung chuyển khoản nạp ví không đúng định dạng',
    )
    .transform((val) => val.toUpperCase()),
})
export type WalletTopupStatusQueryInput = z.infer<
  typeof walletTopupStatusQuerySchema
>
export type SepayWebhookBodyInput = z.infer<typeof sepayWebhookBodySchema>
export type ListMyTransactionsQueryInput = z.infer<typeof listMyTransactionsQuerySchema>

const emptyToUndefined = (val: unknown): unknown =>
  typeof val === 'string' && val.trim() === '' ? undefined : val

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/

const createVnDateQuerySchema = (boundary: 'start' | 'end') =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .transform((raw, ctx): Date => {
        if (DATE_ONLY_REGEX.test(raw)) {
          const check = new Date(`${raw}T00:00:00.000Z`)
          if (Number.isNaN(check.getTime()) || !check.toISOString().startsWith(raw)) {
            ctx.addIssue({ code: 'custom', message: 'Ngày không hợp lệ' })
            return z.NEVER
          }
          const suffix =
            boundary === 'start' ? 'T00:00:00.000+07:00' : 'T23:59:59.999+07:00'
          return new Date(`${raw}${suffix}`)
        }
        const parsed = new Date(raw)
        if (!Number.isNaN(parsed.getTime())) return parsed
        ctx.addIssue({
          code: 'custom',
          message: 'Định dạng thời gian không hợp lệ (YYYY-MM-DD hoặc ISO 8601)',
        })
        return z.NEVER
      })
      .optional(),
  )

export const listAdminTransactionsQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
    limit: z.coerce
      .number()
      .int()
      .positive()
      .max(PAGINATION_DEFAULT.MAX_LIMIT)
      .default(20),
    transactionType: z.preprocess(
      emptyToUndefined,
      z.enum(TransactionType).optional(),
    ),
    provider: z.preprocess(emptyToUndefined, z.enum(PaymentProvider).optional()),
    status: z.preprocess(emptyToUndefined, z.enum(PaymentStatus).optional()),
    errorCode: z.preprocess(emptyToUndefined, z.string().trim().max(50).optional()),
    excludePayouts: z.preprocess(
      emptyToUndefined,
      z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
    ),
    search: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
    from: createVnDateQuerySchema('start'),
    to: createVnDateQuerySchema('end'),
  })
  .refine((data) => !(data.from && data.to && data.from > data.to), {
    message: 'Ngày bắt đầu (from) phải nhỏ hơn hoặc bằng ngày kết thúc (to)',
    path: ['from'],
  })

export const sandboxVietQrBodySchema = z.object({
  transferContent: z
    .string()
    .trim()
    .min(4, 'Nội dung chuyển khoản không hợp lệ')
    .max(150),
  amount: z
    .union([
      z.bigint(),
      z.number().int('Số tiền phải là số nguyên'),
      z.string().trim().regex(/^\d+$/, 'Số tiền phải là số nguyên dương'),
    ])
    .transform((val) => BigInt(val))
    .refine((val) => val > 0n, 'Số tiền phải lớn hơn 0'),
})

export const verifyDocumentBodySchema = z.object({
  docType: z.enum(['BOOKING_TICKET', 'ORDER_INVOICE']),
  code: z.string().trim().min(3).max(80),
  amount: z
    .string()
    .trim()
    .regex(/^\d+$/, 'amount phải là chuỗi số nguyên không âm'),
  paymentStatus: z.string().trim().min(2).max(30),
  issuedAt: z.iso.datetime('issuedAt phải có định dạng ISO 8601'),
  signature: z
    .string()
    .trim()
    .regex(/^[0-9a-f]{64}$/i, 'Chữ ký HMAC-SHA256 phải gồm 64 ký tự hex'),
})

export type SandboxVietQrBodyInput = z.infer<typeof sandboxVietQrBodySchema>
export type VerifyDocumentBodyInput = z.infer<typeof verifyDocumentBodySchema>

export type ListAdminTransactionsQueryInput = z.infer<
  typeof listAdminTransactionsQuerySchema
>
