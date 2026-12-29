import type { Request } from 'express'
import {
  EventType,
  PaymentStatus,
  SecurityActionType,
  SeverityLevel,
  UserRole,
} from '@/generated/prisma/client'
import { incrWithTtl } from '@/database/redis'
import { SECURITY_CONSTANTS } from '@/common/constants'
import { normalizeLocationName, resolveVietnamProvince } from '@/common/constants/districts'
import { ForbiddenError, NotFoundError } from '@/common/errors'
import { extractClientIp } from '@/common/helpers'
import { createLogger } from '@/common/logger'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import { notifyAdmins } from '@/modules/engage-promo/notification/notification.service'
import { normalizePrivacyPreferences } from '@/modules/identity/user/user.schema'
import * as analyticsRepo from './analytics.repo'
import type {
  DashboardFilterQueryInput,
  FunnelQueryInput,
  HeatmapQueryInput,
  RecentEventsQueryInput,
  RevenueBreakdownQueryInput,
  SafetyFilterQueryInput,
  TrackEventBodyInput,
  TrafficDailyQueryInput,
} from './analytics.schema'

const logger = createLogger('AnalyticsService')

const DEFAULT_LOOKBACK_DAYS = 90
const CLICK_RATE_WINDOW_SECONDS = 60

export interface AnalyticsActor {
  userId: number
  role: UserRole
}

function resolveDateRange(from?: Date, to?: Date): { from: Date; to: Date } {
  const effectiveTo = to ?? new Date()
  const effectiveFrom =
    from ?? new Date(effectiveTo.getTime() - DEFAULT_LOOKBACK_DAYS * 24 * 60 * 60 * 1000)
  return { from: effectiveFrom, to: effectiveTo }
}

function toRatePercent(numerator: number, denominator: number): number {
  if (denominator <= 0) {
    return 0
  }
  return Math.round((numerator / denominator) * 10_000) / 100
}

async function buildScopeFilter(
  query: DashboardFilterQueryInput,
  actor: AnalyticsActor,
  req?: Request,
): Promise<analyticsRepo.AnalyticsScopeFilter> {
  const { from, to } = resolveDateRange(query.from, query.to)
  const district = query.district ? normalizeLocationName(query.district) : undefined

  if (actor.role === UserRole.PARTNER && query.venueId !== undefined) {
    const venue = await analyticsRepo.findVenueOwnerById(query.venueId)
    if (!venue) {
      throw new NotFoundError(`Cụm sân #${query.venueId} không tồn tại`)
    }
    if (venue.ownerId !== actor.userId) {
      if (req) {
        await recordSecurityAuditLog({
          req,
          actionType: SecurityActionType.ABAC_DENIED,
          targetEntity: 'Venue',
          targetId: query.venueId,
          details: `Partner #${actor.userId} attempted unauthorized analytics access on Venue #${query.venueId} owned by User #${venue.ownerId}`,
          severity: SeverityLevel.WARNING,
          userId: actor.userId,
        })
      }
      throw new ForbiddenError('Bạn chỉ được xem thống kê cụm sân thuộc sở hữu của mình')
    }
  }

  return {
    from,
    to,
    ownerId: actor.role === UserRole.PARTNER ? actor.userId : undefined,
    venueId: query.venueId,
    district,
    sportType: query.sportType,
    utmSource: query.utmSource,
  }
}

export async function trackEvent(
  input: TrackEventBodyInput,
  req: Request,
  userId?: number,
) {
  if (userId !== undefined) {
    const userPrefRow = await analyticsRepo.findUserPrivacyPreferencesById(userId)
    const prefs = normalizePrivacyPreferences(userPrefRow?.privacyPreferences)
    if (!prefs.analyticsTracking) {
      return {
        id: null,
        sessionId: input.sessionId,
        eventType: input.eventType,
        isSuspiciousClick: false,
        skipped: true,
        createdAt: new Date(),
      }
    }
  }

  const ipAddress = extractClientIp(req.headers['x-forwarded-for'], req.ip).slice(0, 45)
  let isSuspiciousClick = false

  try {
    const rateKey = `analytics:ip:events:${ipAddress}`
    const countInMinute = await incrWithTtl(rateKey, CLICK_RATE_WINDOW_SECONDS)
    if (countInMinute >= SECURITY_CONSTANTS.SUSPICIOUS_CLICK_THRESHOLD_PER_MIN) {
      isSuspiciousClick = true
    }
  } catch (err) {
    logger.warn({ err, ipAddress }, 'Redis click-rate check unavailable; continuing without flag')
  }

  const searchDistrict = input.searchDistrict
    ? normalizeLocationName(input.searchDistrict)
    : null

  return analyticsRepo.createTrafficEventLog({
    userId: userId ?? null,
    sessionId: input.sessionId,
    eventType: input.eventType,
    pageUrl: input.pageUrl,
    targetEntityType: input.targetEntityType ?? null,
    targetEntityId: input.targetEntityId ?? null,
    utmSource: input.utmSource ?? null,
    utmMedium: input.utmMedium ?? null,
    utmCampaign: input.utmCampaign ?? null,
    deviceType: input.deviceType ?? null,
    ipAddress,
    userLatitude: input.userLatitude ?? null,
    userLongitude: input.userLongitude ?? null,
    searchDistrict,
    isSuspiciousClick,
  })
}

