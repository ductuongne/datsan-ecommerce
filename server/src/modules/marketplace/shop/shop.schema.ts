import { z } from 'zod'
import { ShopStatus } from '@/generated/prisma/client'
import { BOOKING_CONSTANTS, PAGINATION_DEFAULT } from '@/common/constants'
import { httpUrlSchema } from '@/common/schemas'

const TIME_OF_DAY_REGEX = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/
const VIETNAM_PHONE_REGEX = /^(0|\+84)(3|5|7|8|9)[0-9]{8}$/

const booleanQuerySchema = z
  .enum(['true', 'false'])
  .transform((val) => val === 'true')
  .optional()

const timeOfDaySchema = z
  .string()
  .trim()
  .regex(TIME_OF_DAY_REGEX, 'Định dạng giờ phải là HH:mm hoặc HH:mm:ss')

export const shopSeoMetadataSchema = z.object({
  metaTitle: z.string().trim().max(160).optional(),
  metaDescription: z.string().trim().max(320).optional(),
  keywords: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  ogImage: httpUrlSchema('ogImage phải là URL http/https hợp lệ').optional(),
})

export const shopIdParamsSchema = z.object({
  shopId: z.coerce.number().int().positive('shopId phải là số nguyên dương'),
})

export const shopSlugParamsSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2, 'Slug không hợp lệ')
    .max(220, 'Slug tối đa 220 ký tự')
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug chỉ gồm chữ thường, số và dấu gạch ngang'),
})

export const listShopsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(PAGINATION_DEFAULT.MAX_LIMIT)
    .default(PAGINATION_DEFAULT.LIMIT),
  province: z.string().trim().max(100).optional(),
  district: z.string().trim().max(100).optional(),
  allowDelivery: booleanQuerySchema,
  status: z.enum(ShopStatus).optional(),
  includeAll: booleanQuerySchema,
  search: z.string().trim().max(200).optional(),
})

export const nearbyShopsQuerySchema = z.object({
  lat: z.coerce.number().min(-90, 'Vĩ độ không hợp lệ').max(90, 'Vĩ độ không hợp lệ'),
  lng: z.coerce.number().min(-180, 'Kinh độ không hợp lệ').max(180, 'Kinh độ không hợp lệ'),
  radiusMeters: z.coerce
    .number()
    .positive('Bán kính phải lớn hơn 0')
    .max(
      BOOKING_CONSTANTS.MAX_SEARCH_RADIUS_KM * 1000,
      `Bán kính tìm kiếm tối đa ${BOOKING_CONSTANTS.MAX_SEARCH_RADIUS_KM}km`,
    )
    .default(5_000),
  allowDelivery: booleanQuerySchema,
  page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(PAGINATION_DEFAULT.MAX_LIMIT)
    .default(PAGINATION_DEFAULT.LIMIT),
})

export const createShopBodySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Tên cửa hàng tối thiểu 2 ký tự')
    .max(200, 'Tên cửa hàng tối đa 200 ký tự'),
  slug: z
    .string()
    .trim()
    .min(2, 'Slug tối thiểu 2 ký tự')
    .max(220, 'Slug tối đa 220 ký tự')
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug chỉ gồm chữ thường, số và dấu gạch ngang')
    .optional(),
  allowDelivery: z.boolean().optional().default(true),
  phoneNumber: z
    .string()
    .trim()
    .regex(VIETNAM_PHONE_REGEX, 'Số điện thoại Việt Nam không hợp lệ'),
  province: z.string().trim().min(2, 'Tỉnh/Thành phố không hợp lệ').max(100),
  district: z.string().trim().min(2, 'Quận/Huyện không hợp lệ').max(100),
  fullAddress: z
    .string()
    .trim()
    .min(5, 'Địa chỉ chi tiết tối thiểu 5 ký tự')
    .max(300, 'Địa chỉ chi tiết tối đa 300 ký tự'),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  openTime: timeOfDaySchema,
  closeTime: timeOfDaySchema,
  logoUrl: httpUrlSchema('logoUrl phải là URL http/https hợp lệ'),
  seoMetadata: shopSeoMetadataSchema.optional(),
})

export const updateShopBodySchema = createShopBodySchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần ít nhất một trường để cập nhật',
  })

export const updateShopStatusBodySchema = z.object({
  status: z.enum([ShopStatus.ACTIVE, ShopStatus.SUSPENDED]),
  reason: z.string().trim().max(300).optional(),
})

export const updateShopCommissionBodySchema = z.object({
  commissionRate: z.coerce
    .number()
    .min(0, 'Tỷ lệ hoa hồng không được âm')
    .max(100, 'Tỷ lệ hoa hồng tối đa 100%'),
})

export type ShopIdParamsInput = z.infer<typeof shopIdParamsSchema>
export type ShopSlugParamsInput = z.infer<typeof shopSlugParamsSchema>
export type ListShopsQueryInput = z.infer<typeof listShopsQuerySchema>
export type NearbyShopsQueryInput = z.infer<typeof nearbyShopsQuerySchema>
export type CreateShopBodyInput = z.infer<typeof createShopBodySchema>
export type UpdateShopBodyInput = z.infer<typeof updateShopBodySchema>
export type UpdateShopStatusBodyInput = z.infer<typeof updateShopStatusBodySchema>
export type UpdateShopCommissionBodyInput = z.infer<typeof updateShopCommissionBodySchema>
