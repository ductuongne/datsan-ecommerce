import {
  BookingStatus,
  EventType,
  OrderStatus,
  PaymentStatus,
  Prisma,
  SecurityActionType,
  SeverityLevel,
  SportType,
  TransactionType,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'

export interface AnalyticsScopeFilter {
  from: Date
  to: Date
  ownerId?: number
  venueId?: number
  district?: string
  sportType?: SportType
  utmSource?: string
}

export interface RevenueTimeSeriesRow {
  period: Date
  courtRevenue: string
  auxRevenue: string
  marketplaceRevenue: string
  bookingCount: number
  orderCount: number
}

export interface HeatmapRow {
  sportType: SportType
  dayOfWeek: number
  hour: number
  bookings: number
  revenue: string
}

export interface DistrictDensityRow {
  district: string
  bookingCount: number
  courtRevenue: string
  orderCount: number
  orderRevenue: string
  avgLat?: number | null
  avgLng?: number | null
}

export interface FunnelStepCountRow {
  eventType: EventType
  uniqueSessions: number
  totalEvents: number
}

export interface UtmTrafficRow {
  source: string
  sessions: number
  events: number
  suspiciousClicks: number
}

export interface UtmBookingRow {
  source: string
  bookings: number
  revenue: string
}

export interface UtmOrderRow {
  source: string
  orders: number
  revenue: string
}

export interface SuspiciousIpRow {
  ipAddress: string
  eventCount: number
}

export async function findVenueOwnerById(venueId: number) {
  return prisma.venue.findUnique({
    where: { id: venueId },
    select: { id: true, ownerId: true },
  })
}

export async function createTrafficEventLog(data: {
  userId: number | null
  sessionId: string
  eventType: EventType
  pageUrl: string
  targetEntityType: string | null
  targetEntityId: number | null
  utmSource: string | null
  utmMedium: string | null
  utmCampaign: string | null
  deviceType: string | null
  ipAddress: string
  userLatitude: number | null
  userLongitude: number | null
  searchDistrict: string | null
  isSuspiciousClick: boolean
}) {
  return prisma.trafficEventLog.create({
    data,
    select: {
      id: true,
      sessionId: true,
      eventType: true,
      isSuspiciousClick: true,
      createdAt: true,
    },
  })
}

function buildUtmSqlClause(columnSql: Prisma.Sql, utmSource?: string): Prisma.Sql {
  if (!utmSource) return Prisma.empty
  const normalized = utmSource.trim().toLowerCase()
  if (normalized === 'direct') {
    return Prisma.sql`AND (${columnSql} IS NULL OR TRIM(${columnSql}) = '' OR LOWER(TRIM(${columnSql})) = 'direct')`
  }
  return Prisma.sql`AND LOWER(TRIM(${columnSql})) = ${normalized}`
}

export async function findBookingSummary(filter: AnalyticsScopeFilter) {
  const utmWhere = filter.utmSource
    ? filter.utmSource.trim().toLowerCase() === 'direct'
      ? {
          OR: [
            { utmSource: null },
            { utmSource: '' },
            { utmSource: { equals: 'direct', mode: 'insensitive' as const } },
          ],
        }
      : { utmSource: { equals: filter.utmSource.trim(), mode: 'insensitive' as const } }
    : {}
  const where: Prisma.BookingWhereInput = {
    createdAt: { gte: filter.from, lte: filter.to },
    paymentStatus: PaymentStatus.PAID,
    status: { not: BookingStatus.CANCELLED },
    ...(filter.district
      ? { district: { equals: filter.district, mode: 'insensitive' } }
      : {}),
    ...(filter.sportType ? { sportType: filter.sportType } : {}),
    ...utmWhere,
    ...(filter.venueId || filter.ownerId
      ? {
          court: {
            ...(filter.venueId ? { venueId: filter.venueId } : {}),
            ...(filter.ownerId ? { venue: { ownerId: filter.ownerId } } : {}),
          },
        }
      : {}),
  }

  return prisma.booking.aggregate({
    where,
    _count: { _all: true },
    _sum: {
      finalAmount: true,
      platformCommission: true,
    },
  })
}

export async function findOrderSummary(filter: AnalyticsScopeFilter) {
  const utmWhere = filter.utmSource
    ? filter.utmSource.trim().toLowerCase() === 'direct'
      ? {
          OR: [
            { utmSource: null },
            { utmSource: '' },
            { utmSource: { equals: 'direct', mode: 'insensitive' as const } },
          ],
        }
      : { utmSource: { equals: filter.utmSource.trim(), mode: 'insensitive' as const } }
    : {}
  const where: Prisma.OrderWhereInput = {
    createdAt: { gte: filter.from, lte: filter.to },
    paymentStatus: PaymentStatus.PAID,
    status: { not: OrderStatus.CANCELLED },
    ...(filter.venueId ? { venueId: filter.venueId } : {}),
    ...(filter.ownerId ? { shop: { ownerId: filter.ownerId } } : {}),
    ...utmWhere,
    ...(filter.sportType
      ? { items: { some: { product: { sportType: filter.sportType } } } }
      : {}),
    ...(filter.district
      ? {
          OR: [
            { shippingDistrict: { equals: filter.district, mode: 'insensitive' } },
            { venue: { district: { equals: filter.district, mode: 'insensitive' } } },
          ],
        }
      : {}),
  }

  return prisma.order.aggregate({
    where,
    _count: { _all: true },
    _sum: {
      finalTotal: true,
      platformCommission: true,
    },
  })
}

export async function findTrafficSummary(
  from: Date,
  to: Date,
  utmSource?: string,
) {
  const utmClause = buildUtmSqlClause(Prisma.sql`"utmSource"`, utmSource)

  const rows = await prisma.$queryRaw<
    Array<{
      totalEvents: number
      suspiciousClicks: number
      validSessions: number
    }>
  >`
    SELECT
      COUNT(*)::int AS "totalEvents",
      COUNT(*) FILTER (WHERE "isSuspiciousClick" = true)::int AS "suspiciousClicks",
      COUNT(DISTINCT CASE WHEN "isSuspiciousClick" = false THEN "sessionId" END)::int AS "validSessions"
    FROM "TrafficEventLog"
    WHERE "createdAt" >= ${from}
      AND "createdAt" <= ${to}
      ${utmClause}
  `
  return rows[0] ?? { totalEvents: 0, suspiciousClicks: 0, validSessions: 0 }
}

export async function findRevenueBreakdown(
  filter: AnalyticsScopeFilter,
  granularity: 'day' | 'month',
): Promise<RevenueTimeSeriesRow[]> {
  const truncUnit = granularity === 'day' ? Prisma.sql`'day'` : Prisma.sql`'month'`

  const bookingOwnerClause = filter.ownerId
    ? Prisma.sql`AND v."ownerId" = ${filter.ownerId}`
    : Prisma.empty
  const bookingVenueClause = filter.venueId
    ? Prisma.sql`AND c."venueId" = ${filter.venueId}`
    : Prisma.empty
  const bookingDistrictClause = filter.district
    ? Prisma.sql`AND LOWER(b."district") = LOWER(${filter.district})`
    : Prisma.empty
  const bookingSportClause = filter.sportType
    ? Prisma.sql`AND b."sportType" = ${filter.sportType}::"SportType"`
    : Prisma.empty
  const bookingUtmClause = buildUtmSqlClause(Prisma.sql`b."utmSource"`, filter.utmSource)

  const orderOwnerClause = filter.ownerId
    ? Prisma.sql`AND s."ownerId" = ${filter.ownerId}`
    : Prisma.empty
  const orderVenueClause = filter.venueId
    ? Prisma.sql`AND o."venueId" = ${filter.venueId}`
    : Prisma.empty
  const orderDistrictClause = filter.district
    ? Prisma.sql`AND (LOWER(COALESCE(o."shippingDistrict", '')) = LOWER(${filter.district}) OR LOWER(COALESCE(ov."district", '')) = LOWER(${filter.district}))`
    : Prisma.empty
  const orderSportClause = filter.sportType
    ? Prisma.sql`AND EXISTS (SELECT 1 FROM "OrderItem" oi JOIN "Product" p ON p."id" = oi."productId" WHERE oi."orderId" = o."id" AND p."sportType" = ${filter.sportType}::"SportType")`
    : Prisma.empty
  const orderUtmClause = buildUtmSqlClause(Prisma.sql`o."utmSource"`, filter.utmSource)

  return prisma.$queryRaw<RevenueTimeSeriesRow[]>`
    WITH court AS (
      SELECT date_trunc(${truncUnit}, b."createdAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS period,
             COALESCE(SUM(b."finalAmount"), 0)::bigint AS revenue,
             COUNT(*)::int AS booking_count
      FROM "Booking" b
      JOIN "Court" c ON c."id" = b."courtId"
      JOIN "Venue" v ON v."id" = c."venueId"
      WHERE b."paymentStatus" = 'PAID'
        AND b."status" <> 'CANCELLED'
        AND b."createdAt" >= ${filter.from}
        AND b."createdAt" <= ${filter.to}
        ${bookingOwnerClause}
        ${bookingVenueClause}
        ${bookingDistrictClause}
        ${bookingSportClause}
        ${bookingUtmClause}
      GROUP BY 1
    ),
    ord AS (
      SELECT date_trunc(${truncUnit}, o."createdAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS period,
             COALESCE(SUM(CASE WHEN o."venueId" IS NOT NULL THEN o."finalTotal" ELSE 0 END), 0)::bigint AS aux_revenue,
             COALESCE(SUM(CASE WHEN o."venueId" IS NULL THEN o."finalTotal" ELSE 0 END), 0)::bigint AS marketplace_revenue,
             COUNT(*)::int AS order_count
      FROM "Order" o
      JOIN "Shop" s ON s."id" = o."shopId"
      LEFT JOIN "Venue" ov ON ov."id" = o."venueId"
      WHERE o."paymentStatus" = 'PAID'
        AND o."status" <> 'CANCELLED'
        AND o."createdAt" >= ${filter.from}
        AND o."createdAt" <= ${filter.to}
        ${orderOwnerClause}
        ${orderVenueClause}
        ${orderDistrictClause}
        ${orderSportClause}
        ${orderUtmClause}
      GROUP BY 1
    )
    SELECT COALESCE(court.period, ord.period) AS period,
           COALESCE(court.revenue, 0)::bigint::text AS "courtRevenue",
           COALESCE(ord.aux_revenue, 0)::bigint::text AS "auxRevenue",
           COALESCE(ord.marketplace_revenue, 0)::bigint::text AS "marketplaceRevenue",
           COALESCE(court.booking_count, 0)::int AS "bookingCount",
           COALESCE(ord.order_count, 0)::int AS "orderCount"
    FROM court
    FULL OUTER JOIN ord ON court.period = ord.period
    ORDER BY period ASC
  `
}

export async function findBookingHeatmap(
  filter: AnalyticsScopeFilter,
): Promise<HeatmapRow[]> {
  const ownerClause = filter.ownerId
    ? Prisma.sql`AND v."ownerId" = ${filter.ownerId}`
    : Prisma.empty
  const venueClause = filter.venueId
    ? Prisma.sql`AND c."venueId" = ${filter.venueId}`
    : Prisma.empty
  const districtClause = filter.district
    ? Prisma.sql`AND LOWER(b."district") = LOWER(${filter.district})`
    : Prisma.empty
  const sportClause = filter.sportType
    ? Prisma.sql`AND b."sportType" = ${filter.sportType}::"SportType"`
    : Prisma.empty
  const utmClause = buildUtmSqlClause(Prisma.sql`b."utmSource"`, filter.utmSource)

  return prisma.$queryRaw<HeatmapRow[]>`
    SELECT b."sportType" AS "sportType",
           EXTRACT(DOW FROM b."bookingDate")::int AS "dayOfWeek",
           EXTRACT(HOUR FROM b."startTime")::int AS "hour",
           COUNT(*)::int AS "bookings",
           COALESCE(SUM(b."finalAmount"), 0)::bigint::text AS "revenue"
    FROM "Booking" b
    JOIN "Court" c ON c."id" = b."courtId"
    JOIN "Venue" v ON v."id" = c."venueId"
    WHERE b."status" <> 'CANCELLED'
      AND b."paymentStatus" = 'PAID'
      AND b."bookingDate" >= (${filter.from}::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
      AND b."bookingDate" <= (${filter.to}::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
      ${ownerClause}
      ${venueClause}
      ${districtClause}
      ${sportClause}
      ${utmClause}
    GROUP BY 1, 2, 3
    ORDER BY 1 ASC, 2 ASC, 3 ASC
  `
}

export async function findDistrictDensity(
  filter: AnalyticsScopeFilter,
): Promise<DistrictDensityRow[]> {
  const bookingOwnerClause = filter.ownerId
    ? Prisma.sql`AND v."ownerId" = ${filter.ownerId}`
    : Prisma.empty
  const bookingVenueClause = filter.venueId
    ? Prisma.sql`AND c."venueId" = ${filter.venueId}`
    : Prisma.empty
  const bookingSportClause = filter.sportType
    ? Prisma.sql`AND b."sportType" = ${filter.sportType}::"SportType"`
    : Prisma.empty
  const bookingDistrictClause = filter.district
    ? Prisma.sql`AND LOWER(b."district") = LOWER(${filter.district})`
    : Prisma.empty
  const bookingUtmClause = buildUtmSqlClause(Prisma.sql`b."utmSource"`, filter.utmSource)

  const orderOwnerClause = filter.ownerId
    ? Prisma.sql`AND s."ownerId" = ${filter.ownerId}`
    : Prisma.empty
  const orderVenueClause = filter.venueId
    ? Prisma.sql`AND o."venueId" = ${filter.venueId}`
    : Prisma.empty
  const orderDistrictClause = filter.district
    ? Prisma.sql`AND (LOWER(COALESCE(o."shippingDistrict", '')) = LOWER(${filter.district}) OR LOWER(COALESCE(ov."district", '')) = LOWER(${filter.district}))`
    : Prisma.empty
  const orderSportClause = filter.sportType
    ? Prisma.sql`AND EXISTS (SELECT 1 FROM "OrderItem" oi JOIN "Product" p ON p."id" = oi."productId" WHERE oi."orderId" = o."id" AND p."sportType" = ${filter.sportType}::"SportType")`
    : Prisma.empty
  const orderUtmClause = buildUtmSqlClause(Prisma.sql`o."utmSource"`, filter.utmSource)

  return prisma.$queryRaw<DistrictDensityRow[]>`
    WITH b_dist AS (
      SELECT LOWER(TRIM(b."district")) AS district_key,
             MIN(TRIM(b."district")) AS district_label,
             COUNT(*)::int AS booking_count,
             COALESCE(SUM(b."finalAmount"), 0)::bigint AS court_revenue,
             AVG(v."latitude")::float8 AS avg_lat,
             AVG(v."longitude")::float8 AS avg_lng
      FROM "Booking" b
      JOIN "Court" c ON c."id" = b."courtId"
      JOIN "Venue" v ON v."id" = c."venueId"
      WHERE b."status" <> 'CANCELLED'
        AND b."paymentStatus" = 'PAID'
        AND b."createdAt" >= ${filter.from}
        AND b."createdAt" <= ${filter.to}
        ${bookingOwnerClause}
        ${bookingVenueClause}
        ${bookingDistrictClause}
        ${bookingSportClause}
        ${bookingUtmClause}
      GROUP BY 1
    ),
    o_dist AS (
      SELECT LOWER(TRIM(COALESCE(o."shippingDistrict", ov."district", 'Không xác định'))) AS district_key,
             MIN(TRIM(COALESCE(o."shippingDistrict", ov."district", 'Không xác định'))) AS district_label,
             COUNT(*)::int AS order_count,
             COALESCE(SUM(o."finalTotal"), 0)::bigint AS order_revenue,
             AVG(ov."latitude")::float8 AS avg_lat,
             AVG(ov."longitude")::float8 AS avg_lng
      FROM "Order" o
      JOIN "Shop" s ON s."id" = o."shopId"
      LEFT JOIN "Venue" ov ON ov."id" = o."venueId"
      WHERE o."status" <> 'CANCELLED'
        AND o."paymentStatus" = 'PAID'
        AND o."createdAt" >= ${filter.from}
        AND o."createdAt" <= ${filter.to}
        ${orderOwnerClause}
        ${orderVenueClause}
        ${orderDistrictClause}
        ${orderSportClause}
        ${orderUtmClause}
      GROUP BY 1
    ),
    v_coords AS (
      SELECT LOWER(TRIM("district")) AS district_key,
             AVG("latitude")::float8 AS avg_lat,
             AVG("longitude")::float8 AS avg_lng
      FROM "Venue"
      WHERE "status" = 'ACTIVE'
      GROUP BY 1
    )
    SELECT COALESCE(b_dist.district_label, o_dist.district_label) AS district,
           COALESCE(b_dist.booking_count, 0)::int AS "bookingCount",
           COALESCE(b_dist.court_revenue, 0)::bigint::text AS "courtRevenue",
           COALESCE(o_dist.order_count, 0)::int AS "orderCount",
           COALESCE(o_dist.order_revenue, 0)::bigint::text AS "orderRevenue",
           COALESCE(b_dist.avg_lat, o_dist.avg_lat, vc.avg_lat) AS "avgLat",
           COALESCE(b_dist.avg_lng, o_dist.avg_lng, vc.avg_lng) AS "avgLng"
    FROM b_dist
    FULL OUTER JOIN o_dist ON b_dist.district_key = o_dist.district_key
    LEFT JOIN v_coords vc ON vc.district_key = COALESCE(b_dist.district_key, o_dist.district_key)
    ORDER BY (COALESCE(b_dist.court_revenue, 0) + COALESCE(o_dist.order_revenue, 0)) DESC
  `
}

export async function findFunnelEventCounts(params: {
  from: Date
  to: Date
  utmSource?: string
  deviceType?: string
}): Promise<FunnelStepCountRow[]> {
  const utmClause = buildUtmSqlClause(Prisma.sql`"utmSource"`, params.utmSource)
  const deviceClause = params.deviceType
    ? Prisma.sql`AND "deviceType" = ${params.deviceType}`
    : Prisma.empty

  return prisma.$queryRaw<FunnelStepCountRow[]>`
    SELECT "eventType" AS "eventType",
           COUNT(DISTINCT "sessionId")::int AS "uniqueSessions",
           COUNT(*)::int AS "totalEvents"
    FROM "TrafficEventLog"
    WHERE "isSuspiciousClick" = false
      AND "createdAt" >= ${params.from}
      AND "createdAt" <= ${params.to}
      ${utmClause}
      ${deviceClause}
    GROUP BY "eventType"
  `
}

export async function findFunnelCombinedStageCounts(params: {
  from: Date
  to: Date
  utmSource?: string
  deviceType?: string
}): Promise<{ viewDetailSessions: number; conversionSessions: number }> {
  const utmClause = buildUtmSqlClause(Prisma.sql`"utmSource"`, params.utmSource)
  const deviceClause = params.deviceType
    ? Prisma.sql`AND "deviceType" = ${params.deviceType}`
    : Prisma.empty

  const rows = await prisma.$queryRaw<
    Array<{ viewDetailSessions: number; conversionSessions: number }>
  >`
    SELECT COUNT(DISTINCT CASE WHEN "eventType" IN ('VIEW_VENUE', 'VIEW_PRODUCT') THEN "sessionId" END)::int AS "viewDetailSessions",
           COUNT(DISTINCT CASE WHEN "eventType" IN ('BOOKING_CREATED', 'PURCHASE') THEN "sessionId" END)::int AS "conversionSessions"
    FROM "TrafficEventLog"
    WHERE "isSuspiciousClick" = false
      AND "createdAt" >= ${params.from}
      AND "createdAt" <= ${params.to}
      ${utmClause}
      ${deviceClause}
  `

  return rows[0] ?? { viewDetailSessions: 0, conversionSessions: 0 }
}

export async function findUtmTrafficAttribution(
  from: Date,
  to: Date,
  utmSource?: string,
): Promise<UtmTrafficRow[]> {
  const utmClause = buildUtmSqlClause(Prisma.sql`"utmSource"`, utmSource)

  return prisma.$queryRaw<UtmTrafficRow[]>`
    SELECT COALESCE(NULLIF(LOWER(TRIM("utmSource")), ''), 'direct') AS source,
           COUNT(DISTINCT CASE WHEN "isSuspiciousClick" = false THEN "sessionId" END)::int AS sessions,
           COUNT(*)::int AS events,
           COUNT(*) FILTER (WHERE "isSuspiciousClick" = true)::int AS "suspiciousClicks"
    FROM "TrafficEventLog"
    WHERE "createdAt" >= ${from}
      AND "createdAt" <= ${to}
      ${utmClause}
    GROUP BY 1
    ORDER BY sessions DESC
  `
}

export async function findUtmBookingAttribution(
  filter: AnalyticsScopeFilter,
): Promise<UtmBookingRow[]> {
  const ownerClause = filter.ownerId
    ? Prisma.sql`AND v."ownerId" = ${filter.ownerId}`
    : Prisma.empty
  const venueClause = filter.venueId
    ? Prisma.sql`AND c."venueId" = ${filter.venueId}`
    : Prisma.empty
  const districtClause = filter.district
    ? Prisma.sql`AND LOWER(b."district") = LOWER(${filter.district})`
    : Prisma.empty
  const sportClause = filter.sportType
    ? Prisma.sql`AND b."sportType" = ${filter.sportType}::"SportType"`
    : Prisma.empty
  const utmClause = buildUtmSqlClause(Prisma.sql`b."utmSource"`, filter.utmSource)

  return prisma.$queryRaw<UtmBookingRow[]>`
    SELECT COALESCE(NULLIF(LOWER(TRIM(b."utmSource")), ''), 'direct') AS source,
           COUNT(*)::int AS bookings,
           COALESCE(SUM(b."finalAmount"), 0)::bigint::text AS revenue
    FROM "Booking" b
    JOIN "Court" c ON c."id" = b."courtId"
    JOIN "Venue" v ON v."id" = c."venueId"
    WHERE b."paymentStatus" = 'PAID'
      AND b."status" <> 'CANCELLED'
      AND b."createdAt" >= ${filter.from}
      AND b."createdAt" <= ${filter.to}
      ${ownerClause}
      ${venueClause}
      ${districtClause}
      ${sportClause}
      ${utmClause}
    GROUP BY 1
    ORDER BY SUM(b."finalAmount") DESC
  `
}

export async function findUtmOrderAttribution(
  filter: AnalyticsScopeFilter,
): Promise<UtmOrderRow[]> {
  const ownerClause = filter.ownerId
    ? Prisma.sql`AND s."ownerId" = ${filter.ownerId}`
    : Prisma.empty
  const venueClause = filter.venueId
    ? Prisma.sql`AND o."venueId" = ${filter.venueId}`
    : Prisma.empty
  const districtClause = filter.district
    ? Prisma.sql`AND (LOWER(COALESCE(o."shippingDistrict", '')) = LOWER(${filter.district}) OR LOWER(COALESCE(ov."district", '')) = LOWER(${filter.district}))`
    : Prisma.empty
  const sportClause = filter.sportType
    ? Prisma.sql`AND EXISTS (SELECT 1 FROM "OrderItem" oi JOIN "Product" p ON p."id" = oi."productId" WHERE oi."orderId" = o."id" AND p."sportType" = ${filter.sportType}::"SportType")`
    : Prisma.empty
  const utmClause = buildUtmSqlClause(Prisma.sql`o."utmSource"`, filter.utmSource)

  return prisma.$queryRaw<UtmOrderRow[]>`
    SELECT COALESCE(NULLIF(LOWER(TRIM(o."utmSource")), ''), 'direct') AS source,
           COUNT(*)::int AS orders,
           COALESCE(SUM(o."finalTotal"), 0)::bigint::text AS revenue
    FROM "Order" o
    JOIN "Shop" s ON s."id" = o."shopId"
    LEFT JOIN "Venue" ov ON ov."id" = o."venueId"
    WHERE o."paymentStatus" = 'PAID'
      AND o."status" <> 'CANCELLED'
      AND o."createdAt" >= ${filter.from}
      AND o."createdAt" <= ${filter.to}
      ${ownerClause}
      ${venueClause}
      ${districtClause}
      ${sportClause}
      ${utmClause}
    GROUP BY 1
    ORDER BY SUM(o."finalTotal") DESC
  `
}

export async function findOperationalSafetyStats(from: Date, to: Date) {
  const range = { gte: from, lte: to }

  const [
    paidCount,
    failedCount,
    pendingCount,
    refundedCount,
    paymentErrorCodes,
    auditByAction,
    auditBySeverity,
    topSuspiciousAuditIps,
    totalBookings,
    cancelledBookings,
    totalOrders,
    cancelledOrders,
    totalTrafficEvents,
    suspiciousClickEvents,
    topFraudClickIps,
  ] = await Promise.all([
    prisma.paymentTransaction.count({
      where: {
        createdAt: range,
        status: PaymentStatus.PAID,
        transactionType: { not: TransactionType.WALLET_REFUND },
      },
    }),
    prisma.paymentTransaction.count({
      where: { createdAt: range, status: PaymentStatus.FAILED },
    }),
    prisma.paymentTransaction.count({
      where: { createdAt: range, status: PaymentStatus.PENDING },
    }),
    prisma.paymentTransaction.count({
      where: {
        createdAt: range,
        OR: [
          { status: PaymentStatus.REFUNDED },
          {
            status: PaymentStatus.PAID,
            transactionType: TransactionType.WALLET_REFUND,
          },
        ],
      },
    }),
    prisma.paymentTransaction.groupBy({
      by: ['errorCode'],
      where: { createdAt: range, status: PaymentStatus.FAILED, errorCode: { not: null } },
      _count: { _all: true },
    }),
    prisma.securityAuditLog.groupBy({
      by: ['actionType'],
      where: { createdAt: range, NOT: { details: { startsWith: '[ADMIN_' } } },
      _count: { _all: true },
    }),
    prisma.securityAuditLog.groupBy({
      by: ['severity'],
      where: { createdAt: range, NOT: { details: { startsWith: '[ADMIN_' } } },
      _count: { _all: true },
    }),
    prisma.securityAuditLog.groupBy({
      by: ['ipAddress'],
      where: {
        createdAt: range,
        actionType: {
          in: [
            SecurityActionType.LOGIN_FAILED,
            SecurityActionType.ACCOUNT_LOCKED,
            SecurityActionType.ABAC_DENIED,
          ],
        },
        NOT: { details: { startsWith: '[ADMIN_' } },
      },
      _count: { _all: true },
      orderBy: { _count: { ipAddress: 'desc' } },
      take: 10,
    }),
    prisma.booking.count({ where: { createdAt: range } }),
    prisma.booking.count({ where: { createdAt: range, status: BookingStatus.CANCELLED } }),
    prisma.order.count({ where: { createdAt: range } }),
    prisma.order.count({ where: { createdAt: range, status: OrderStatus.CANCELLED } }),
    prisma.trafficEventLog.count({ where: { createdAt: range } }),
    prisma.trafficEventLog.count({ where: { createdAt: range, isSuspiciousClick: true } }),
    prisma.trafficEventLog.groupBy({
      by: ['ipAddress'],
      where: { createdAt: range, isSuspiciousClick: true },
      _count: { _all: true },
      orderBy: { _count: { ipAddress: 'desc' } },
      take: 10,
    }),
  ])

  return {
    paymentByStatus: [
      { status: PaymentStatus.PAID, _count: { _all: paidCount } },
      { status: PaymentStatus.FAILED, _count: { _all: failedCount } },
      { status: PaymentStatus.PENDING, _count: { _all: pendingCount } },
      { status: PaymentStatus.REFUNDED, _count: { _all: refundedCount } },
    ].filter((row) => row._count._all > 0),
    paymentErrorCodes,
    auditByAction: auditByAction as Array<{
      actionType: SecurityActionType
      _count: { _all: number }
    }>,
    auditBySeverity: auditBySeverity as Array<{
      severity: SeverityLevel
      _count: { _all: number }
    }>,
    topSuspiciousAuditIps,
    totalBookings,
    cancelledBookings,
    totalOrders,
    cancelledOrders,
    totalTrafficEvents,
    suspiciousClickEvents,
    topFraudClickIps,
  }
}

export interface SequentialFunnelRow {
  pageViewSessions: number
  viewDetailSessions: number
  addToCartSessions: number
  beginCheckoutSessions: number
  conversionSessions: number
}

export async function findSequentialFunnelCounts(params: {
  from: Date
  to: Date
  utmSource?: string
  deviceType?: string
}): Promise<SequentialFunnelRow> {
  const utmClause = buildUtmSqlClause(Prisma.sql`"utmSource"`, params.utmSource)
  const deviceClause = params.deviceType
    ? Prisma.sql`AND "deviceType" = ${params.deviceType}`
    : Prisma.empty

  const rows = await prisma.$queryRaw<SequentialFunnelRow[]>`
    WITH scoped AS (
      SELECT "sessionId", "eventType", "createdAt"
      FROM "TrafficEventLog"
      WHERE "isSuspiciousClick" = false
        AND "createdAt" >= ${params.from}
        AND "createdAt" <= ${params.to}
        ${utmClause}
        ${deviceClause}
    ),
    s1 AS (
      SELECT "sessionId", MIN("createdAt") AS ts
      FROM scoped
      WHERE "eventType" = 'PAGE_VIEW'
      GROUP BY "sessionId"
    ),
    s2 AS (
      SELECT sc."sessionId", MIN(sc."createdAt") AS ts
      FROM scoped sc JOIN s1 ON s1."sessionId" = sc."sessionId"
      WHERE sc."eventType" IN ('VIEW_VENUE', 'VIEW_PRODUCT') AND sc."createdAt" >= s1.ts
      GROUP BY sc."sessionId"
    ),
    s3 AS (
      SELECT sc."sessionId", MIN(sc."createdAt") AS ts
      FROM scoped sc JOIN s2 ON s2."sessionId" = sc."sessionId"
      WHERE sc."eventType" = 'ADD_TO_CART' AND sc."createdAt" >= s2.ts
      GROUP BY sc."sessionId"
    ),
    s4 AS (
      SELECT sc."sessionId", MIN(sc."createdAt") AS ts
      FROM scoped sc JOIN s3 ON s3."sessionId" = sc."sessionId"
      WHERE sc."eventType" = 'BEGIN_CHECKOUT' AND sc."createdAt" >= s3.ts
      GROUP BY sc."sessionId"
    ),
    s5 AS (
      SELECT sc."sessionId", MIN(sc."createdAt") AS ts
      FROM scoped sc JOIN s4 ON s4."sessionId" = sc."sessionId"
      WHERE sc."eventType" IN ('BOOKING_CREATED', 'PURCHASE') AND sc."createdAt" >= s4.ts
      GROUP BY sc."sessionId"
    )
    SELECT
      (SELECT COUNT(*)::int FROM s1) AS "pageViewSessions",
      (SELECT COUNT(*)::int FROM s2) AS "viewDetailSessions",
      (SELECT COUNT(*)::int FROM s3) AS "addToCartSessions",
      (SELECT COUNT(*)::int FROM s4) AS "beginCheckoutSessions",
      (SELECT COUNT(*)::int FROM s5) AS "conversionSessions"
  `
  return (
    rows[0] ?? {
      pageViewSessions: 0,
      viewDetailSessions: 0,
      addToCartSessions: 0,
      beginCheckoutSessions: 0,
      conversionSessions: 0,
    }
  )
}

export async function findSuspiciousIpsInWindow(
  since: Date,
  threshold: number,
): Promise<SuspiciousIpRow[]> {
  return prisma.$queryRaw<SuspiciousIpRow[]>`
    SELECT "ipAddress" AS "ipAddress",
           COUNT(*)::int AS "eventCount"
    FROM "TrafficEventLog"
    WHERE "createdAt" >= ${since}
    GROUP BY "ipAddress"
    HAVING COUNT(*) >= ${threshold}
    ORDER BY COUNT(*) DESC
  `
}

export async function markEventsSuspiciousByIps(ips: string[], since: Date) {
  if (ips.length === 0) {
    return { count: 0 }
  }

  return prisma.trafficEventLog.updateMany({
    where: {
      ipAddress: { in: ips },
      createdAt: { gte: since },
      isSuspiciousClick: false,
    },
    data: {
      isSuspiciousClick: true,
    },
  })
}