export async function getOverview(
  query: DashboardFilterQueryInput,
  actor: AnalyticsActor,
  req?: Request,
) {
  const filter = await buildScopeFilter(query, actor, req)
  const canScopeTraffic =
    actor.role === UserRole.ADMIN && !filter.venueId && !filter.sportType

  const [
    bookingAgg,
    orderAgg,
    trafficSummary,
    funnelSummary,
    returnSummary,
    csatSummary,
    repeatSummary,
    cycleTimeSummary,
  ] = await Promise.all([
    analyticsRepo.findBookingSummary(filter),
    analyticsRepo.findOrderSummary(filter),
    canScopeTraffic
      ? analyticsRepo.findTrafficSummary(
          filter.from,
          filter.to,
          filter.utmSource,
          filter.district,
        )
      : Promise.resolve(null),
    canScopeTraffic
      ? analyticsRepo.findSequentialFunnelCounts({
          from: filter.from,
          to: filter.to,
          utmSource: filter.utmSource,
          district: filter.district,
        })
      : Promise.resolve(null),
    analyticsRepo.findReturnRateSummary(filter),
    analyticsRepo.findCsatSummary(filter),
    analyticsRepo.findRepeatPurchaseSummary(filter),
    analyticsRepo.findOrderCycleTimeSummary(filter),
  ])

  const courtRevenue = bookingAgg._sum.finalAmount ?? 0n
  const bookingCommission = bookingAgg._sum.platformCommission ?? 0n
  const orderRevenue = orderAgg._sum.finalTotal ?? 0n
  const orderCommission = orderAgg._sum.platformCommission ?? 0n
  const totalRevenue = courtRevenue + orderRevenue
  const totalPlatformCommission = bookingCommission + orderCommission
  const totalTransactions = bookingAgg._count._all + orderAgg._count._all
  const averageOrderValue =
    totalTransactions > 0
      ? (totalRevenue + BigInt(totalTransactions) / 2n) / BigInt(totalTransactions)
      : 0n

  const addToCartSessions = funnelSummary?.addToCartSessions ?? 0
  const convertedCartSessions = funnelSummary?.conversionSessions ?? 0
  const abandonedCartSessions =
    addToCartSessions > convertedCartSessions
      ? addToCartSessions - convertedCartSessions
      : 0
  const cartAbandonmentRatePercent =
    addToCartSessions > 0
      ? Math.min(100, toRatePercent(abandonedCartSessions, addToCartSessions))
      : 0

  return {
    period: { from: filter.from, to: filter.to },
    kpis: {
      totalRevenue: totalRevenue.toString(),
      courtRevenue: courtRevenue.toString(),
      orderRevenue: orderRevenue.toString(),
      totalPlatformCommission: totalPlatformCommission.toString(),
      totalBookings: bookingAgg._count._all,
      totalOrders: orderAgg._count._all,
      averageOrderValue: averageOrderValue.toString(),
      returnRatePercent: toRatePercent(
        returnSummary.returnedOrders,
        returnSummary.deliveredOrders,
      ),
      returnedOrders: returnSummary.returnedOrders,
      deliveredOrders: returnSummary.deliveredOrders,
      csatPercent: toRatePercent(
        csatSummary.positiveReviews,
        csatSummary.totalReviews,
      ),
      positiveReviews: csatSummary.positiveReviews,
      totalReviews: csatSummary.totalReviews,
      repeatPurchaseRatePercent: toRatePercent(
        repeatSummary.repeatCustomers,
        repeatSummary.uniqueCustomers,
      ),
      repeatCustomers: repeatSummary.repeatCustomers,
      uniqueCustomers: repeatSummary.uniqueCustomers,
      avgOrderCycleTimeHours: cycleTimeSummary.avgOrderCycleTimeHours,
      cycleTimeSampleCount: cycleTimeSummary.sampleCount,
      ...(trafficSummary
        ? {
            totalEvents: trafficSummary.totalEvents,
            validSessions: trafficSummary.validSessions,
            suspiciousClicks: trafficSummary.suspiciousClicks,
            conversionRatePercent: Math.min(
              100,
              toRatePercent(totalTransactions, trafficSummary.validSessions),
            ),
            cartAbandonmentRatePercent,
            addToCartSessions,
            convertedCartSessions,
          }
        : {}),
    },
  }
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000

function toVnPeriodKey(date: Date, granularity: 'day' | 'month'): string {
  const iso = new Date(date.getTime() + VN_OFFSET_MS).toISOString()
  return granularity === 'day' ? iso.slice(0, 10) : `${iso.slice(0, 7)}-01`
}

export async function getRevenueBreakdown(
  query: RevenueBreakdownQueryInput,
  actor: AnalyticsActor,
  req?: Request,
) {
  const filter = await buildScopeFilter(query, actor, req)
  const { bookings, orders } = await analyticsRepo.findRevenueSourceRecords(filter)

  const buckets = new Map<
    string,
    {
      courtRevenue: bigint
      auxRevenue: bigint
      auxRentalRevenue: bigint
      auxSaleRevenue: bigint
      marketplaceRevenue: bigint
      bookingCount: number
      orderCount: number
    }
  >()

  const getBucket = (key: string) => {
    let entry = buckets.get(key)
    if (!entry) {
      entry = {
        courtRevenue: 0n,
        auxRevenue: 0n,
        auxRentalRevenue: 0n,
        auxSaleRevenue: 0n,
        marketplaceRevenue: 0n,
        bookingCount: 0,
        orderCount: 0,
      }
      buckets.set(key, entry)
    }
    return entry
  }

  for (const b of bookings) {
    const bucket = getBucket(toVnPeriodKey(b.createdAt, query.granularity))
    bucket.courtRevenue += b.finalAmount
    bucket.bookingCount += 1
  }

  for (const o of orders) {
    const bucket = getBucket(toVnPeriodKey(o.createdAt, query.granularity))
    bucket.orderCount += 1
    const refundedTotal = o.items.reduce(
      (sum, it) =>
        sum +
        (it.returnRequests ?? []).reduce((s, r) => s + r.refundAmount, 0n),
      0n,
    )
    const netOrderFinal = o.finalTotal > refundedTotal ? o.finalTotal - refundedTotal : 0n
    if (o.venueId === null) {
      bucket.marketplaceRevenue += netOrderFinal
      continue
    }
    bucket.auxRevenue += netOrderFinal
    let rentalGross = 0n
    for (const it of o.items) {
      if (it.itemType === 'RENTAL') {
        rentalGross += it.unitPrice * BigInt(it.quantity) * BigInt(it.rentalSlots)
      }
    }
    const auxRentalNet =
      o.itemsSubTotal > 0n
        ? (o.finalTotal * rentalGross + o.itemsSubTotal / 2n) / o.itemsSubTotal
        : 0n
    const cappedRentalNet = auxRentalNet > netOrderFinal ? netOrderFinal : auxRentalNet
    bucket.auxRentalRevenue += cappedRentalNet
    bucket.auxSaleRevenue += netOrderFinal - cappedRentalNet
  }

  const series = Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([periodStr, b]) => ({
      period: new Date(`${periodStr}T00:00:00.000Z`),
      courtRevenue: b.courtRevenue.toString(),
      auxRevenue: b.auxRevenue.toString(),
      auxRentalRevenue: b.auxRentalRevenue.toString(),
      auxSaleRevenue: b.auxSaleRevenue.toString(),
      marketplaceRevenue: b.marketplaceRevenue.toString(),
      totalRevenue: (b.courtRevenue + b.auxRevenue + b.marketplaceRevenue).toString(),
      bookingCount: b.bookingCount,
      orderCount: b.orderCount,
    }))

  return {
    granularity: query.granularity,
    period: { from: filter.from, to: filter.to },
    series,
  }
}

