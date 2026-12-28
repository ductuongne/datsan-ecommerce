import { z } from 'zod'
import {
  CourtStatus,
  SportType,
  TimeSlotCategory,
} from '@/generated/prisma/client'

const HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/

export function timeStringToMinutes(time: string): number {
  const parts = time.trim().split(':').map(Number)
  return (parts[0] ?? 0) * 60 + (parts[1] ?? 0)
}

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) {
    return false
  }
  const [year, month, day] = value.split('-').map(Number)
  const utc = new Date(Date.UTC(year, month - 1, day))
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  )
}

const positiveBigIntSchema = z
  .union([
    z.bigint(),
    z.number().int('Giá trị phải là số nguyên').positive('Giá trị phải lớn hơn 0'),
    z
      .string()
      .trim()
      .regex(/^\d+$/, 'Giá trị tiền phải là số nguyên dương'),
  ])
  .transform((val) => BigInt(val))
  .refine((val) => val > 0n, 'Giá sân phải lớn hơn 0')

const positiveMoneyStringSchema = z
  .union([
    z.number().int('Giá tiền phải là số nguyên').positive('Giá tiền phải lớn hơn 0'),
    z
      .string()
      .trim()
      .regex(/^\d+$/, 'Giá tiền phải là số nguyên dương'),
  ])
  .transform((val) => String(val))
  .refine((val) => BigInt(val) > 0n, 'Giá tiền theo khung giờ phải lớn hơn 0')

export const courtPricingRuleSchema = z.object({
  category: z.enum(TimeSlotCategory),
  dayOfWeek: z
    .array(z.number().int().min(0, 'Thứ hợp lệ từ 0 đến 6').max(6, 'Thứ hợp lệ từ 0 đến 6'))
    .min(1, 'dayOfWeek phải có ít nhất 1 ngày')
    .max(7, 'dayOfWeek tối đa 7 ngày')
    .transform((days) => Array.from(new Set(days)).sort((a, b) => a - b))
    .optional(),
  startTime: z
    .string()
    .trim()
    .regex(HH_MM_REGEX, 'startTime phải có định dạng HH:mm'),
  endTime: z
    .string()
    .trim()
    .regex(HH_MM_REGEX, 'endTime phải có định dạng HH:mm'),
  pricePerHour: positiveMoneyStringSchema,
})

const ALL_WEEK_DAYS = [0, 1, 2, 3, 4, 5, 6]

export const pricingRulesSchema = z
  .array(courtPricingRuleSchema)
  .max(50, 'Tối đa 50 khung giờ cấu hình giá')
  .superRefine((rules, ctx) => {
    for (let i = 0; i < rules.length; i++) {
      const startI = timeStringToMinutes(rules[i].startTime)
      const endI = timeStringToMinutes(rules[i].endTime)
      if (startI >= endI) {
        ctx.addIssue({
          code: 'custom',
          path: [i, 'endTime'],
          message: 'Giờ kết thúc phải sau giờ bắt đầu',
        })
      }
    }

    for (let i = 0; i < rules.length; i++) {
      const startI = timeStringToMinutes(rules[i].startTime)
      const endI = timeStringToMinutes(rules[i].endTime)
      const daysI = new Set(rules[i].dayOfWeek ?? ALL_WEEK_DAYS)

      for (let j = i + 1; j < rules.length; j++) {
        const startJ = timeStringToMinutes(rules[j].startTime)
        const endJ = timeStringToMinutes(rules[j].endTime)
        const daysJ = rules[j].dayOfWeek ?? ALL_WEEK_DAYS

        const sharesDay = daysJ.some((d) => daysI.has(d))
        if (sharesDay && startI < endJ && endI > startJ) {
          ctx.addIssue({
            code: 'custom',
            path: [j],
            message: 'Khung giờ cấu hình giá bị chồng lấn với khung giờ khác trong cùng ngày',
          })
        }
      }
    }
  })

export const courtIdParamSchema = z.object({
  id: z.coerce.number().int().positive('id sân không hợp lệ'),
})

export const venueIdParamSchema = z.object({
  venueId: z.coerce.number().int().positive('venueId không hợp lệ'),
})

export const createCourtBodySchema = z.object({
  venueId: z.coerce.number().int().positive('venueId không hợp lệ'),
  sportType: z.enum(SportType),
  name: z
    .string()
    .trim()
    .min(1, 'Tên sân không được để trống')
    .max(150, 'Tên sân tối đa 150 ký tự'),
  surfaceType: z
    .string()
    .trim()
    .min(1, 'Loại mặt sân không được để trống')
    .max(100, 'Loại mặt sân tối đa 100 ký tự'),
  isIndoor: z.boolean().optional().default(false),
  basePricePerHour: positiveBigIntSchema,
  pricingRules: pricingRulesSchema.optional().default([]),
})

export const updateCourtBodySchema = z
  .object({
    sportType: z.enum(SportType).optional(),
    name: z
      .string()
      .trim()
      .min(1, 'Tên sân không được để trống')
      .max(150, 'Tên sân tối đa 150 ký tự')
      .optional(),
    surfaceType: z
      .string()
      .trim()
      .min(1, 'Loại mặt sân không được để trống')
      .max(100, 'Loại mặt sân tối đa 100 ký tự')
      .optional(),
    isIndoor: z.boolean().optional(),
    basePricePerHour: positiveBigIntSchema.optional(),
    pricingRules: pricingRulesSchema.optional(),
    status: z.enum(CourtStatus).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần ít nhất một trường để cập nhật',
  })

export const listVenueCourtsQuerySchema = z.object({
  sportType: z.enum(SportType).optional(),
  includeInactive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
})

export const availabilityQuerySchema = z.object({
  date: z
    .string()
    .trim()
    .refine(isValidIsoDate, 'Ngày phải có định dạng YYYY-MM-DD hợp lệ'),
  sportType: z.enum(SportType).optional(),
  slotDurationMinutes: z.coerce
    .number()
    .int()
    .refine((v) => v === 30 || v === 60, 'Độ dài khung giờ phải là 30 hoặc 60 phút')
    .optional()
    .default(60),
})

export type CourtPricingRule = z.infer<typeof courtPricingRuleSchema>
export type CreateCourtBodyInput = z.infer<typeof createCourtBodySchema>
export type UpdateCourtBodyInput = z.infer<typeof updateCourtBodySchema>
export type ListVenueCourtsQueryInput = z.infer<typeof listVenueCourtsQuerySchema>
export type AvailabilityQueryInput = z.infer<typeof availabilityQuerySchema>
export type CourtIdParamInput = z.infer<typeof courtIdParamSchema>
export type VenueIdParamInput = z.infer<typeof venueIdParamSchema>
