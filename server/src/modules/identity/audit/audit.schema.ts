import { z } from 'zod'
import { SecurityActionType, SeverityLevel } from '@/generated/prisma/client'
import { PAGINATION_DEFAULT } from '@/common/constants'

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/

const emptyToUndefined = (value: unknown): unknown => {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined
  }
  return value
}

const createDateQuerySchema = (boundary: 'start' | 'end') =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .transform((raw, ctx): Date => {
        if (DATE_ONLY_REGEX.test(raw)) {
          const check = new Date(`${raw}T00:00:00.000Z`)
          if (Number.isNaN(check.getTime()) || !check.toISOString().startsWith(raw)) {
            ctx.addIssue({
              code: 'custom',
              message: 'Ngày không hợp lệ',
            })
            return z.NEVER
          }
          const suffix = boundary === 'start' ? 'T00:00:00.000+07:00' : 'T23:59:59.999+07:00'
          return new Date(`${raw}${suffix}`)
        }

        if (raw.includes('T')) {
          const parsed = new Date(raw)
          if (!Number.isNaN(parsed.getTime())) {
            return parsed
          }
        }

        ctx.addIssue({
          code: 'custom',
          message: 'Định dạng thời gian không hợp lệ (dùng YYYY-MM-DD hoặc ISO 8601)',
        })
        return z.NEVER
      })
      .optional(),
  )

export const listAuditLogsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(PAGINATION_DEFAULT.PAGE),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(PAGINATION_DEFAULT.MAX_LIMIT)
      .default(20),
    userId: z.preprocess(
      emptyToUndefined,
      z.coerce
        .number()
        .int()
        .positive('userId phải là số nguyên dương')
        .optional(),
    ),
    actionType: z.preprocess(
      emptyToUndefined,
      z.enum(SecurityActionType).optional(),
    ),
    severity: z.preprocess(emptyToUndefined, z.enum(SeverityLevel).optional()),
    from: createDateQuerySchema('start'),
    to: createDateQuerySchema('end'),
  })
  .refine((data) => !(data.from && data.to && data.from > data.to), {
    message: 'Thời gian bắt đầu (from) phải nhỏ hơn hoặc bằng thời gian kết thúc (to)',
    path: ['from'],
  })

export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>