export async function getBookingHeatmap(
  query: HeatmapQueryInput,
  actor: AnalyticsActor,
  req?: Request,
) {
  const filter = await buildScopeFilter(query, actor, req)
  const dateField = query.dateField ?? 'bookingDate'
  const [bookings, courtCounts] = await Promise.all([
    analyticsRepo.findHeatmapBookings(filter, dateField),
    analyticsRepo.findAvailableCourtCountsBySport(filter),
  ])

  const cellMap = new Map<
    string,
    {
      sportType: (typeof bookings)[number]['sportType']
      dayOfWeek: number
      hour: number
      categoryCounts: Map<string, number>
      bookings: number
      revenue: bigint
    }
  >()

  for (const b of bookings) {
    const dayOfWeek = b.bookingDate.getUTCDay()
    const hour = b.startTime.getUTCHours()
    const key = `${b.sportType}|${dayOfWeek}|${hour}`
    let cell = cellMap.get(key)
    if (!cell) {
      cell = {
        sportType: b.sportType,
        dayOfWeek,
        hour,
        categoryCounts: new Map(),
        bookings: 0,
        revenue: 0n,
      }
      cellMap.set(key, cell)
    }
    cell.bookings += 1
    cell.revenue += b.finalAmount
    cell.categoryCounts.set(b.slotCategory, (cell.categoryCounts.get(b.slotCategory) ?? 0) + 1)
  }

  const cells = Array.from(cellMap.values())
    .sort((a, b) => a.sportType.localeCompare(b.sportType) || a.dayOfWeek - b.dayOfWeek || a.hour - b.hour)
    .map((cell) => {
      let dominantCategory = 'STANDARD'
      let maxCnt = -1
      for (const [cat, cnt] of cell.categoryCounts.entries()) {
        if (cnt > maxCnt) {
          maxCnt = cnt
          dominantCategory = cat
        }
      }
      return {
        sportType: cell.sportType,
        dayOfWeek: cell.dayOfWeek,
        hour: cell.hour,
        slotCategory: dominantCategory,
        bookings: cell.bookings,
        revenue: cell.revenue.toString(),
      }
    })

  const totalAvailableCourts = courtCounts.reduce((acc, c) => acc + c.courtCount, 0)
  return {
    period: { from: filter.from, to: filter.to },
    dateField,
    totalAvailableCourts,
    courtsBySport: courtCounts,
    cells,
  }
}

