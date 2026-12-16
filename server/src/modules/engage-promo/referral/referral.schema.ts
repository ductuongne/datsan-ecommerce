import { z } from 'zod'
import { PAGINATION_DEFAULT } from '@/common/constants'

export const referralCodeParamsSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3, 'Mã giới thiệu không hợp lệ')
    .max(50, 'Mã giới thiệu tối đa 50 ký tự')
    .transform((val) => val.toUpperCase()),
})

export const getMyReferralsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(PAGINATION_DEFAULT.MAX_LIMIT)
    .default(PAGINATION_DEFAULT.LIMIT),
})

export type ReferralCodeParamsInput = z.infer<typeof referralCodeParamsSchema>
export type GetMyReferralsQueryInput = z.infer<typeof getMyReferralsQuerySchema>
