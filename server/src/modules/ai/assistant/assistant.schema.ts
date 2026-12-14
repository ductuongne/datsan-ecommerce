import { z } from 'zod'
import { SportType } from '@/generated/prisma/client'

const positiveBigIntSchema = z
  .union([
    z.bigint(),
    z.number().int('Giá trị phải là số nguyên').positive('Giá trị phải lớn hơn 0'),
    z.string().trim().regex(/^\d+$/, 'Giá trị tiền phải là số nguyên dương'),
  ])
  .transform((val) => BigInt(val))
  .refine((val) => val > 0n, 'Giá trị phải lớn hơn 0')

export const askAssistantBodySchema = z.object({
  chatId: z.coerce.number().int().positive('chatId phải là số nguyên dương').optional(),
  message: z
    .string()
    .trim()
    .min(1, 'Nội dung câu hỏi không được để trống')
    .max(2000, 'Nội dung câu hỏi tối đa 2000 ký tự'),
  context: z
    .object({
      district: z.string().trim().max(100).optional(),
      sportType: z.enum(SportType).optional(),
      maxPrice: positiveBigIntSchema.optional(),
    })
    .optional(),
})

export const recommendationsQuerySchema = z.object({
  sportType: z.enum(SportType).optional(),
  district: z.string().trim().max(100).optional(),
  maxPrice: positiveBigIntSchema.optional(),
  limit: z.coerce.number().int().min(1).max(10).default(5),
})

export type AskAssistantBodyInput = z.infer<typeof askAssistantBodySchema>
export type RecommendationsQueryInput = z.infer<typeof recommendationsQuerySchema>