export async function getDistrictDensity(
  query: DashboardFilterQueryInput,
  actor: AnalyticsActor,
  req?: Request,
) {
  const filter = await buildScopeFilter(query, actor, req)
  const { bookingRows, orderRows, venueFallbackRows } =
    await analyticsRepo.findDistrictDensityAggregates(filter)

  const venueCoordFallback = new Map(
    venueFallbackRows.map((row) => [row.districtKey, row]),
  )

  const distMap = new Map<
    string,
    {
      district: string
      province: string | null
      bookingCount: number
      courtRevenue: bigint
      orderCount: number
      orderRevenue: bigint
      sumLat: number
      sumLng: number
      coordCount: number
    }
  >()

  const getEntry = (districtKey: string, label: string) => {
    let entry = distMap.get(districtKey)
    if (!entry) {
      entry = {
        district: label || 'Không xác định',
        province: null,
        bookingCount: 0,
        courtRevenue: 0n,
        orderCount: 0,
        orderRevenue: 0n,
        sumLat: 0,
        sumLng: 0,
        coordCount: 0,
      }
      distMap.set(districtKey, entry)
    }
    return entry
  }

  for (const b of bookingRows) {
    const entry = getEntry(b.districtKey, b.district)
    entry.bookingCount += b.bookingCount
    entry.courtRevenue += BigInt(b.courtRevenue || '0')
    if (!entry.province && b.province) entry.province = b.province
    entry.sumLat += b.sumLat
    entry.sumLng += b.sumLng
    entry.coordCount += b.coordCount
  }

  for (const o of orderRows) {
    const entry = getEntry(o.districtKey, o.district)
    entry.orderCount += o.orderCount
    entry.orderRevenue += BigInt(o.orderRevenue || '0')
    if (!entry.province && o.province) entry.province = o.province
    entry.sumLat += o.sumLat
    entry.sumLng += o.sumLng
    entry.coordCount += o.coordCount
  }

  const provinceMap = new Map<
    string,
    {
      province: string
      bookingCount: number
      orderCount: number
      totalRevenue: bigint
    }
  >()

  const districts = Array.from(distMap.entries())
    .map(([key, e]) => {
      const fb = venueCoordFallback.get(key)
      const rawProvince = e.province ?? fb?.province ?? 'Không xác định'
      const province = resolveVietnamProvince(rawProvince) ?? rawProvince
      const avgLat = e.coordCount > 0 ? e.sumLat / e.coordCount : (fb?.avgLat ?? null)
      const avgLng = e.coordCount > 0 ? e.sumLng / e.coordCount : (fb?.avgLng ?? null)
      const totalRevenue = e.courtRevenue + e.orderRevenue

      const pAgg = provinceMap.get(province) ?? {
        province,
        bookingCount: 0,
        orderCount: 0,
        totalRevenue: 0n,
      }
      pAgg.bookingCount += e.bookingCount
      pAgg.orderCount += e.orderCount
      pAgg.totalRevenue += totalRevenue
      provinceMap.set(province, pAgg)

      return {
        district: e.district,
        province,
        bookingCount: e.bookingCount,
        courtRevenue: e.courtRevenue.toString(),
        orderCount: e.orderCount,
        orderRevenue: e.orderRevenue.toString(),
        totalRevenue: totalRevenue.toString(),
        avgLat,
        avgLng,
      }
    })
    .sort((a, b) => {
      const diff = BigInt(b.totalRevenue) - BigInt(a.totalRevenue)
      return diff > 0n ? 1 : diff < 0n ? -1 : 0
    })

  const provinces = Array.from(provinceMap.values())
    .sort((a, b) =>
      b.totalRevenue > a.totalRevenue ? 1 : b.totalRevenue < a.totalRevenue ? -1 : 0,
    )
    .map((p) => ({ ...p, totalRevenue: p.totalRevenue.toString() }))

  return { period: { from: filter.from, to: filter.to }, districts, provinces }
}

export async function getConversionFunnel(query: FunnelQueryInput) {
  const { from, to } = resolveDateRange(query.from, query.to)
  const funnelFilter = {
    from,
    to,
    utmSource: query.utmSource,
    deviceType: query.deviceType,
    district: query.district ? normalizeLocationName(query.district) : undefined,
  }
  const [rows, seq, rawLandingPages] = await Promise.all([
    analyticsRepo.findFunnelEventCounts(funnelFilter),
    analyticsRepo.findSequentialFunnelCounts(funnelFilter),
    analyticsRepo.findTopLandingPages(funnelFilter, 10),
  ])

  const stageDefinitions = [
    {
      stage: 'PAGE_VIEW',
      label: 'Truy cập trang',
      sessions: seq.pageViewSessions,
    },
    {
      stage: 'VIEW_DETAIL',
      label: 'Xem sân / sản phẩm',
      sessions: seq.viewDetailSessions,
    },
    {
      stage: 'ADD_TO_CART',
      label: 'Thêm vào giỏ hàng',
      sessions: seq.addToCartSessions,
    },
    {
      stage: 'BEGIN_CHECKOUT',
      label: 'Bắt đầu thanh toán',
      sessions: seq.beginCheckoutSessions,
    },
    {
      stage: 'CONVERSION',
      label: 'Đặt sân / Mua hàng thành công',
      sessions: seq.conversionSessions,
    },
  ]

  const topSessions = stageDefinitions[0].sessions
  const stages = stageDefinitions.map((item, index) => {
    const prevSessions = index === 0 ? item.sessions : stageDefinitions[index - 1].sessions
    return {
      ...item,
      stepConversionPercent:
        index === 0 ? 100 : toRatePercent(item.sessions, prevSessions),
      overallConversionPercent: toRatePercent(item.sessions, topSessions),
    }
  })

  const landingPages = (rawLandingPages ?? []).map((row) => {
    const engagementRatePercent = toRatePercent(row.engagedSessions, row.sessions)
    const conversionRatePercent = toRatePercent(row.conversions, row.sessions)
    return {
      landingPage: row.landingPage,
      sessions: row.sessions,
      engagedSessions: row.engagedSessions,
      conversions: row.conversions,
      engagementRatePercent,
      conversionRatePercent,
      needsOptimization: row.sessions >= 10 && conversionRatePercent < 2,
    }
  })

  return {
    period: { from, to },
    stages,
    rawByEventType: rows,
    landingPages,
  }
}

function detectDeviceTypeFromUserAgent(ua?: string): 'mobile' | 'tablet' | 'desktop' | null {
  if (!ua || !ua.trim()) return null
  if (/ipad|tablet|playbook|silk/i.test(ua)) return 'tablet'
  if (/mobile|iphone|ipod|android.*mobile|windows phone/i.test(ua)) return 'mobile'
  return 'desktop'
}

