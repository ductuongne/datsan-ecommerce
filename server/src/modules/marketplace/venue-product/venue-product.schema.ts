import { z } from 'zod'
import { ProductBusinessType } from '@/generated/prisma/client'
import { PAGINATION_DEFAULT } from '@/common/constants'

const positiveBigIntSchema = z
  .union([
    z.bigint(),
    z.number().int('Giá trị phải là số nguyên').positive('Giá trị phải lớn hơn 0'),
    z.string().trim().regex(/^\d+$/, 'Giá trị tiền phải là số nguyên dương'),
  ])
  .transform((val) => BigInt(val))
  .refine((val) => val > 0n, 'Giá trị phải lớn hơn 0')

const booleanQuerySchema = z
  .enum(['true', 'false'])
  .transform((val) => val === 'true')
  .optional()

export const venueIdParamsSchema = z.object({
  venueId: z.coerce.number().int().positive('venueId phải là số nguyên dương'),
})

export const venueProductIdParamsSchema = z.object({
  venueProductId: z.coerce
    .number()
    .int()
    .positive('venueProductId phải là số nguyên dương'),
})

export const listVenueProductsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(PAGINATION_DEFAULT.MAX_LIMIT)
    .default(PAGINATION_DEFAULT.LIMIT),
  businessType: z.enum(ProductBusinessType).optional(),
  includeUnavailable: booleanQuerySchema,
  search: z.string().trim().max(200).optional(),
})

export const assignVenueProductBodySchema = z.object({
  venueId: z.coerce.number().int().positive('venueId phải là số nguyên dương'),
  productId: z.coerce.number().int().positive('productId phải là số nguyên dương'),
  venueStockQty: z.coerce
    .number()
    .int('Tồn kho bán tại sân phải là số nguyên')
    .nonnegative('Tồn kho bán tại sân không được âm')
    .default(0),
  rentalStockQty: z.coerce
    .number()
    .int('Tồn kho cho thuê phải là số nguyên')
    .nonnegative('Tồn kho cho thuê không được âm')
    .default(0),
  venueSalePrice: positiveBigIntSchema.nullable().optional(),
  rentalPricePerSlot: positiveBigIntSchema.nullable().optional(),
  isAvailable: z.boolean().optional().default(true),
})

export const updateVenueProductBodySchema = z
  .object({
    venueStockQty: z.coerce
      .number()
      .int('Tồn kho bán tại sân phải là số nguyên')
      .nonnegative('Tồn kho bán tại sân không được âm')
      .optional(),
    rentalStockQty: z.coerce
      .number()
      .int('Tồn kho cho thuê phải là số nguyên')
      .nonnegative('Tồn kho cho thuê không được âm')
      .optional(),
    venueSalePrice: positiveBigIntSchema.nullable().optional(),
    rentalPricePerSlot: positiveBigIntSchema.nullable().optional(),
    isAvailable: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần ít nhất một trường để cập nhật',
  })

export type VenueIdParamsInput = z.infer<typeof venueIdParamsSchema>
export type VenueProductIdParamsInput = z.infer<typeof venueProductIdParamsSchema>
export type ListVenueProductsQueryInput = z.infer<typeof listVenueProductsQuerySchema>
export type AssignVenueProductBodyInput = z.infer<typeof assignVenueProductBodySchema>
export type UpdateVenueProductBodyInput = z.infer<typeof updateVenueProductBodySchema>
