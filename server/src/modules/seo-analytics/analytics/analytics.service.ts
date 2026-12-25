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
import { normalizeLocationName } from '@/common/constants/districts'
import { ForbiddenError, NotFoundError } from '@/common/errors'
import { extractClientIp } from '@/common/helpers'
import { createLogger } from '@/common/logger'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import { notifyAdmins } from '@/modules/engage-promo/notification/notification.service'
import * as analyticsRepo from './analytics.repo'
import type {
  DashboardFilterQueryInput,
  FunnelQueryInput,
  RevenueBreakdownQueryInput,
  SafetyFilterQueryInput,
  TrackEventBodyInput,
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
    actor.role === UserRole.ADMIN &&
    !filter.venueId &&
    !filter.sportType &&
    !filter.district

  const [bookingAgg, orderAgg, trafficSummary] = await Promise.all([
    analyticsRepo.findBookingSummary(filter),
    analyticsRepo.findOrderSummary(filter),
    canScopeTraffic
      ? analyticsRepo.findTrafficSummary(filter.from, filter.to, filter.utmSource)
      : Promise.resolve(null),
  ])

  const courtRevenue = bookingAgg._sum.finalAmount ?? 0n
  const bookingCommission = bookingAgg._sum.platformCommission ?? 0n
  const orderRevenue = orderAgg._sum.finalTotal ?? 0n
  const orderCommission = orderAgg._sum.platformCommission ?? 0n

  const totalRevenue = courtRevenue + orderRevenue
  const totalPlatformCommission = bookingCommission + orderCommission
  const totalTransactions = bookingAgg._count._all + orderAgg._count._all

  return {
    period: { from: filter.from, to: filter.to },
    kpis: {
      totalRevenue: totalRevenue.toString(),
      courtRevenue: courtRevenue.toString(),
      orderRevenue: orderRevenue.toString(),
      totalPlatformCommission: totalPlatformCommission.toString(),
      totalBookings: bookingAgg._count._all,
      totalOrders: orderAgg._count._all,
      ...(trafficSummary
        ? {
            totalEvents: trafficSummary.totalEvents,
            validSessions: trafficSummary.validSessions,
            suspiciousClicks: trafficSummary.suspiciousClicks,
            conversionRatePercent: Math.min(
              100,
              toRatePercent(totalTransactions, trafficSummary.validSessions),
            ),
          }
        : {}),
    },
  }
}

export async function getRevenueBreakdown(
  query: RevenueBreakdownQueryInput,
  actor: AnalyticsActor,
  req?: Request,
) {
  const filter = await buildScopeFilter(query, actor, req)
  const rows = await analyticsRepo.findRevenueBreakdown(filter, query.granularity)

  const series = rows.map((row) => {
    const courtRev = BigInt(row.courtRevenue)
    const auxRev = BigInt(row.auxRevenue)
    const marketRev = BigInt(row.marketplaceRevenue)
    return {
      period: row.period,
      courtRevenue: courtRev.toString(),
      auxRevenue: auxRev.toString(),
      marketplaceRevenue: marketRev.toString(),
      totalRevenue: (courtRev + auxRev + marketRev).toString(),
      bookingCount: row.bookingCount,
      orderCount: row.orderCount,
    }
  })

  return {
    granularity: query.granularity,
    period: { from: filter.from, to: filter.to },
    series,
  }
}

export async function getBookingHeatmap(
  query: DashboardFilterQueryInput,
  actor: AnalyticsActor,
  req?: Request,
) {
  const filter = await buildScopeFilter(query, actor, req)
  const cells = await analyticsRepo.findBookingHeatmap(filter)

  return {
    period: { from: filter.from, to: filter.to },
    cells,
  }
}

export async function getDistrictDensity(
  query: DashboardFilterQueryInput,
  actor: AnalyticsActor,
  req?: Request,
) {
  const filter = await buildScopeFilter(query, actor, req)
  const rows = await analyticsRepo.findDistrictDensity(filter)

  const districts = rows.map((row) => {
    const courtRev = BigInt(row.courtRevenue)
    const orderRev = BigInt(row.orderRevenue)
    return {
      district: row.district,
      bookingCount: row.bookingCount,
      courtRevenue: courtRev.toString(),
      orderCount: row.orderCount,
      orderRevenue: orderRev.toString(),
      totalRevenue: (courtRev + orderRev).toString(),
      avgLat: row.avgLat ?? null,
      avgLng: row.avgLng ?? null,
    }
  })

  return {
    period: { from: filter.from, to: filter.to },
    districts,
  }
}

export async function getConversionFunnel(query: FunnelQueryInput) {
  const { from, to } = resolveDateRange(query.from, query.to)
  const funnelFilter = {
    from,
    to,
    utmSource: query.utmSource,
    deviceType: query.deviceType,
  }
  const [rows, seq] = await Promise.all([
    analyticsRepo.findFunnelEventCounts(funnelFilter),
    analyticsRepo.findSequentialFunnelCounts(funnelFilter),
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

  return {
    period: { from, to },
    stages,
    rawByEventType: rows,
  }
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
  searchDistrict?: string | null
  req?: Request
}): Promise<void> {
  try {
    const ipAddress = params.req
      ? extractClientIp(params.req.headers['x-forwarded-for'], params.req.ip).slice(0, 45)
      : '127.0.0.1'
    await analyticsRepo.createTrafficEventLog({
      userId: params.userId ?? null,
      sessionId: (
        params.sessionId ||
        `srv-${params.targetEntityType ?? 'evt'}-${params.targetEntityId ?? Date.now()}`
      ).slice(0, 120),
      eventType: params.eventType,
      pageUrl: params.pageUrl.slice(0, 500),
      targetEntityType: params.targetEntityType ?? null,
      targetEntityId: params.targetEntityId ?? null,
      utmSource: params.utmSource ?? null,
      utmMedium: params.utmMedium ?? null,
      utmCampaign: params.utmCampaign ?? null,
      deviceType: null,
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

  const [trafficRows, bookingRows, orderRows] = await Promise.all([
    actor.role === UserRole.ADMIN
      ? analyticsRepo.findUtmTrafficAttribution(filter.from, filter.to, filter.utmSource)
      : Promise.resolve([]),
    analyticsRepo.findUtmBookingAttribution(filter),
    analyticsRepo.findUtmOrderAttribution(filter),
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

  return {
    period: { from: filter.from, to: filter.to },
    sources,
  }
}

export async function getOperationalSafety(query: SafetyFilterQueryInput) {
  const { from, to } = resolveDateRange(query.from, query.to)
  const stats = await analyticsRepo.findOperationalSafetyStats(from, to)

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
