import { z } from 'zod'
import {
  ProductBusinessType,
  ProductStatus,
  SportType,
} from '@/generated/prisma/client'
import { PAGINATION_DEFAULT } from '@/common/constants'
import { httpUrlSchema } from '@/common/schemas'

const nonNegativeBigIntSchema = z
  .union([
    z.bigint(),
    z.number().int('Giá trị phải là số nguyên').nonnegative('Giá trị không được âm'),
    z.string().trim().regex(/^\d+$/, 'Giá trị tiền phải là số nguyên không âm'),
  ])
  .transform((val) => BigInt(val))
  .refine((val) => val >= 0n, 'Giá trị không được âm')

const booleanQuerySchema = z
  .enum(['true', 'false'])
  .transform((val) => val === 'true')
  .optional()

export const productSeoMetadataSchema = z.object({
  metaTitle: z.string().trim().max(160).optional(),
  metaDescription: z.string().trim().max(320).optional(),
  keywords: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  ogImage: httpUrlSchema('ogImage phải là URL http/https hợp lệ').optional(),
})

export const productIdParamsSchema = z.object({
  productId: z.coerce.number().int().positive('productId phải là số nguyên dương'),
})

export const productSlugParamsSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2, 'Slug không hợp lệ')
    .max(270, 'Slug tối đa 270 ký tự')
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug chỉ gồm chữ thường, số và dấu gạch ngang'),
})

export const listProductsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(PAGINATION_DEFAULT.MAX_LIMIT)
    .default(PAGINATION_DEFAULT.LIMIT),
  shopId: z.coerce.number().int().positive().optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  sportType: z.enum(SportType).optional(),
  businessType: z.enum(ProductBusinessType).optional(),
  status: z.enum(ProductStatus).optional(),
  brandName: z.string().trim().max(100).optional(),
  minPrice: nonNegativeBigIntSchema.optional(),
  maxPrice: nonNegativeBigIntSchema.optional(),
  sortBy: z
    .enum(['newest', 'price_asc', 'price_desc', 'rating_desc'])
    .optional()
    .default('newest'),
  includeAll: booleanQuerySchema,
  search: z.string().trim().max(200).optional(),
})

export const createProductBodySchema = z.object({
  shopId: z.coerce.number().int().positive().optional(),
  categoryId: z.coerce.number().int().positive('categoryId phải là số nguyên dương'),
  brandName: z
    .string()
    .trim()
    .min(1, 'Thương hiệu không được để trống')
    .max(100, 'Thương hiệu tối đa 100 ký tự'),
  sportType: z.enum(SportType).nullable().optional(),
  name: z
    .string()
    .trim()
    .min(2, 'Tên sản phẩm tối thiểu 2 ký tự')
    .max(250, 'Tên sản phẩm tối đa 250 ký tự'),
  slug: z
    .string()
    .trim()
    .min(2, 'Slug tối thiểu 2 ký tự')
    .max(270, 'Slug tối đa 270 ký tự')
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug chỉ gồm chữ thường, số và dấu gạch ngang')
    .optional(),
  specs: z.string().trim().max(150, 'Quy cách tối đa 150 ký tự').nullable().optional(),
  businessType: z.enum(ProductBusinessType),
  salePrice: nonNegativeBigIntSchema.default(0n),
  onlineStockQty: z.coerce
    .number()
    .int('Tồn kho phải là số nguyên')
    .nonnegative('Tồn kho không được âm')
    .default(0),
  isSellOnline: z.boolean().optional().default(true),
  description: z.string().trim().min(5, 'Mô tả sản phẩm tối thiểu 5 ký tự'),
  thumbnailUrl: httpUrlSchema('thumbnailUrl phải là URL http/https hợp lệ'),
  imageUrls: z
    .array(httpUrlSchema('URL ảnh không hợp lệ'))
    .max(10, 'Tối đa 10 ảnh sản phẩm')
    .optional()
    .default([]),
  seoMetadata: productSeoMetadataSchema.optional(),
  status: z.enum(ProductStatus).optional().default(ProductStatus.ACTIVE),
})

export const updateProductBodySchema = createProductBodySchema
  .omit({ shopId: true })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần ít nhất một trường để cập nhật',
  })

export type ProductIdParamsInput = z.infer<typeof productIdParamsSchema>
export type ProductSlugParamsInput = z.infer<typeof productSlugParamsSchema>
export type ListProductsQueryInput = z.infer<typeof listProductsQuerySchema>
export type CreateProductBodyInput = z.infer<typeof createProductBodySchema>
export type UpdateProductBodyInput = z.infer<typeof updateProductBodySchema>
