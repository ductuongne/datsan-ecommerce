import { z } from 'zod'
import { SportType, VenueStatus } from '@/generated/prisma/client'
import { BOOKING_CONSTANTS, PAGINATION_DEFAULT } from '@/common/constants'
import {
  isValidVietnamProvince,
  normalizeLocationName,
} from '@/common/constants/districts'

const TIME_OF_DAY_REGEX = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/
const VIETNAM_PHONE_REGEX = /^(0|\+84)(3|5|7|8|9)[0-9]{8}$/
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function timeOfDayToSeconds(time: string): number {
  const parts = time.trim().split(':').map(Number)
  return (parts[0] ?? 0) * 3600 + (parts[1] ?? 0) * 60 + (parts[2] ?? 0)
}

const booleanQuerySchema = z
  .enum(['true', 'false'])
  .transform((val) => val === 'true')
  .optional()

const timeOfDaySchema = z
  .string()
  .trim()
  .regex(TIME_OF_DAY_REGEX, 'Định dạng giờ phải là HH:mm hoặc HH:mm:ss')

export const venueSeoMetadataSchema = z.object({
  metaTitle: z.string().trim().max(160).optional(),
  metaDescription: z.string().trim().max(320).optional(),
  keywords: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  ogImage: z.url('ogImage phải là URL hợp lệ').max(500).optional(),
})

export const venueIdParamSchema = z.object({
  id: z.coerce.number().int().positive('id cụm sân không hợp lệ'),
})

export const venueSlugParamSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2, 'Slug không hợp lệ')
    .max(220, 'Slug tối đa 220 ký tự')
    .regex(SLUG_REGEX, 'Slug chỉ gồm chữ thường, số và dấu gạch ngang'),
})

export const listVenuesQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
    limit: z.coerce
      .number()
      .int()
      .positive()
      .max(PAGINATION_DEFAULT.MAX_LIMIT)
      .default(PAGINATION_DEFAULT.LIMIT),
    province: z.string().trim().max(100).optional(),
    district: z.string().trim().max(100).optional(),
    sportType: z.enum(SportType).optional(),
    search: z.string().trim().max(200).optional(),
    lat: z.coerce.number().min(-90, 'Vĩ độ không hợp lệ').max(90, 'Vĩ độ không hợp lệ').optional(),
    lng: z.coerce.number().min(-180, 'Kinh độ không hợp lệ').max(180, 'Kinh độ không hợp lệ').optional(),
    radiusMeters: z.coerce
      .number()
      .positive('Bán kính phải lớn hơn 0')
      .max(
        BOOKING_CONSTANTS.MAX_SEARCH_RADIUS_KM * 1000,
        `Bán kính tìm kiếm tối đa ${BOOKING_CONSTANTS.MAX_SEARCH_RADIUS_KM}km`,
      )
      .optional()
      .default(5_000),
    status: z.enum(VenueStatus).optional(),
    includeAll: booleanQuerySchema,
  })
  .superRefine((data, ctx) => {
    if ((data.lat !== undefined) !== (data.lng !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: ['lat'],
        message: 'Cần cung cấp cả lat và lng khi tìm theo bán kính',
      })
    }

    if (data.province !== undefined && !isValidVietnamProvince(normalizeLocationName(data.province))) {
      ctx.addIssue({
        code: 'custom',
        path: ['province'],
        message: `Tỉnh/Thành phố "${data.province}" không hợp lệ`,
      })
    }
  })

export const listMyVenuesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(PAGINATION_DEFAULT.MAX_LIMIT)
    .default(PAGINATION_DEFAULT.LIMIT),
  status: z.enum(VenueStatus).optional(),
})

