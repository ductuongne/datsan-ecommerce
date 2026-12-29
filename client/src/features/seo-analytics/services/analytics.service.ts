import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  AnalyticsGranularity,
  AnalyticsOverviewData,
  BookingHeatmapData,
  ConversionFunnelData,
  CustomerAnalyticsData,
  DistrictDensityData,
  OperationalSafetyData,
  RecentTrafficEventItem,
  RecentTrafficEventsQuery,
  RevenueBreakdownData,
  SeoPerformanceResponse,
  TrafficDailyData,
  UtmAttributionData,
} from '@/types/analytics'

export interface AnalyticsRangeParams {
  from: string
  to: string
  venueId?: number
  district?: string
  sportType?: string
  utmSource?: string
  deviceType?: string
}

function buildRangeQs(params: AnalyticsRangeParams, extra?: Record<string, string>): string {
  const qs = new URLSearchParams()
  qs.set('from', params.from)
  qs.set('to', params.to)
  if (params.venueId) qs.set('venueId', String(params.venueId))
  if (params.district) qs.set('district', params.district)
  if (params.sportType) qs.set('sportType', params.sportType)
  if (params.utmSource) qs.set('utmSource', params.utmSource)
  if (params.deviceType) qs.set('deviceType', params.deviceType)
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      qs.set(k, v)
    }
  }
  return qs.toString()
}

export async function getAnalyticsOverview(
  params: AnalyticsRangeParams,
): Promise<AnalyticsOverviewData> {
  const res = await apiFetch<AnalyticsOverviewData>(
    `/seo-analytics/analytics/overview?${buildRangeQs(params)}`,
  )
  return res.data
}

export async function getRevenueBreakdown(
  params: AnalyticsRangeParams,
  granularity: AnalyticsGranularity = 'day',
): Promise<RevenueBreakdownData> {
  const res = await apiFetch<RevenueBreakdownData>(
    `/seo-analytics/analytics/revenue-breakdown?${buildRangeQs(params, { granularity })}`,
  )
  return res.data
}

export async function getDistrictDensity(
  params: AnalyticsRangeParams,
): Promise<DistrictDensityData> {
  const res = await apiFetch<DistrictDensityData>(
    `/seo-analytics/analytics/districts?${buildRangeQs(params)}`,
  )
  return res.data
}

export async function getBookingHeatmap(
  params: AnalyticsRangeParams,
  dateField: 'bookingDate' | 'createdAt' = 'bookingDate',
): Promise<BookingHeatmapData> {
  const res = await apiFetch<BookingHeatmapData>(
    `/seo-analytics/analytics/heatmap?${buildRangeQs(params, { dateField })}`,
  )
  return res.data
}

export async function getConversionFunnel(
  params: AnalyticsRangeParams,
): Promise<ConversionFunnelData> {
  const res = await apiFetch<ConversionFunnelData>(
    `/seo-analytics/analytics/funnel?${buildRangeQs(params)}`,
  )
  return res.data
}

export async function getOperationalSafety(
  params: AnalyticsRangeParams,
): Promise<OperationalSafetyData> {
  const res = await apiFetch<OperationalSafetyData>(
    `/seo-analytics/analytics/operational-safety?${buildRangeQs(params)}`,
  )
  return res.data
}

export async function getUtmAttribution(
  params: AnalyticsRangeParams,
): Promise<UtmAttributionData> {
  const res = await apiFetch<UtmAttributionData>(
    `/seo-analytics/analytics/utm-attribution?${buildRangeQs(params)}`,
  )
  return res.data
}

export async function getSeoPerformance(
  params: Pick<AnalyticsRangeParams, 'from' | 'to'>,
): Promise<SeoPerformanceResponse> {
  const res = await apiFetch<SeoPerformanceResponse>(
    `/seo-analytics/analytics/seo-performance?${buildRangeQs(params)}`,
  )
  return res.data
}

export async function getTrafficDaily(
  params: Pick<AnalyticsRangeParams, 'from' | 'to' | 'utmSource' | 'deviceType'>,
): Promise<TrafficDailyData> {
  const res = await apiFetch<TrafficDailyData>(
    `/seo-analytics/analytics/traffic-daily?${buildRangeQs(params)}`,
  )
  return res.data
}

export async function getCustomerAnalytics(
  params: Pick<AnalyticsRangeParams, 'from' | 'to'>,
): Promise<CustomerAnalyticsData> {
  const res = await apiFetch<CustomerAnalyticsData>(
    `/seo-analytics/analytics/customers?${buildRangeQs(params)}`,
  )
  return res.data
}

export async function getRecentTrafficEvents(
  params: RecentTrafficEventsQuery,
): Promise<ApiSuccessResponse<RecentTrafficEventItem[]>> {
  const qs = new URLSearchParams()
  qs.set('from', params.from)
  qs.set('to', params.to)
  if (params.utmSource) qs.set('utmSource', params.utmSource)
  if (params.eventType) qs.set('eventType', params.eventType)
  if (params.deviceType) qs.set('deviceType', params.deviceType)
  if (params.search) qs.set('search', params.search)
  if (params.page) qs.set('page', String(params.page))
  if (params.limit) qs.set('limit', String(params.limit))
  return apiFetch<RecentTrafficEventItem[]>(
    `/seo-analytics/analytics/recent-events?${qs.toString()}`,
  )
}
