import { z } from 'zod'
import {
  DiscountType,
  VoucherAppliesTo,
  VoucherCategory,
} from '@/generated/prisma/client'
import { PAGINATION_DEFAULT } from '@/common/constants'

const TIME_OF_DAY_REGEX = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/

const nonNegativeBigIntSchema = z
  .union([
    z.bigint(),
    z.number().int('Giá trị phải là số nguyên').nonnegative('Giá trị không được âm'),
    z.string().trim().regex(/^\d+$/, 'Giá trị tiền phải là số nguyên không âm'),
  ])
  .transform((val) => BigInt(val))
  .refine((val) => val >= 0n, 'Giá trị không được âm')

const positiveBigIntSchema = nonNegativeBigIntSchema.refine(
  (val) => val > 0n,
  'Giá trị phải lớn hơn 0',
)

const timeOfDaySchema = z
  .string()
  .trim()
  .regex(TIME_OF_DAY_REGEX, 'Định dạng giờ phải là HH:mm hoặc HH:mm:ss')

const booleanQuerySchema = z
  .enum(['true', 'false'])
  .transform((val) => val === 'true')
  .optional()

export const voucherParamsSchema = z.object({
  voucherId: z.coerce.number().int().positive('voucherId phải là số nguyên dương'),
})

export const listVouchersQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(PAGINATION_DEFAULT.MAX_LIMIT)
    .default(PAGINATION_DEFAULT.LIMIT),
  shopId: z.coerce.number().int().positive().optional(),
  appliesTo: z.enum(VoucherAppliesTo).optional(),
  voucherCategory: z.enum(VoucherCategory).optional(),
  isActive: booleanQuerySchema,
  includeAll: booleanQuerySchema,
  search: z.string().trim().max(50).optional(),
})

export const createVoucherBodySchema = z
  .object({
    shopId: z.coerce.number().int().positive().nullable().optional(),
    ownerUserId: z.coerce.number().int().positive().nullable().optional(),
    code: z
      .string()
      .trim()
      .min(3, 'Mã voucher tối thiểu 3 ký tự')
      .max(50, 'Mã voucher tối đa 50 ký tự')
      .regex(/^[A-Za-z0-9_-]+$/, 'Mã voucher chỉ gồm chữ, số, dấu gạch ngang hoặc gạch dưới')
      .transform((val) => val.toUpperCase()),
    voucherCategory: z.enum(VoucherCategory),
    appliesTo: z.enum(VoucherAppliesTo).default(VoucherAppliesTo.BOTH),
    discountType: z.enum(DiscountType),
    discountValue: positiveBigIntSchema,
    minOrderValue: nonNegativeBigIntSchema.default(0n),
    maxDiscountAmt: positiveBigIntSchema.nullable().optional(),
    applicableStartTime: timeOfDaySchema.nullable().optional(),
    applicableEndTime: timeOfDaySchema.nullable().optional(),
    totalUsageLimit: z.coerce.number().int().positive('Tổng lượt dùng phải lớn hơn 0'),
    userUsageLimit: z.coerce.number().int().positive('Giới hạn mỗi user phải lớn hơn 0').default(1),
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
    isActive: z.boolean().optional().default(true),
  })
  .superRefine((data, ctx) => {
    if (data.discountType === DiscountType.PERCENTAGE && data.discountValue > 100n) {
      ctx.addIssue({
        code: 'custom',
        path: ['discountValue'],
        message: 'Giảm giá theo phần trăm phải nằm trong khoảng 1–100',
      })
    }

    if (data.endDate <= data.startDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'Ngày kết thúc phải sau ngày bắt đầu',
      })
    }

    const hasStart = data.applicableStartTime !== undefined && data.applicableStartTime !== null
    const hasEnd = data.applicableEndTime !== undefined && data.applicableEndTime !== null
    if (hasStart !== hasEnd) {
      ctx.addIssue({
        code: 'custom',
        path: ['applicableEndTime'],
        message: 'Phải cung cấp đồng thời cả giờ bắt đầu và giờ kết thúc áp dụng',
      })
    }
  })

export const updateVoucherBodySchema = z
  .object({
    voucherCategory: z.enum(VoucherCategory).optional(),
    appliesTo: z.enum(VoucherAppliesTo).optional(),
    discountType: z.enum(DiscountType).optional(),
    discountValue: positiveBigIntSchema.optional(),
    minOrderValue: nonNegativeBigIntSchema.optional(),
    maxDiscountAmt: positiveBigIntSchema.nullable().optional(),
    applicableStartTime: timeOfDaySchema.nullable().optional(),
    applicableEndTime: timeOfDaySchema.nullable().optional(),
    totalUsageLimit: z.coerce.number().int().positive('Tổng lượt dùng phải lớn hơn 0').optional(),
    userUsageLimit: z.coerce.number().int().positive('Giới hạn mỗi user phải lớn hơn 0').optional(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần ít nhất một trường để cập nhật',
  })

export const validateVoucherBodySchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập mã voucher')
    .max(50)
    .transform((val) => val.toUpperCase()),
  targetType: z.enum(['BOOKING', 'ORDER', 'SPLIT_SHARE']),
  orderAmount: positiveBigIntSchema,
  shopId: z.coerce.number().int().positive().optional(),
  slotStartTime: timeOfDaySchema.optional(),
  slotEndTime: timeOfDaySchema.optional(),
})

export const listEligibleVouchersQuerySchema = z.object({
  targetType: z.enum(['BOOKING', 'ORDER', 'SPLIT_SHARE']),
  orderAmount: nonNegativeBigIntSchema.default(0n),
  shopId: z.coerce.number().int().positive().optional(),
  slotStartTime: timeOfDaySchema.optional(),
  slotEndTime: timeOfDaySchema.optional(),
})

export type VoucherParamsInput = z.infer<typeof voucherParamsSchema>
export type ListVouchersQueryInput = z.infer<typeof listVouchersQuerySchema>
export type ListEligibleVouchersQueryInput = z.infer<
  typeof listEligibleVouchersQuerySchema
>
export type CreateVoucherBodyInput = z.infer<typeof createVoucherBodySchema>
export type UpdateVoucherBodyInput = z.infer<typeof updateVoucherBodySchema>
export type ValidateVoucherBodyInput = z.infer<typeof validateVoucherBodySchema>