export async function recordServerAnalyticsEvent(params: {
  eventType: EventType
  userId?: number | null
  sessionId?: string | null
  pageUrl: string
  targetEntityType?: string | null
  targetEntityId?: number | null
  utmSource?: string | null
  utmMedium?: string | null
  utmCampaign?: string | null
  deviceType?: string | null
  searchDistrict?: string | null
  skipUserAgentDeviceFallback?: boolean
  req?: Request
}): Promise<void> {
  try {
    const ipAddress = params.req
      ? extractClientIp(params.req.headers['x-forwarded-for'], params.req.ip).slice(0, 45)
      : '127.0.0.1'

    let resolvedDeviceType: string | null = params.deviceType ?? null
    const trimmedSessionId = params.sessionId?.trim() ?? ''
    if (!resolvedDeviceType && trimmedSessionId.length > 0) {
      resolvedDeviceType = await analyticsRepo.findLatestDeviceTypeBySessionId(
        trimmedSessionId,
      )
    }
    if (!resolvedDeviceType && !params.skipUserAgentDeviceFallback && params.req) {
      resolvedDeviceType = detectDeviceTypeFromUserAgent(
        typeof params.req.headers['user-agent'] === 'string'
          ? params.req.headers['user-agent']
          : undefined,
      )
    }

    await analyticsRepo.createTrafficEventLog({
      userId: params.userId ?? null,
      sessionId: (
        trimmedSessionId ||
        `srv-${params.targetEntityType ?? 'evt'}-${params.targetEntityId ?? Date.now()}`
      ).slice(0, 120),
      eventType: params.eventType,
      pageUrl: params.pageUrl.slice(0, 500),
      targetEntityType: params.targetEntityType ?? null,
      targetEntityId: params.targetEntityId ?? null,
      utmSource: params.utmSource ?? null,
      utmMedium: params.utmMedium ?? null,
      utmCampaign: params.utmCampaign ?? null,
      deviceType: resolvedDeviceType,
      ipAddress,
      userLatitude: null,
      userLongitude: null,
      searchDistrict: params.searchDistrict
        ? normalizeLocationName(params.searchDistrict)
        : null,
      isSuspiciousClick: false,
    })
  } catch (err) {
    logger.warn(
      { err, eventType: params.eventType },
      'Failed to record server analytics event',
    )
  }
}

export async function getUtmAttribution(
  query: DashboardFilterQueryInput,
  actor: AnalyticsActor,
  req?: Request,
) {
  const filter = await buildScopeFilter(query, actor, req)

  const [
    trafficRows,
    bookingRows,
    orderRows,
    campaignTrafficRows,
    campaignBookingRows,
    campaignOrderRows,
  ] = await Promise.all([
    actor.role === UserRole.ADMIN
      ? analyticsRepo.findUtmTrafficAttribution(filter.from, filter.to, filter.utmSource)
      : Promise.resolve([]),
    analyticsRepo.findUtmBookingAttribution(filter),
    analyticsRepo.findUtmOrderAttribution(filter),
    actor.role === UserRole.ADMIN
      ? analyticsRepo.findUtmCampaignTrafficAttribution(filter.from, filter.to, filter.utmSource)
      : Promise.resolve([]),
    analyticsRepo.findUtmCampaignBookingAttribution(filter),
    analyticsRepo.findUtmCampaignOrderAttribution(filter),
  ])

  const sourceSet = new Set<string>([
    ...trafficRows.map((r) => r.source),
    ...bookingRows.map((r) => r.source),
    ...orderRows.map((r) => r.source),
  ])

  const trafficMap = new Map(trafficRows.map((r) => [r.source, r]))
  const bookingMap = new Map(bookingRows.map((r) => [r.source, r]))
  const orderMap = new Map(orderRows.map((r) => [r.source, r]))

  const sources = Array.from(sourceSet)
    .map((source) => {
      const traffic = trafficMap.get(source)
      const booking = bookingMap.get(source)
      const order = orderMap.get(source)

      const bookingRevenue = BigInt(booking?.revenue ?? '0')
      const orderRevenue = BigInt(order?.revenue ?? '0')
      const totalRevenue = bookingRevenue + orderRevenue
      const bookings = booking?.bookings ?? 0
      const orders = order?.orders ?? 0
      const sessions = traffic?.sessions ?? 0

      return {
        source,
        sessions,
        events: traffic?.events ?? 0,
        suspiciousClicks: traffic?.suspiciousClicks ?? 0,
        bookings,
        orders,
        bookingRevenue: bookingRevenue.toString(),
        orderRevenue: orderRevenue.toString(),
        totalRevenue: totalRevenue.toString(),
        conversionRatePercent: toRatePercent(bookings + orders, sessions),
      }
    })
    .sort((a, b) => {
      const diff = BigInt(b.totalRevenue) - BigInt(a.totalRevenue)
      return diff > 0n ? 1 : diff < 0n ? -1 : b.sessions - a.sessions
    })

  const campaignMap = new Map<
    string,
    {
      source: string
      medium: string
      campaign: string
      sessions: number
      events: number
      suspiciousClicks: number
      bookings: number
      orders: number
      bookingRevenue: bigint
      orderRevenue: bigint
    }
  >()
  const ensureCampaignEntry = (r: { source: string; medium: string; campaign: string }) => {
    const key = JSON.stringify([r.source, r.medium, r.campaign])
    let entry = campaignMap.get(key)
    if (!entry) {
      entry = {
        source: r.source,
        medium: r.medium,
        campaign: r.campaign,
        sessions: 0,
        events: 0,
        suspiciousClicks: 0,
        bookings: 0,
        orders: 0,
        bookingRevenue: 0n,
        orderRevenue: 0n,
      }
      campaignMap.set(key, entry)
    }
    return entry
  }

  for (const row of campaignTrafficRows ?? []) {
    const entry = ensureCampaignEntry(row)
    entry.sessions += row.sessions
    entry.events += row.events
    entry.suspiciousClicks += row.suspiciousClicks
  }
  for (const row of campaignBookingRows ?? []) {
    const entry = ensureCampaignEntry(row)
    entry.bookings += row.bookings
    entry.bookingRevenue += BigInt(row.revenue || '0')
  }
  for (const row of campaignOrderRows ?? []) {
    const entry = ensureCampaignEntry(row)
    entry.orders += row.orders
    entry.orderRevenue += BigInt(row.revenue || '0')
  }

  const campaigns = Array.from(campaignMap.values())
    .map((entry) => {
      const totalRevenue = entry.bookingRevenue + entry.orderRevenue
      return {
        source: entry.source,
        medium: entry.medium,
        campaign: entry.campaign,
        sessions: entry.sessions,
        events: entry.events,
        suspiciousClicks: entry.suspiciousClicks,
        bookings: entry.bookings,
        orders: entry.orders,
        bookingRevenue: entry.bookingRevenue.toString(),
        orderRevenue: entry.orderRevenue.toString(),
        totalRevenue: totalRevenue.toString(),
        conversionRatePercent: toRatePercent(entry.bookings + entry.orders, entry.sessions),
      }
    })
    .sort((a, b) => {
      const diff = BigInt(b.totalRevenue) - BigInt(a.totalRevenue)
      return diff > 0n ? 1 : diff < 0n ? -1 : b.sessions - a.sessions
    })
    .slice(0, 50)

  return {
    period: { from: filter.from, to: filter.to },
    sources,
    campaigns,
  }
}

