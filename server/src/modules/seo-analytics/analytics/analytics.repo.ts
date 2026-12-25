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
  auxRentalRevenue: string
  auxSaleRevenue: string
  marketplaceRevenue: string
  bookingCount: number
  orderCount: number
}

export interface HeatmapRow {
  sportType: SportType
  dayOfWeek: number
  hour: number
  slotCategory: string
  bookings: number
  revenue: string
}

export interface DistrictDensityRow {
  district: string
  province: string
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

function buildUtmPrismaWhere(utmSource?: string) {
  if (!utmSource) return {}
  const trimmed = utmSource.trim()
  if (trimmed.toLowerCase() === 'direct') {
    return {
      OR: [
        { utmSource: null },
        { utmSource: '' },
        { utmSource: { equals: 'direct', mode: 'insensitive' as const } },
      ],
    }
  }
  return { utmSource: { equals: trimmed, mode: 'insensitive' as const } }
}

function buildPaidBookingWhere(
  filter: AnalyticsScopeFilter,
  dateField: 'createdAt' | 'bookingDate' = 'createdAt',
): Prisma.BookingWhereInput {
  const vnOffsetMs = 7 * 60 * 60 * 1000
  const dateFilter: Prisma.BookingWhereInput =
    dateField === 'bookingDate'
      ? {
          bookingDate: {
            gte: new Date(
              `${new Date(filter.from.getTime() + vnOffsetMs).toISOString().slice(0, 10)}T00:00:00.000Z`,
            ),
            lte: new Date(
              `${new Date(filter.to.getTime() + vnOffsetMs).toISOString().slice(0, 10)}T00:00:00.000Z`,
            ),
          },
        }
      : { createdAt: { gte: filter.from, lte: filter.to } }

  return {
    ...dateFilter,
    paymentStatus: PaymentStatus.PAID,
    status: { not: BookingStatus.CANCELLED },
    ...(filter.district ? { district: { equals: filter.district, mode: 'insensitive' } } : {}),
    ...(filter.sportType ? { sportType: filter.sportType } : {}),
    ...buildUtmPrismaWhere(filter.utmSource),
    ...(filter.venueId || filter.ownerId
      ? {
          court: {
            ...(filter.venueId ? { venueId: filter.venueId } : {}),
            ...(filter.ownerId ? { venue: { ownerId: filter.ownerId } } : {}),
          },
        }
      : {}),
  }
}

function buildPaidOrderWhere(filter: AnalyticsScopeFilter): Prisma.OrderWhereInput {
  return {
    createdAt: { gte: filter.from, lte: filter.to },
    paymentStatus: PaymentStatus.PAID,
    status: { not: OrderStatus.CANCELLED },
    ...(filter.venueId ? { venueId: filter.venueId } : {}),
    ...(filter.ownerId ? { shop: { ownerId: filter.ownerId } } : {}),
    ...buildUtmPrismaWhere(filter.utmSource),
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
}

export async function findTrafficSummary(
  from: Date,
  to: Date,
  utmSource?: string,
  district?: string,
) {
  const baseWhere: Prisma.TrafficEventLogWhereInput = {
    createdAt: { gte: from, lte: to },
    ...buildUtmPrismaWhere(utmSource),
    ...(district ? { searchDistrict: { equals: district, mode: 'insensitive' } } : {}),
  }
  const [totalEvents, suspiciousClicks, validSessionGroups] = await Promise.all([
    prisma.trafficEventLog.count({ where: baseWhere }),
    prisma.trafficEventLog.count({ where: { ...baseWhere, isSuspiciousClick: true } }),
    prisma.trafficEventLog.groupBy({
      by: ['sessionId'],
      where: { ...baseWhere, isSuspiciousClick: false },
    }),
  ])
  return { totalEvents, suspiciousClicks, validSessions: validSessionGroups.length }
}

export async function findRevenueSourceRecords(filter: AnalyticsScopeFilter) {
  const [bookings, orders] = await Promise.all([
    prisma.booking.findMany({
      where: buildPaidBookingWhere(filter, 'createdAt'),
      select: { createdAt: true, finalAmount: true },
    }),
    prisma.order.findMany({
      where: buildPaidOrderWhere(filter),
      select: {
        createdAt: true,
        venueId: true,
        finalTotal: true,
        itemsSubTotal: true,
        items: {
          select: { itemType: true, unitPrice: true, quantity: true, rentalSlots: true },
        },
      },
    }),
  ])
  return { bookings, orders }
}

export async function findHeatmapBookings(
  filter: AnalyticsScopeFilter,
  dateField: 'bookingDate' | 'createdAt' = 'bookingDate',
) {
  return prisma.booking.findMany({
    where: buildPaidBookingWhere(filter, dateField),
    select: {
      sportType: true,
      bookingDate: true,
      startTime: true,
      slotCategory: true,
      finalAmount: true,
    },
  })
}

export async function findAvailableCourtCountsBySport(
  filter: Pick<AnalyticsScopeFilter, 'ownerId' | 'venueId' | 'district' | 'sportType'>,
) {
  const rows = await prisma.court.groupBy({
    by: ['sportType'],
    where: {
      status: 'AVAILABLE',
      ...(filter.sportType ? { sportType: filter.sportType } : {}),
      ...(filter.venueId ? { venueId: filter.venueId } : {}),
      venue: {
        status: 'ACTIVE',
        ...(filter.ownerId ? { ownerId: filter.ownerId } : {}),
        ...(filter.district
          ? { district: { equals: filter.district, mode: 'insensitive' } }
          : {}),
      },
    },
    _count: { _all: true },
  })
  return rows.map((r) => ({ sportType: r.sportType, courtCount: r._count._all }))
}

export async function findDistrictDensityRecords(filter: AnalyticsScopeFilter) {
  const [bookings, orders, activeVenues] = await Promise.all([
    prisma.booking.findMany({
      where: buildPaidBookingWhere(filter, 'createdAt'),
      select: {
        district: true,
        finalAmount: true,
        court: {
          select: {
            venue: { select: { province: true, latitude: true, longitude: true } },
          },
        },
      },
    }),
    prisma.order.findMany({
      where: buildPaidOrderWhere(filter),
      select: {
        shippingDistrict: true,
        deliveryInfo: true,
        finalTotal: true,
        venue: { select: { district: true, province: true, latitude: true, longitude: true } },
      },
    }),
    prisma.venue.findMany({
      where: { status: 'ACTIVE' },
      select: { district: true, province: true, latitude: true, longitude: true },
    }),
  ])
  return { bookings, orders, activeVenues }
}

export async function findSafetyIncidentTimestamps(from: Date, to: Date) {
  const range = { gte: from, lte: to }
  const [failedPayments, securityIncidents, cancelledBookings, cancelledOrders, suspiciousClicks] =
    await Promise.all([
      prisma.paymentTransaction.findMany({
        where: { status: PaymentStatus.FAILED, createdAt: range },
        select: { createdAt: true },
      }),
      prisma.securityAuditLog.findMany({
        where: {
          severity: { in: [SeverityLevel.WARNING, SeverityLevel.CRITICAL] },
          NOT: { details: { startsWith: '[ADMIN_' } },
          createdAt: range,
        },
        select: { createdAt: true },
      }),
      prisma.booking.findMany({
        where: { status: BookingStatus.CANCELLED, createdAt: range },
        select: { createdAt: true },
      }),
      prisma.order.findMany({
        where: { status: OrderStatus.CANCELLED, createdAt: range },
        select: { createdAt: true },
      }),
      prisma.trafficEventLog.findMany({
        where: { isSuspiciousClick: true, createdAt: range },
        select: { createdAt: true },
      }),
    ])
  return { failedPayments, securityIncidents, cancelledBookings, cancelledOrders, suspiciousClicks }
}

export async function findCancelledCountsByUser(from: Date, to: Date) {
  const range = { gte: from, lte: to }
  const [bookingGroups, orderGroups] = await Promise.all([
    prisma.booking.groupBy({
      by: ['userId'],
      where: { status: BookingStatus.CANCELLED, createdAt: range },
      _count: { _all: true },
    }),
    prisma.order.groupBy({
      by: ['userId'],
      where: { status: OrderStatus.CANCELLED, createdAt: range },
      _count: { _all: true },
    }),
  ])
  return { bookingGroups, orderGroups }
}

export async function findUsersBriefByIds(userIds: number[]) {
  if (userIds.length === 0) return []
  return prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, fullName: true, email: true },
  })
}

