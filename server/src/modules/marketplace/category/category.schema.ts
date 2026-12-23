import { z } from 'zod'
import { httpUrlSchema } from '@/common/schemas'

const booleanQuerySchema = z
  .enum(['true', 'false'])
  .transform((val) => val === 'true')
  .optional()

export const categoryParamsSchema = z.object({
  categoryId: z.coerce.number().int().positive('categoryId phải là số nguyên dương'),
})

export const getCategoriesQuerySchema = z.object({
  parentId: z.coerce.number().int().positive().optional(),
  rootOnly: booleanQuerySchema,
  includeHidden: booleanQuerySchema,
  tree: booleanQuerySchema,
  search: z.string().trim().max(150).optional(),
})

export const createCategoryBodySchema = z.object({
  parentId: z.coerce.number().int().positive().nullable().optional(),
  name: z
    .string()
    .trim()
    .min(2, 'Tên danh mục phải có ít nhất 2 ký tự')
    .max(150, 'Tên danh mục tối đa 150 ký tự'),
  slug: z
    .string()
    .trim()
    .min(2, 'Slug tối thiểu 2 ký tự')
    .max(180, 'Slug tối đa 180 ký tự')
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug chỉ gồm chữ thường, số và dấu gạch ngang')
    .optional(),
  iconUrl: httpUrlSchema('iconUrl không đúng định dạng URL http/https').nullable().optional(),
  isVisible: z.boolean().optional().default(true),
})

export const updateCategoryBodySchema = createCategoryBodySchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần ít nhất một trường để cập nhật',
  })

export type CategoryParamsInput = z.infer<typeof categoryParamsSchema>
export type GetCategoriesQueryInput = z.infer<typeof getCategoriesQuerySchema>
export type CreateCategoryBodyInput = z.infer<typeof createCategoryBodySchema>
export type UpdateCategoryBodyInput = z.infer<typeof updateCategoryBodySchema>