interface SafetyTrendBucket {
  failedPayments: number
  securityIncidents: number
  cancelledBookings: number
  cancelledOrders: number
  suspiciousClicks: number
}

export async function getOperationalSafety(query: SafetyFilterQueryInput) {
  const { from, to } = resolveDateRange(query.from, query.to)
  const [stats, incidentTimestamps, cancelledByUser] = await Promise.all([
    analyticsRepo.findOperationalSafetyStats(from, to),
    analyticsRepo.findSafetyIncidentTimestamps(from, to),
    analyticsRepo.findCancelledCountsByUser(from, to),
  ])

  const trendMap = new Map<string, SafetyTrendBucket>()
  const bump = (dt: Date, field: keyof SafetyTrendBucket): void => {
    const key = toVnPeriodKey(dt, 'day')
    const cur: SafetyTrendBucket = trendMap.get(key) ?? {
      failedPayments: 0,
      securityIncidents: 0,
      cancelledBookings: 0,
      cancelledOrders: 0,
      suspiciousClicks: 0,
    }
    cur[field] += 1
    trendMap.set(key, cur)
  }

  for (const r of incidentTimestamps.failedPayments) bump(r.createdAt, 'failedPayments')
  for (const r of incidentTimestamps.securityIncidents) bump(r.createdAt, 'securityIncidents')
  for (const r of incidentTimestamps.cancelledBookings) bump(r.createdAt, 'cancelledBookings')
  for (const r of incidentTimestamps.cancelledOrders) bump(r.createdAt, 'cancelledOrders')
  for (const r of incidentTimestamps.suspiciousClicks) bump(r.createdAt, 'suspiciousClicks')

  const dailyTrend = Array.from(trendMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateStr, counts]) => ({ date: dateStr, ...counts }))

  const cancelMap = new Map<number, { cancelledBookings: number; cancelledOrders: number }>()
  for (const b of cancelledByUser.bookingGroups) {
    const cur = cancelMap.get(b.userId) ?? { cancelledBookings: 0, cancelledOrders: 0 }
    cur.cancelledBookings += b._count._all
    cancelMap.set(b.userId, cur)
  }
  for (const o of cancelledByUser.orderGroups) {
    const cur = cancelMap.get(o.userId) ?? { cancelledBookings: 0, cancelledOrders: 0 }
    cur.cancelledOrders += o._count._all
    cancelMap.set(o.userId, cur)
  }

  const topCancelEntries = Array.from(cancelMap.entries())
    .map(([userId, c]) => ({
      userId,
      ...c,
      totalCancelled: c.cancelledBookings + c.cancelledOrders,
    }))
    .sort((a, b) => b.totalCancelled - a.totalCancelled || a.userId - b.userId)
    .slice(0, 10)

  const usersBrief = await analyticsRepo.findUsersBriefByIds(
    topCancelEntries.map((e) => e.userId),
  )
  const userMap = new Map(usersBrief.map((u) => [u.id, u]))
  const topCancellingUsers = topCancelEntries.map((entry) => {
    const u = userMap.get(entry.userId)
    return {
      ...entry,
      fullName: u?.fullName ?? `User #${entry.userId}`,
      email: u?.email ?? '',
      isAbnormal: entry.totalCancelled >= 3,
    }
  })

  const paymentStatusMap = new Map(
    stats.paymentByStatus.map((row) => [row.status, row._count._all]),
  )
  const totalPayments = stats.paymentByStatus.reduce((acc, row) => acc + row._count._all, 0)
  const failedPayments = paymentStatusMap.get(PaymentStatus.FAILED) ?? 0

  return {
    period: { from, to },
    paymentHealth: {
      totalTransactions: totalPayments,
      paidCount: paymentStatusMap.get(PaymentStatus.PAID) ?? 0,
      failedCount: failedPayments,
      pendingCount: paymentStatusMap.get(PaymentStatus.PENDING) ?? 0,
      refundedCount: paymentStatusMap.get(PaymentStatus.REFUNDED) ?? 0,
      failureRatePercent: toRatePercent(failedPayments, totalPayments),
      errorCodeBreakdown: stats.paymentErrorCodes.map((row) => ({
        errorCode: row.errorCode ?? 'UNKNOWN',
        count: row._count._all,
      })),
    },
    securityAudit: {
      byActionType: stats.auditByAction.map((row) => ({
        actionType: row.actionType,
        count: row._count._all,
      })),
      bySeverity: stats.auditBySeverity.map((row) => ({
        severity: row.severity,
        count: row._count._all,
      })),
      topSuspiciousIps: stats.topSuspiciousAuditIps.map((row) => ({
        ipAddress: row.ipAddress,
        incidentCount: row._count._all,
      })),
    },
    cancellationMonitoring: {
      totalBookings: stats.totalBookings,
      cancelledBookings: stats.cancelledBookings,
      bookingCancelRatePercent: toRatePercent(stats.cancelledBookings, stats.totalBookings),
      totalOrders: stats.totalOrders,
      cancelledOrders: stats.cancelledOrders,
      orderCancelRatePercent: toRatePercent(stats.cancelledOrders, stats.totalOrders),
      topCancellingUsers,
    },
    clickFraudMonitoring: {
      totalEvents: stats.totalTrafficEvents,
      suspiciousClicks: stats.suspiciousClickEvents,
      fraudRatePercent: toRatePercent(stats.suspiciousClickEvents, stats.totalTrafficEvents),
      topFraudIps: stats.topFraudClickIps.map((row) => ({
        ipAddress: row.ipAddress,
        suspiciousCount: row._count._all,
      })),
    },
    dailyTrend,
  }
}

