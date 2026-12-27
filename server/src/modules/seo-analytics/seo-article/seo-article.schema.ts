import { z } from 'zod'
import { ArticleStatus, SportType } from '@/generated/prisma/client'
import { PAGINATION_DEFAULT } from '@/common/constants'
import { resolveVietnamProvince } from '@/common/constants/districts'
import { httpUrlSchema } from '@/common/schemas'

const booleanQuerySchema = z
  .enum(['true', 'false'])
  .transform((val) => val === 'true')
  .optional()

export const seoMetadataSchema = z.object({
  metaTitle: z.string().trim().max(160).optional(),
  metaDescription: z.string().trim().max(320).optional(),
  keywords: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  ogTitle: z.string().trim().max(160).optional(),
  ogDescription: z.string().trim().max(320).optional(),
  ogImage: httpUrlSchema('ogImage phải là URL http/https hợp lệ').optional(),
  canonicalUrl: httpUrlSchema('canonicalUrl phải là URL http/https hợp lệ').optional(),
})

export const articleIdParamsSchema = z.object({
  articleId: z.coerce.number().int().positive('articleId phải là số nguyên dương'),
})

export const articleSlugParamsSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2, 'Slug không hợp lệ')
    .max(270, 'Slug tối đa 270 ký tự')
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug chỉ gồm chữ thường, số và dấu gạch ngang'),
})

export const listArticlesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(PAGINATION_DEFAULT.MAX_LIMIT)
    .default(PAGINATION_DEFAULT.LIMIT),
  targetDistrict: z.string().trim().max(100).optional(),
  sportType: z.enum(SportType).optional(),
  status: z.enum(ArticleStatus).optional(),
  includeAll: booleanQuerySchema,
  search: z.string().trim().max(200).optional(),
})

export const createArticleBodySchema = z.object({
  targetDistrict: z
    .string()
    .trim()
    .min(2, 'Quận/Huyện mục tiêu tối thiểu 2 ký tự')
    .max(100, 'Quận/Huyện mục tiêu tối đa 100 ký tự'),
  sportType: z.enum(SportType).nullable().optional(),
  title: z
    .string()
    .trim()
    .min(5, 'Tiêu đề bài viết tối thiểu 5 ký tự')
    .max(250, 'Tiêu đề bài viết tối đa 250 ký tự'),
  slug: z
    .string()
    .trim()
    .min(2, 'Slug tối thiểu 2 ký tự')
    .max(270, 'Slug tối đa 270 ký tự')
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug chỉ gồm chữ thường, số và dấu gạch ngang')
    .optional(),
  content: z.string().trim().min(20, 'Nội dung bài viết tối thiểu 20 ký tự'),
  thumbnailUrl: httpUrlSchema('thumbnailUrl phải là URL http/https hợp lệ'),
  seoMetadata: seoMetadataSchema.optional(),
  status: z.enum(ArticleStatus).optional().default(ArticleStatus.DRAFT),
})

export const updateArticleBodySchema = createArticleBodySchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần ít nhất một trường để cập nhật',
  })

export const updateArticleStatusBodySchema = z.object({
  status: z.enum(ArticleStatus),
})

export const seoLandingQuerySchema = z
  .object({
    province: z.string().trim().max(100).optional(),
    district: z.string().trim().min(2, 'Quận/Huyện tối thiểu 2 ký tự').max(100).optional(),
    sportType: z.enum(SportType).optional(),
    limit: z.coerce.number().int().min(1).max(30).default(12),
  })
  .superRefine((data, ctx) => {
    if (data.province !== undefined && resolveVietnamProvince(data.province) === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['province'],
        message: `Tỉnh/Thành phố "${data.province}" không hợp lệ`,
      })
    }
  })

export type SeoLandingQueryInput = z.infer<typeof seoLandingQuerySchema>
export type SeoMetadataInput = z.infer<typeof seoMetadataSchema>
export type ArticleIdParamsInput = z.infer<typeof articleIdParamsSchema>
export type ArticleSlugParamsInput = z.infer<typeof articleSlugParamsSchema>
export type ListArticlesQueryInput = z.infer<typeof listArticlesQuerySchema>
export type CreateArticleBodyInput = z.infer<typeof createArticleBodySchema>
export type UpdateArticleBodyInput = z.infer<typeof updateArticleBodySchema>
export type UpdateArticleStatusBodyInput = z.infer<typeof updateArticleStatusBodySchema>