export const createVenueBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Tên cụm sân tối thiểu 2 ký tự')
      .max(200, 'Tên cụm sân tối đa 200 ký tự'),
    slug: z
      .string()
      .trim()
      .min(2, 'Slug tối thiểu 2 ký tự')
      .max(220, 'Slug tối đa 220 ký tự')
      .regex(SLUG_REGEX, 'Slug chỉ gồm chữ thường, số và dấu gạch ngang')
      .optional(),
    description: z
      .string()
      .trim()
      .min(10, 'Mô tả cụm sân tối thiểu 10 ký tự')
      .max(5000, 'Mô tả cụm sân tối đa 5000 ký tự'),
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
    amenities: z.array(z.string().trim().min(1).max(80)).max(30).optional().default([]),
    imageUrls: z
      .array(z.url('URL hình ảnh không hợp lệ').max(500))
      .max(20)
      .optional()
      .default([]),
    seoMetadata: venueSeoMetadataSchema.optional(),
    enableServiceCounter: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    if (!isValidVietnamProvince(normalizeLocationName(data.province))) {
      ctx.addIssue({
        code: 'custom',
        path: ['province'],
        message: `Tỉnh/Thành phố "${data.province}" không hợp lệ`,
      })
    }

    if (timeOfDayToSeconds(data.closeTime) <= timeOfDayToSeconds(data.openTime)) {
      ctx.addIssue({
        code: 'custom',
        path: ['closeTime'],
        message: 'Giờ đóng cửa phải sau giờ mở cửa',
      })
    }
  })

export const updateVenueBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Tên cụm sân tối thiểu 2 ký tự')
      .max(200, 'Tên cụm sân tối đa 200 ký tự')
      .optional(),
    slug: z
      .string()
      .trim()
      .min(2, 'Slug tối thiểu 2 ký tự')
      .max(220, 'Slug tối đa 220 ký tự')
      .regex(SLUG_REGEX, 'Slug chỉ gồm chữ thường, số và dấu gạch ngang')
      .optional(),
    description: z
      .string()
      .trim()
      .min(10, 'Mô tả cụm sân tối thiểu 10 ký tự')
      .max(5000, 'Mô tả cụm sân tối đa 5000 ký tự')
      .optional(),
    phoneNumber: z
      .string()
      .trim()
      .regex(VIETNAM_PHONE_REGEX, 'Số điện thoại Việt Nam không hợp lệ')
      .optional(),
    province: z.string().trim().min(2, 'Tỉnh/Thành phố không hợp lệ').max(100).optional(),
    district: z.string().trim().min(2, 'Quận/Huyện không hợp lệ').max(100).optional(),
    fullAddress: z
      .string()
      .trim()
      .min(5, 'Địa chỉ chi tiết tối thiểu 5 ký tự')
      .max(300, 'Địa chỉ chi tiết tối đa 300 ký tự')
      .optional(),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    openTime: timeOfDaySchema.optional(),
    closeTime: timeOfDaySchema.optional(),
    amenities: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
    imageUrls: z.array(z.url('URL hình ảnh không hợp lệ').max(500)).max(20).optional(),
    seoMetadata: venueSeoMetadataSchema.optional(),
    enableServiceCounter: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần ít nhất một trường để cập nhật',
  })
  .superRefine((data, ctx) => {
    if (
      data.province !== undefined &&
      !isValidVietnamProvince(normalizeLocationName(data.province))
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['province'],
        message: `Tỉnh/Thành phố "${data.province}" không hợp lệ`,
      })
    }

    if (
      data.openTime !== undefined &&
      data.closeTime !== undefined &&
      timeOfDayToSeconds(data.closeTime) <= timeOfDayToSeconds(data.openTime)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['closeTime'],
        message: 'Giờ đóng cửa phải sau giờ mở cửa',
      })
    }
  })

export const adminVenueStatusBodySchema = z.object({
  status: z.enum([VenueStatus.ACTIVE, VenueStatus.SUSPENDED, VenueStatus.REJECTED]),
  reason: z.string().trim().max(300).optional(),
})

export type VenueIdParamInput = z.infer<typeof venueIdParamSchema>
export type VenueSlugParamInput = z.infer<typeof venueSlugParamSchema>
export type ListVenuesQueryInput = z.infer<typeof listVenuesQuerySchema>
export type ListMyVenuesQueryInput = z.infer<typeof listMyVenuesQuerySchema>
export type CreateVenueBodyInput = z.infer<typeof createVenueBodySchema>
export type UpdateVenueBodyInput = z.infer<typeof updateVenueBodySchema>
export type AdminVenueStatusBodyInput = z.infer<typeof adminVenueStatusBodySchema>
