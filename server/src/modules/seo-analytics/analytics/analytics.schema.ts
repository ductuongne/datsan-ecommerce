import { z } from 'zod'
import { EventType, SportType } from '@/generated/prisma/client'

export const trackEventBodySchema = z.object({
  sessionId: z
    .string()
    .trim()
    .min(4, 'sessionId tối thiểu 4 ký tự')
    .max(120, 'sessionId tối đa 120 ký tự'),
  eventType: z.enum(EventType),
  pageUrl: z
    .string()
    .trim()
    .min(1, 'pageUrl không được để trống')
    .max(500, 'pageUrl tối đa 500 ký tự'),
  targetEntityType: z.string().trim().max(50).optional(),
  targetEntityId: z.coerce.number().int().positive().optional(),
  utmSource: z.string().trim().max(100).optional(),
  utmMedium: z.string().trim().max(100).optional(),
  utmCampaign: z.string().trim().max(150).optional(),
  deviceType: z.enum(['desktop', 'mobile', 'tablet', 'other']).optional(),
  userLatitude: z.coerce.number().min(-90).max(90).optional(),
  userLongitude: z.coerce.number().min(-180).max(180).optional(),
  searchDistrict: z.string().trim().max(100).optional(),
})

export const dashboardFilterQuerySchema = z
  .object({
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    venueId: z.coerce.number().int().positive().optional(),
    district: z.string().trim().max(100).optional(),
    sportType: z.enum(SportType).optional(),
    utmSource: z.string().trim().max(100).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.from && data.to && data.from > data.to) {
      ctx.addIssue({
        code: 'custom',
        path: ['to'],
        message: 'Ngày kết thúc (to) phải lớn hơn hoặc bằng ngày bắt đầu (from)',
      })
    }
  })

export const revenueBreakdownQuerySchema = dashboardFilterQuerySchema.and(
  z.object({
    granularity: z.enum(['day', 'month']).optional().default('month'),
  }),
)

export const funnelQuerySchema = z
  .object({
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    utmSource: z.string().trim().max(100).optional(),
    deviceType: z.string().trim().max(50).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.from && data.to && data.from > data.to) {
      ctx.addIssue({
        code: 'custom',
        path: ['to'],
        message: 'Ngày kết thúc (to) phải lớn hơn hoặc bằng ngày bắt đầu (from)',
      })
    }
  })

export const safetyFilterQuerySchema = z
  .object({
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.from && data.to && data.from > data.to) {
      ctx.addIssue({
        code: 'custom',
        path: ['to'],
        message: 'Ngày kết thúc (to) phải lớn hơn hoặc bằng ngày bắt đầu (from)',
      })
    }
  })

export type TrackEventBodyInput = z.infer<typeof trackEventBodySchema>
export type DashboardFilterQueryInput = z.infer<typeof dashboardFilterQuerySchema>
export type RevenueBreakdownQueryInput = z.infer<typeof revenueBreakdownQuerySchema>
export type FunnelQueryInput = z.infer<typeof funnelQuerySchema>
export type SafetyFilterQueryInput = z.infer<typeof safetyFilterQuerySchema>