export async function getSeoPerformance(query: SafetyFilterQueryInput) {
  const { from, to } = resolveDateRange(query.from, query.to)
  const { articles, blogTrafficLogs, bookingGroups, convertedBookingsByBlogSessions } =
    await analyticsRepo.findSeoPerformanceSources(from, to)

  const bookingByAreaSport = new Map<string, { bookings: number; revenue: bigint }>()
  const bookingByArea = new Map<string, { bookings: number; revenue: bigint }>()

  for (const g of bookingGroups) {
    const distKey = g.district.trim().toLowerCase()
    const rev = g._sum.finalAmount ?? 0n

    const areaSportKey = `${distKey}|${g.sportType}`
    const asCur = bookingByAreaSport.get(areaSportKey) ?? { bookings: 0, revenue: 0n }
    asCur.bookings += g._count._all
    asCur.revenue += rev
    bookingByAreaSport.set(areaSportKey, asCur)

    const aCur = bookingByArea.get(distKey) ?? { bookings: 0, revenue: 0n }
    aCur.bookings += g._count._all
    aCur.revenue += rev
    bookingByArea.set(distKey, aCur)
  }

  const conversionBySession = new Map<string, { count: number; revenue: bigint }>()
  for (const b of convertedBookingsByBlogSessions) {
    if (!b.sessionId) continue
    const cur = conversionBySession.get(b.sessionId) ?? { count: 0, revenue: 0n }
    cur.count += 1
    cur.revenue += b.finalAmount
    conversionBySession.set(b.sessionId, cur)
  }

  const sessionsBySlug = new Map<string, Set<string>>()
  for (const log of blogTrafficLogs) {
    const cleanPath = log.pageUrl.split('#')[0].split('?')[0].replace(/\/+$/, '')
    const slug = cleanPath.split('/').pop()
    if (!slug) continue
    let set = sessionsBySlug.get(slug)
    if (!set) {
      set = new Set()
      sessionsBySlug.set(slug, set)
    }
    set.add(log.sessionId)
  }

  const items = articles.map((article) => {
    const distKey = article.targetDistrict.trim().toLowerCase()
    const areaStats = article.sportType
      ? bookingByAreaSport.get(`${distKey}|${article.sportType}`)
      : bookingByArea.get(distKey)

    const articleSessions = sessionsBySlug.get(article.slug) ?? new Set<string>()
    let attributedBookings = 0
    let attributedRevenue = 0n
    for (const sid of articleSessions) {
      const conv = conversionBySession.get(sid)
      if (conv) {
        attributedBookings += conv.count
        attributedRevenue += conv.revenue
      }
    }

    return {
      id: article.id,
      title: article.title,
      slug: article.slug,
      targetDistrict: article.targetDistrict,
      sportType: article.sportType,
      viewCount: article.viewCount,
      publishedAt: article.publishedAt,
      trackedSessions: articleSessions.size,
      attributedBookings,
      attributedRevenue: attributedRevenue.toString(),
      areaBookings: areaStats?.bookings ?? 0,
      areaRevenue: (areaStats?.revenue ?? 0n).toString(),
    }
  })

  const validPublishedSessions = new Set<string>()
  for (const article of articles) {
    for (const sid of sessionsBySlug.get(article.slug) ?? []) {
      validPublishedSessions.add(sid)
    }
  }
  const countedBookingIds = new Set<number>()
  let uniqueAttributedBookings = 0
  let uniqueAttributedRevenue = 0n
  for (const b of convertedBookingsByBlogSessions) {
    if (!b.sessionId || !validPublishedSessions.has(b.sessionId)) continue
    if (countedBookingIds.has(b.id)) continue
    countedBookingIds.add(b.id)
    uniqueAttributedBookings += 1
    uniqueAttributedRevenue += b.finalAmount
  }

  return {
    period: { from, to },
    totalArticles: items.length,
    totalViews: items.reduce((sum, a) => sum + a.viewCount, 0),
    attributedSummary: {
      bookings: uniqueAttributedBookings,
      revenue: uniqueAttributedRevenue.toString(),
    },
    articles: items,
  }
}

export async function getDailyTraffic(query: TrafficDailyQueryInput) {
  const { from, to } = resolveDateRange(query.from, query.to)
  const { summary, series } = await analyticsRepo.findDailyTrafficStats({
    from,
    to,
    utmSource: query.utmSource,
    deviceType: query.deviceType,
  })
  return {
    period: { from, to },
    summary,
    series,
  }
}

export async function getCustomerAnalytics(query: SafetyFilterQueryInput) {
  const { from, to } = resolveDateRange(query.from, query.to)
  const { summary, newBuyersSeries, topSpenders } =
    await analyticsRepo.findCustomerAnalytics(from, to)
  return {
    period: { from, to },
    summary: {
      ...summary,
      repeatRatePercent: toRatePercent(summary.repeatBuyers, summary.totalBuyers),
    },
    newBuyersSeries,
    topSpenders,
  }
}

/**
 * Cross-module hook (gọi từ queues/fraud-click-detector.queue.ts):
 * Quét cửa sổ thời gian gần nhất, gắn cờ `isSuspiciousClick = true` cho các IP vượt ngưỡng.
 */