export async function findSeoPerformanceSources(from: Date, to: Date) {
  const range = { gte: from, lte: to }
  const [articles, blogTrafficLogs, bookingGroups] = await Promise.all([
    prisma.seoArticle.findMany({
      where: { status: 'PUBLISHED' },
      select: {
        id: true,
        title: true,
        slug: true,
        targetDistrict: true,
        sportType: true,
        viewCount: true,
        publishedAt: true,
      },
      orderBy: [{ viewCount: 'desc' }, { id: 'desc' }],
    }),
    prisma.trafficEventLog.findMany({
      where: {
        isSuspiciousClick: false,
        createdAt: range,
        OR: [{ pageUrl: { startsWith: '/blog/' } }, { pageUrl: { startsWith: '/cam-nang/' } }],
      },
      select: { sessionId: true, pageUrl: true },
    }),
    prisma.booking.groupBy({
      by: ['district', 'sportType'],
      where: {
        paymentStatus: PaymentStatus.PAID,
        status: { not: BookingStatus.CANCELLED },
        createdAt: range,
      },
      _count: { _all: true },
      _sum: { finalAmount: true },
    }),
  ])

  const blogSessionIds = Array.from(new Set(blogTrafficLogs.map((l) => l.sessionId)))
  const convertedBookingsByBlogSessions =
    blogSessionIds.length > 0
      ? await prisma.booking.findMany({
          where: {
            sessionId: { in: blogSessionIds },
            paymentStatus: PaymentStatus.PAID,
            status: { not: BookingStatus.CANCELLED },
            createdAt: range,
          },
          select: { sessionId: true, finalAmount: true },
        })
      : []

  return { articles, blogTrafficLogs, bookingGroups, convertedBookingsByBlogSessions }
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
    ord_split AS (
      SELECT o."id",
             date_trunc(${truncUnit}, o."createdAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS period,
             o."venueId",
             o."finalTotal",
             o."itemsSubTotal",
             COALESCE(SUM(CASE WHEN oi."itemType" = 'RENTAL'
               THEN oi."unitPrice" * oi."quantity" * oi."rentalSlots" ELSE 0 END), 0)::numeric AS rental_gross
      FROM "Order" o
      JOIN "Shop" s ON s."id" = o."shopId"
      LEFT JOIN "Venue" ov ON ov."id" = o."venueId"
      LEFT JOIN "OrderItem" oi ON oi."orderId" = o."id"
      WHERE o."paymentStatus" = 'PAID'
        AND o."status" <> 'CANCELLED'
        AND o."createdAt" >= ${filter.from}
        AND o."createdAt" <= ${filter.to}
        ${orderOwnerClause}
        ${orderVenueClause}
        ${orderDistrictClause}
        ${orderSportClause}
        ${orderUtmClause}
      GROUP BY o."id", 2, o."venueId", o."finalTotal", o."itemsSubTotal"
    ),
    ord_net AS (
      SELECT period,
             "venueId",
             "finalTotal",
             CASE
               WHEN "venueId" IS NULL THEN 0::bigint
               WHEN "itemsSubTotal" > 0
                 THEN ROUND(("finalTotal"::numeric * rental_gross) / "itemsSubTotal"::numeric)::bigint
               ELSE 0::bigint
             END AS aux_rental_net
      FROM ord_split
    ),
    ord AS (
      SELECT period,
             COALESCE(SUM(CASE WHEN "venueId" IS NOT NULL THEN "finalTotal" ELSE 0 END), 0)::bigint AS aux_revenue,
             COALESCE(SUM(aux_rental_net), 0)::bigint AS aux_rental_revenue,
             COALESCE(SUM(CASE WHEN "venueId" IS NOT NULL THEN "finalTotal" - aux_rental_net ELSE 0 END), 0)::bigint AS aux_sale_revenue,
             COALESCE(SUM(CASE WHEN "venueId" IS NULL THEN "finalTotal" ELSE 0 END), 0)::bigint AS marketplace_revenue,
             COUNT(*)::int AS order_count
      FROM ord_net
      GROUP BY 1
    )
    SELECT COALESCE(court.period, ord.period) AS period,
           COALESCE(court.revenue, 0)::bigint::text AS "courtRevenue",
           COALESCE(ord.aux_revenue, 0)::bigint::text AS "auxRevenue",
           COALESCE(ord.aux_rental_revenue, 0)::bigint::text AS "auxRentalRevenue",
           COALESCE(ord.aux_sale_revenue, 0)::bigint::text AS "auxSaleRevenue",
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
  dateField: 'bookingDate' | 'createdAt' = 'bookingDate',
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

  const dateRangeClause =
    dateField === 'createdAt'
      ? Prisma.sql`AND b."createdAt" >= ${filter.from} AND b."createdAt" <= ${filter.to}`
      : Prisma.sql`AND b."bookingDate" >= (${filter.from}::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
                   AND b."bookingDate" <= (${filter.to}::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`

  return prisma.$queryRaw<HeatmapRow[]>`
    SELECT b."sportType" AS "sportType",
           EXTRACT(DOW FROM b."bookingDate")::int AS "dayOfWeek",
           EXTRACT(HOUR FROM b."startTime")::int AS "hour",
           MODE() WITHIN GROUP (ORDER BY b."slotCategory")::text AS "slotCategory",
           COUNT(*)::int AS "bookings",
           COALESCE(SUM(b."finalAmount"), 0)::bigint::text AS "revenue"
    FROM "Booking" b
    JOIN "Court" c ON c."id" = b."courtId"
    JOIN "Venue" v ON v."id" = c."venueId"
    WHERE b."status" <> 'CANCELLED'
      AND b."paymentStatus" = 'PAID'
      ${dateRangeClause}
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
             MIN(TRIM(v."province")) AS province_label,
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
             MIN(TRIM(COALESCE(o."deliveryInfo"->>'province', ov."province", 'Không xác định'))) AS province_label,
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
             MIN(TRIM("province")) AS province_label,
             AVG("latitude")::float8 AS avg_lat,
             AVG("longitude")::float8 AS avg_lng
      FROM "Venue"
      WHERE "status" = 'ACTIVE'
      GROUP BY 1
    )
    SELECT COALESCE(b_dist.district_label, o_dist.district_label) AS district,
           COALESCE(b_dist.province_label, o_dist.province_label, vc.province_label, 'Không xác định') AS province,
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
  district?: string
}): Promise<FunnelStepCountRow[]> {
  const utmClause = buildUtmSqlClause(Prisma.sql`"utmSource"`, params.utmSource)
  const deviceClause = params.deviceType
    ? Prisma.sql`AND "deviceType" = ${params.deviceType}`
    : Prisma.empty
  const districtClause = params.district
    ? Prisma.sql`AND LOWER(TRIM("searchDistrict")) = LOWER(${params.district})`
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
      ${districtClause}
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
  district?: string
}): Promise<SequentialFunnelRow> {
  const utmClause = buildUtmSqlClause(Prisma.sql`"utmSource"`, params.utmSource)
  const deviceClause = params.deviceType
    ? Prisma.sql`AND "deviceType" = ${params.deviceType}`
    : Prisma.empty
  const districtClause = params.district
    ? Prisma.sql`AND LOWER(TRIM("searchDistrict")) = LOWER(${params.district})`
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
        ${districtClause}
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
