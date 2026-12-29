import { z } from 'zod'
import { EventType, SportType } from '@/generated/prisma/client'
import { PAGINATION_DEFAULT } from '@/common/constants'

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/
const MAX_ANALYTICS_RANGE_MS = 366 * 24 * 60 * 60 * 1000

const emptyToUndefined = (val: unknown): unknown =>
  typeof val === 'string' && val.trim() === '' ? undefined : val

function validateAnalyticsDateRange(
  data: { from?: Date; to?: Date },
  ctx: z.RefinementCtx,
): void {
  if (!data.from || !data.to) return
  if (data.from > data.to) {
    ctx.addIssue({
      code: 'custom',
      path: ['to'],
      message: 'Ngày kết thúc (to) phải lớn hơn hoặc bằng ngày bắt đầu (from)',
    })
    return
  }
  if (data.to.getTime() - data.from.getTime() > MAX_ANALYTICS_RANGE_MS) {
    ctx.addIssue({
      code: 'custom',
      path: ['to'],
      message: 'Khoảng thời gian thống kê tối đa là 366 ngày',
    })
  }
}

const createAnalyticsDateSchema = (boundary: 'start' | 'end') =>
  z.preprocess(
    emptyToUndefined,
    z
      .union([z.date(), z.string().trim()])
      .transform((raw, ctx): Date => {
        if (raw instanceof Date) {
          if (!Number.isNaN(raw.getTime())) return raw
          ctx.addIssue({ code: 'custom', message: 'Ngày không hợp lệ' })
          return z.NEVER
        }
        if (DATE_ONLY_REGEX.test(raw)) {
          const check = new Date(`${raw}T00:00:00.000Z`)
          if (
            Number.isNaN(check.getTime()) ||
            !check.toISOString().startsWith(raw)
          ) {
            ctx.addIssue({ code: 'custom', message: 'Ngày không hợp lệ' })
            return z.NEVER
          }
          const suffix =
            boundary === 'start' ? 'T00:00:00.000+07:00' : 'T23:59:59.999+07:00'
          return new Date(`${raw}${suffix}`)
        }
        const parsed = new Date(raw)
        if (!Number.isNaN(parsed.getTime())) return parsed
        ctx.addIssue({
          code: 'custom',
          message:
            'Định dạng thời gian không hợp lệ (YYYY-MM-DD hoặc ISO 8601)',
        })
        return z.NEVER
      })
      .optional(),
  )

const CLIENT_TRACKABLE_EVENTS = [
  EventType.PAGE_VIEW,
  EventType.SEARCH_VENUE,
  EventType.VIEW_VENUE,
  EventType.VIEW_PRODUCT,
  EventType.CLICK_REFERRAL,
  EventType.ADD_TO_CART,
  EventType.BEGIN_CHECKOUT,
] as const

export const trackEventBodySchema = z.object({
  sessionId: z
    .string()
    .trim()
    .min(4, 'sessionId tối thiểu 4 ký tự')
    .max(120, 'sessionId tối đa 120 ký tự'),
  eventType: z.enum(CLIENT_TRACKABLE_EVENTS),
  pageUrl: z
    .string()
    .trim()
    .min(1, 'pageUrl không được để trống')
    .max(500, 'pageUrl tối đa 500 ký tự')
    .refine(
      (val) => /^\/(?![/\\])/.test(val),
      'pageUrl phải là đường dẫn nội bộ hợp lệ bắt đầu bằng /',
    ),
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
    from: createAnalyticsDateSchema('start'),
    to: createAnalyticsDateSchema('end'),
    venueId: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional()),
    district: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
    sportType: z.preprocess(emptyToUndefined, z.enum(SportType).optional()),
    utmSource: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
  })
  .superRefine(validateAnalyticsDateRange)

export const revenueBreakdownQuerySchema = dashboardFilterQuerySchema.and(
  z.object({
    granularity: z.enum(['day', 'month']).optional().default('month'),
  }),
)

export const heatmapQuerySchema = dashboardFilterQuerySchema.and(
  z.object({
    dateField: z.enum(['bookingDate', 'createdAt']).optional().default('bookingDate'),
  }),
)

export const funnelQuerySchema = z
  .object({
    from: createAnalyticsDateSchema('start'),
    to: createAnalyticsDateSchema('end'),
    utmSource: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
    deviceType: z.preprocess(
      emptyToUndefined,
      z.enum(['desktop', 'mobile', 'tablet', 'other']).optional(),
    ),
    district: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
  })
  .superRefine(validateAnalyticsDateRange)

export const safetyFilterQuerySchema = z
  .object({
    from: createAnalyticsDateSchema('start'),
    to: createAnalyticsDateSchema('end'),
  })
  .superRefine(validateAnalyticsDateRange)

export const trafficDailyQuerySchema = z
  .object({
    from: createAnalyticsDateSchema('start'),
    to: createAnalyticsDateSchema('end'),
    utmSource: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
    deviceType: z.preprocess(
      emptyToUndefined,
      z.enum(['desktop', 'mobile', 'tablet', 'other']).optional(),
    ),
  })
  .superRefine(validateAnalyticsDateRange)

export const recentEventsQuerySchema = z
  .object({
    from: createAnalyticsDateSchema('start'),
    to: createAnalyticsDateSchema('end'),
    utmSource: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
    eventType: z.preprocess(emptyToUndefined, z.enum(EventType).optional()),
    deviceType: z.preprocess(
      emptyToUndefined,
      z.enum(['desktop', 'mobile', 'tablet', 'other']).optional(),
    ),
    search: z.preprocess(emptyToUndefined, z.string().trim().max(200).optional()),
    page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
    limit: z.coerce
      .number()
      .int()
      .positive()
      .max(PAGINATION_DEFAULT.MAX_LIMIT)
      .default(20),
  })
  .superRefine(validateAnalyticsDateRange)

export type TrackEventBodyInput = z.infer<typeof trackEventBodySchema>
export type DashboardFilterQueryInput = z.infer<typeof dashboardFilterQuerySchema>
export type RevenueBreakdownQueryInput = z.infer<typeof revenueBreakdownQuerySchema>
export type HeatmapQueryInput = z.infer<typeof heatmapQuerySchema>
export type FunnelQueryInput = z.infer<typeof funnelQuerySchema>
export type SafetyFilterQueryInput = z.infer<typeof safetyFilterQuerySchema>
export type TrafficDailyQueryInput = z.infer<typeof trafficDailyQuerySchema>
export type RecentEventsQueryInput = z.infer<typeof recentEventsQuerySchema>