export async function scanAndFlagSuspiciousClicks(params?: {
  windowMinutes?: number
  threshold?: number
}) {
  const windowMinutes = params?.windowMinutes ?? 1
  const threshold =
    params?.threshold ?? SECURITY_CONSTANTS.SUSPICIOUS_CLICK_THRESHOLD_PER_MIN
  const since = new Date(Date.now() - windowMinutes * 60 * 1000)

  const suspiciousRows = await analyticsRepo.findSuspiciousIpsInWindow(since, threshold)
  if (suspiciousRows.length === 0) {
    return { flaggedIpCount: 0, flaggedEventCount: 0, ips: [] as string[] }
  }

  const ips = suspiciousRows.map((row) => row.ipAddress)
  const updated = await analyticsRepo.markEventsSuspiciousByIps(ips, since)

  if (updated.count > 0) {
    notifyAdmins({
      type: 'SYSTEM_ALERT',
      title: 'Cảnh báo phát hiện click ảo bất thường',
      message: `Hệ thống vừa gắn cờ ${updated.count} sự kiện nghi ngờ từ ${ips.length} địa chỉ IP`,
      data: { flaggedIpCount: ips.length, flaggedEventCount: updated.count },
    })
  }

  return {
    flaggedIpCount: ips.length,
    flaggedEventCount: updated.count,
    ips,
  }
}

function extractPathSlug(
  pageUrl: string,
): { kind: 'Product' | 'Venue'; slug: string } | null {
  const cleanPath = (pageUrl.split('#')[0] ?? '').split('?')[0]?.replace(/\/+$/, '') ?? ''
  const productMatch = /^\/shop\/product\/([^/]+)$/.exec(cleanPath)
  if (productMatch?.[1]) {
    try {
      return { kind: 'Product', slug: decodeURIComponent(productMatch[1]) }
    } catch {
      return { kind: 'Product', slug: productMatch[1] }
    }
  }
  const venueMatch = /^\/san\/([^/]+)$/.exec(cleanPath)
  if (venueMatch?.[1] && venueMatch[1] !== 'khu-vuc') {
    try {
      return { kind: 'Venue', slug: decodeURIComponent(venueMatch[1]) }
    } catch {
      return { kind: 'Venue', slug: venueMatch[1] }
    }
  }
  return null
}

export async function getRecentTrafficEvents(query: RecentEventsQueryInput) {
  const { from, to } = resolveDateRange(query.from, query.to)
  const skip = (query.page - 1) * query.limit

  const { totalItems, items } = await analyticsRepo.findRecentTrafficEvents(
    {
      from,
      to,
      utmSource: query.utmSource,
      eventType: query.eventType,
      deviceType: query.deviceType,
      search: query.search,
    },
    skip,
    query.limit,
  )

  const productIds = new Set<number>()
  const venueIds = new Set<number>()
  const productSlugs = new Set<string>()
  const venueSlugs = new Set<string>()

  for (const row of items) {
    const entityType = row.targetEntityType?.toLowerCase()
    if (entityType === 'product' && row.targetEntityId) {
      productIds.add(row.targetEntityId)
    } else if (entityType === 'venue' && row.targetEntityId) {
      venueIds.add(row.targetEntityId)
    }
    const slugInfo = extractPathSlug(row.pageUrl)
    if (slugInfo?.kind === 'Product') productSlugs.add(slugInfo.slug)
    if (slugInfo?.kind === 'Venue') venueSlugs.add(slugInfo.slug)
  }

  const [products, venues] = await Promise.all([
    analyticsRepo.findProductsBriefByIdsOrSlugs(
      Array.from(productIds),
      Array.from(productSlugs),
    ),
    analyticsRepo.findVenuesBriefByIdsOrSlugs(
      Array.from(venueIds),
      Array.from(venueSlugs),
    ),
  ])

  const productById = new Map(products.map((p) => [p.id, p]))
  const productBySlug = new Map(products.map((p) => [p.slug, p]))
  const venueById = new Map(venues.map((v) => [v.id, v]))
  const venueBySlug = new Map(venues.map((v) => [v.slug, v]))

  const enrichedItems = items.map((row) => {
    let targetName: string | null = null
    let resolvedEntityType = row.targetEntityType
    const entityType = row.targetEntityType?.toLowerCase()

    if (entityType === 'product' && row.targetEntityId) {
      targetName = productById.get(row.targetEntityId)?.name ?? null
    } else if (entityType === 'venue' && row.targetEntityId) {
      targetName = venueById.get(row.targetEntityId)?.name ?? null
    }

    if (!targetName) {
      const slugInfo = extractPathSlug(row.pageUrl)
      if (slugInfo?.kind === 'Product') {
        targetName = productBySlug.get(slugInfo.slug)?.name ?? null
        resolvedEntityType = resolvedEntityType ?? 'Product'
      } else if (slugInfo?.kind === 'Venue') {
        targetName = venueBySlug.get(slugInfo.slug)?.name ?? null
        resolvedEntityType = resolvedEntityType ?? 'Venue'
      }
    }

    const platform = row.utmSource?.trim().toLowerCase() || 'direct'

    return {
      id: row.id.toString(),
      sessionId: row.sessionId,
      eventType: row.eventType,
      pageUrl: row.pageUrl,
      platform,
      utmMedium: row.utmMedium,
      utmCampaign: row.utmCampaign,
      deviceType: row.deviceType,
      searchDistrict: row.searchDistrict,
      targetEntityType: resolvedEntityType,
      targetEntityId: row.targetEntityId,
      targetName,
      user: row.user,
      createdAt: row.createdAt,
    }
  })

  return {
    items: enrichedItems,
    pagination: {
      page: query.page,
      limit: query.limit,
      totalItems,
    },
  }
}
