import {
  BookingStatus,
  EventType,
  OrderItemType,
  OrderStatus,
  PaymentStatus,
  Prisma,
  ReturnStatus,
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

export interface UtmCampaignTrafficRow {
  source: string
  medium: string
  campaign: string
  sessions: number
  events: number
  suspiciousClicks: number
}

export interface UtmCampaignBookingRow {
  source: string
  medium: string
  campaign: string
  bookings: number
  revenue: string
}

export interface UtmCampaignOrderRow {
  source: string
  medium: string
  campaign: string
  orders: number
  revenue: string
}

export interface TopLandingPageRow {
  landingPage: string
  sessions: number
  engagedSessions: number
  conversions: number
}

export interface DistrictBookingAggRow {
  districtKey: string
  district: string
  province: string | null
  bookingCount: number
  courtRevenue: string
  sumLat: number
  sumLng: number
  coordCount: number
}

export interface DistrictOrderAggRow {
  districtKey: string
  district: string
  province: string | null
  orderCount: number
  orderRevenue: string
  sumLat: number
  sumLng: number
  coordCount: number
}

export interface DistrictVenueFallbackRow {
  districtKey: string
  province: string | null
  avgLat: number
  avgLng: number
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

export async function findUserPrivacyPreferencesById(userId: number) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { privacyPreferences: true },
  })
}

export async function findLatestDeviceTypeBySessionId(
  sessionId: string,
): Promise<string | null> {
  const row = await prisma.trafficEventLog.findFirst({
    where: {
      sessionId,
      deviceType: { not: null },
    },
    orderBy: { createdAt: 'desc' },
    select: { deviceType: true },
  })
  return row?.deviceType ?? null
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
  const andConditions: Prisma.OrderWhereInput[] = []
  const utmWhere = buildUtmPrismaWhere(filter.utmSource)
  if (Object.keys(utmWhere).length > 0) {
    andConditions.push(utmWhere)
  }
  if (filter.district) {
    andConditions.push({
      OR: [
        { shippingDistrict: { equals: filter.district, mode: 'insensitive' } },
        { venue: { district: { equals: filter.district, mode: 'insensitive' } } },
      ],
    })
  }

  return {
    createdAt: { gte: filter.from, lte: filter.to },
    paymentStatus: PaymentStatus.PAID,
    status: { not: OrderStatus.CANCELLED },
    ...(filter.venueId ? { venueId: filter.venueId } : {}),
    ...(filter.ownerId ? { shop: { ownerId: filter.ownerId } } : {}),
    ...(filter.sportType
      ? { items: { some: { product: { sportType: filter.sportType } } } }
      : {}),
    ...(andConditions.length > 0 ? { AND: andConditions } : {}),
  }
}

export async function findBookingSummary(filter: AnalyticsScopeFilter) {
  return prisma.booking.aggregate({
    where: buildPaidBookingWhere(filter, 'createdAt'),
    _count: { _all: true },
    _sum: {
      finalAmount: true,
      platformCommission: true,
    },
  })
}

export async function findOrderSummary(filter: AnalyticsScopeFilter) {
  const orderWhere = buildPaidOrderWhere(filter)
  const [summary, refundedAgg] = await Promise.all([
    prisma.order.aggregate({
      where: orderWhere,
      _count: { _all: true },
      _sum: {
        finalTotal: true,
        platformCommission: true,
      },
    }),
    prisma.returnRequest.aggregate({
      where: {
        status: ReturnStatus.REFUNDED,
        orderItem: { order: orderWhere },
      },
      _sum: { refundAmount: true },
    }),
  ])
  const grossFinalTotal = summary._sum.finalTotal ?? 0n
  const refundedTotal = refundedAgg._sum.refundAmount ?? 0n
  return {
    ...summary,
    _sum: {
      ...summary._sum,
      finalTotal: grossFinalTotal > refundedTotal ? grossFinalTotal - refundedTotal : 0n,
    },
  }
}

function buildVisibleReviewWhere(filter: AnalyticsScopeFilter): Prisma.ReviewWhereInput {
  const andConditions: Prisma.ReviewWhereInput[] = []
  if (filter.ownerId) {
    andConditions.push({
      OR: [
        { venue: { ownerId: filter.ownerId } },
        { product: { shop: { ownerId: filter.ownerId } } },
      ],
    })
  }
  if (filter.venueId) {
    andConditions.push({
      OR: [
        { venueId: filter.venueId },
        { orderItem: { order: { venueId: filter.venueId } } },
      ],
    })
  }
  if (filter.district) {
    andConditions.push({
      OR: [
        { venue: { district: { equals: filter.district, mode: 'insensitive' } } },
        {
          orderItem: {
            order: {
              OR: [
                { shippingDistrict: { equals: filter.district, mode: 'insensitive' } },
                { venue: { district: { equals: filter.district, mode: 'insensitive' } } },
              ],
            },
          },
        },
      ],
    })
  }
  if (filter.sportType) {
    andConditions.push({
      OR: [
        { booking: { sportType: filter.sportType } },
        { product: { sportType: filter.sportType } },
      ],
    })
  }
  const utmWhere = buildUtmPrismaWhere(filter.utmSource)
  if (Object.keys(utmWhere).length > 0) {
    andConditions.push({
      OR: [{ booking: utmWhere }, { orderItem: { order: utmWhere } }],
    })
  }
  return {
    isHidden: false,
    createdAt: { gte: filter.from, lte: filter.to },
    ...(andConditions.length > 0 ? { AND: andConditions } : {}),
  }
}

export async function findReturnRateSummary(filter: AnalyticsScopeFilter) {
  const paidOrderWhere = buildPaidOrderWhere(filter)
  const existingAnd = Array.isArray(paidOrderWhere.AND)
    ? paidOrderWhere.AND
    : paidOrderWhere.AND
      ? [paidOrderWhere.AND]
      : []
  const deliveredWhere: Prisma.OrderWhereInput = {
    ...paidOrderWhere,
    status: { in: [OrderStatus.DELIVERED, OrderStatus.COMPLETED] },
    AND: [...existingAnd, { items: { some: { itemType: OrderItemType.SALE } } }],
  }
  const [deliveredOrders, returnedOrders] = await Promise.all([
    prisma.order.count({ where: deliveredWhere }),
    prisma.order.count({
      where: {
        ...deliveredWhere,
        items: {
          some: {
            returnRequests: {
              some: { status: ReturnStatus.REFUNDED },
            },
          },
        },
      },
    }),
  ])
  return { deliveredOrders, returnedOrders }
}

export async function findCsatSummary(filter: AnalyticsScopeFilter) {
  const reviewWhere = buildVisibleReviewWhere(filter)
  const [totalReviews, positiveReviews] = await Promise.all([
    prisma.review.count({ where: reviewWhere }),
    prisma.review.count({
      where: {
        ...reviewWhere,
        rating: { gte: 4 },
      },
    }),
  ])
  return { totalReviews, positiveReviews }
}

export async function findRepeatPurchaseSummary(filter: AnalyticsScopeFilter) {
  const [bookingGroups, orderGroups] = await Promise.all([
    prisma.booking.groupBy({
      by: ['userId'],
      where: buildPaidBookingWhere(filter, 'createdAt'),
      _count: { _all: true },
    }),
    prisma.order.groupBy({
      by: ['userId'],
      where: { ...buildPaidOrderWhere(filter), bookingId: null },
      _count: { _all: true },
    }),
  ])
  const countByUser = new Map<number, number>()
  for (const row of bookingGroups) {
    countByUser.set(row.userId, (countByUser.get(row.userId) ?? 0) + row._count._all)
  }
  for (const row of orderGroups) {
    countByUser.set(row.userId, (countByUser.get(row.userId) ?? 0) + row._count._all)
  }
  let repeatCustomers = 0
  for (const count of countByUser.values()) {
    if (count >= 2) repeatCustomers += 1
  }
  return { uniqueCustomers: countByUser.size, repeatCustomers }
}

export async function findOrderCycleTimeSummary(filter: AnalyticsScopeFilter) {
  const rows = await prisma.order.findMany({
    where: {
      ...buildPaidOrderWhere(filter),
      status: { in: [OrderStatus.DELIVERED, OrderStatus.COMPLETED] },
      deliveredAt: { not: null },
    },
    select: { createdAt: true, deliveredAt: true },
  })
  let totalMs = 0
  let sampleCount = 0
  for (const row of rows) {
    if (!row.deliveredAt) continue
    const diffMs = row.deliveredAt.getTime() - row.createdAt.getTime()
    if (diffMs >= 0) {
      totalMs += diffMs
      sampleCount += 1
    }
  }
  const avgOrderCycleTimeHours =
    sampleCount > 0 ? Math.round((totalMs / sampleCount / 3_600_000) * 10) / 10 : null
  return { avgOrderCycleTimeHours, sampleCount }
}

export async function findTrafficSummary(
  from: Date,
  to: Date,
  utmSource?: string,
  district?: string,
) {
  const utmClause = buildUtmSqlClause(Prisma.sql`"utmSource"`, utmSource)
  const districtSessionClause = district
    ? Prisma.sql`AND "sessionId" IN (
        SELECT DISTINCT "sessionId"
        FROM "TrafficEventLog"
        WHERE "isSuspiciousClick" = false
          AND "createdAt" >= ${from}
          AND "createdAt" <= ${to}
          AND LOWER(TRIM("searchDistrict")) = LOWER(${district})
      )`
    : Prisma.empty
  const rows = await prisma.$queryRaw<
    Array<{ totalEvents: number; suspiciousClicks: number; validSessions: number }>
  >`
    SELECT
      COUNT(*)::int AS "totalEvents",
      COUNT(*) FILTER (WHERE "isSuspiciousClick" = true)::int AS "suspiciousClicks",
      COUNT(DISTINCT CASE WHEN "isSuspiciousClick" = false THEN "sessionId" END)::int AS "validSessions"
    FROM "TrafficEventLog"
    WHERE "createdAt" >= ${from}
      AND "createdAt" <= ${to}
      ${utmClause}
      ${districtSessionClause}
  `
  return rows[0] ?? { totalEvents: 0, suspiciousClicks: 0, validSessions: 0 }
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
          select: {
            itemType: true,
            unitPrice: true,
            quantity: true,
            rentalSlots: true,
            returnRequests: {
              where: { status: ReturnStatus.REFUNDED },
              select: { refundAmount: true },
            },
          },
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

export async function findDistrictDensityAggregates(
  filter: AnalyticsScopeFilter,
): Promise<{
  bookingRows: DistrictBookingAggRow[]
  orderRows: DistrictOrderAggRow[]
  venueFallbackRows: DistrictVenueFallbackRow[]
}> {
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
  const bookingUtmClause = buildUtmSqlClause(
    Prisma.sql`b."utmSource"`,
    filter.utmSource,
  )

  const orderOwnerClause = filter.ownerId
    ? Prisma.sql`AND s."ownerId" = ${filter.ownerId}`
    : Prisma.empty
  const orderVenueClause = filter.venueId
    ? Prisma.sql`AND o."venueId" = ${filter.venueId}`
    : Prisma.empty
  const orderDistrictClause = filter.district
    ? Prisma.sql`AND LOWER(COALESCE(NULLIF(TRIM(o."shippingDistrict"), ''), NULLIF(TRIM(ov."district"), ''), 'Không xác định')) = LOWER(${filter.district})`
    : Prisma.empty
  const orderSportClause = filter.sportType
    ? Prisma.sql`AND EXISTS (SELECT 1 FROM "OrderItem" oi JOIN "Product" p ON p."id" = oi."productId" WHERE oi."orderId" = o."id" AND p."sportType" = ${filter.sportType}::"SportType")`
    : Prisma.empty
  const orderUtmClause = buildUtmSqlClause(
    Prisma.sql`o."utmSource"`,
    filter.utmSource,
  )

  const [bookingRows, orderRows, venueFallbackRows] = await Promise.all([
    prisma.$queryRaw<DistrictBookingAggRow[]>`
      SELECT
        LOWER(COALESCE(NULLIF(TRIM(b."district"), ''), 'Không xác định')) AS "districtKey",
        MIN(COALESCE(NULLIF(TRIM(b."district"), ''), 'Không xác định')) AS "district",
        MIN(NULLIF(TRIM(v."province"), '')) AS "province",
        COUNT(*)::int AS "bookingCount",
        COALESCE(SUM(b."finalAmount"), 0)::bigint::text AS "courtRevenue",
        COALESCE(SUM(v."latitude"::float8), 0)::float8 AS "sumLat",
        COALESCE(SUM(v."longitude"::float8), 0)::float8 AS "sumLng",
        COUNT(v."id")::int AS "coordCount"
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
    `,
    prisma.$queryRaw<DistrictOrderAggRow[]>`
      SELECT
        LOWER(COALESCE(NULLIF(TRIM(o."shippingDistrict"), ''), NULLIF(TRIM(ov."district"), ''), 'Không xác định')) AS "districtKey",
        MIN(COALESCE(NULLIF(TRIM(o."shippingDistrict"), ''), NULLIF(TRIM(ov."district"), ''), 'Không xác định')) AS "district",
        MIN(
          COALESCE(
            CASE
              WHEN jsonb_typeof(o."deliveryInfo") = 'object'
                THEN NULLIF(TRIM(o."deliveryInfo"->>'province'), '')
              ELSE NULL
            END,
            NULLIF(TRIM(ov."province"), '')
          )
        ) AS "province",
        COUNT(*)::int AS "orderCount",
        COALESCE(
          SUM(
            GREATEST(
              o."finalTotal" - COALESCE(
                (SELECT SUM(rr."refundAmount")
                 FROM "ReturnRequest" rr
                 JOIN "OrderItem" oi ON oi."id" = rr."orderItemId"
                 WHERE oi."orderId" = o."id" AND rr."status" = 'REFUNDED'),
                0
              ),
              0
            )
          ),
          0
        )::bigint::text AS "orderRevenue",
        COALESCE(SUM(ov."latitude"::float8), 0)::float8 AS "sumLat",
        COALESCE(SUM(ov."longitude"::float8), 0)::float8 AS "sumLng",
        COUNT(ov."id")::int AS "coordCount"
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
    `,
    prisma.$queryRaw<DistrictVenueFallbackRow[]>`
      SELECT
        LOWER(TRIM(v."district")) AS "districtKey",
        MIN(NULLIF(TRIM(v."province"), '')) AS "province",
        AVG(v."latitude"::float8)::float8 AS "avgLat",
        AVG(v."longitude"::float8)::float8 AS "avgLng"
      FROM "Venue" v
      WHERE v."status" = 'ACTIVE'
      GROUP BY 1
    `,
  ])

  return { bookingRows, orderRows, venueFallbackRows }
}

const nonSystemAuditExclude: Prisma.SecurityAuditLogWhereInput = {
  actionType: {
    notIn: [
      SecurityActionType.APPROVE_VENUE,
      SecurityActionType.SUSPEND_VENUE,
      SecurityActionType.APPROVE_SHOP,
      SecurityActionType.SUSPEND_SHOP,
      SecurityActionType.UPDATE_COMMISSION,
      SecurityActionType.HIDE_REVIEW,
    ],
  },
  NOT: [
    { details: { startsWith: '[ADMIN_' } },
    { details: { startsWith: '[PARTNER_PAYOUT]' } },
  ],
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
          ...nonSystemAuditExclude,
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

  const convertedBookingsByBlogSessions = await prisma.$queryRaw<
    Array<{ id: number; sessionId: string | null; finalAmount: bigint }>
  >`
    SELECT b."id", b."sessionId", b."finalAmount"
    FROM "Booking" b
    WHERE b."paymentStatus" = 'PAID'
      AND b."status" <> 'CANCELLED'
      AND b."createdAt" >= ${from}
      AND b."createdAt" <= ${to}
      AND b."sessionId" IN (
        SELECT DISTINCT t."sessionId"
        FROM "TrafficEventLog" t
        WHERE t."isSuspiciousClick" = false
          AND t."createdAt" >= ${from}
          AND t."createdAt" <= ${to}
          AND (t."pageUrl" LIKE '/blog/%' OR t."pageUrl" LIKE '/cam-nang/%')
      )
  `

  return { articles, blogTrafficLogs, bookingGroups, convertedBookingsByBlogSessions }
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
           COALESCE(
             SUM(
               GREATEST(
                 o."finalTotal" - COALESCE(
                   (SELECT SUM(rr."refundAmount")
                    FROM "ReturnRequest" rr
                    JOIN "OrderItem" oi ON oi."id" = rr."orderItemId"
                    WHERE oi."orderId" = o."id" AND rr."status" = 'REFUNDED'),
                   0
                 ),
                 0
               )
             ),
             0
           )::bigint::text AS revenue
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
    ORDER BY SUM(
      GREATEST(
        o."finalTotal" - COALESCE(
          (SELECT SUM(rr."refundAmount")
           FROM "ReturnRequest" rr
           JOIN "OrderItem" oi ON oi."id" = rr."orderItemId"
           WHERE oi."orderId" = o."id" AND rr."status" = 'REFUNDED'),
          0
        ),
        0
      )
    ) DESC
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
        NOT: { providerTransId: { startsWith: 'PAYOUT-' } },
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
          { status: PaymentStatus.PAID, transactionType: TransactionType.WALLET_REFUND },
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
      where: { createdAt: range, ...nonSystemAuditExclude },
      _count: { _all: true },
    }),
    prisma.securityAuditLog.groupBy({
      by: ['severity'],
      where: { createdAt: range, ...nonSystemAuditExclude },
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
        ...nonSystemAuditExclude,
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
  const districtSessionClause = params.district
    ? Prisma.sql`AND "sessionId" IN (
        SELECT DISTINCT "sessionId"
        FROM "TrafficEventLog"
        WHERE "isSuspiciousClick" = false
          AND "createdAt" >= ${params.from}
          AND "createdAt" <= ${params.to}
          AND LOWER(TRIM("searchDistrict")) = LOWER(${params.district})
      )`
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
        ${districtSessionClause}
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
      WHERE sc."eventType" IN ('VIEW_VENUE', 'VIEW_PRODUCT', 'ADD_TO_CART') AND sc."createdAt" >= s1.ts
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
  const rows = await prisma.trafficEventLog.groupBy({
    by: ['ipAddress'],
    where: { createdAt: { gte: since } },
    _count: { ipAddress: true },
    having: {
      ipAddress: { _count: { gte: threshold } },
    },
    orderBy: { _count: { ipAddress: 'desc' } },
  })
  return rows.map((row) => ({
    ipAddress: row.ipAddress,
    eventCount: row._count.ipAddress,
  }))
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

export interface DailyTrafficRow {
  date: string
  estimatedUniqueVisitors: number
  sessions: number
  pageViews: number
}

export interface TrafficDailySummaryRow {
  estimatedUniqueVisitors: number
  sessions: number
  pageViews: number
}

export async function findDailyTrafficStats(params: {
  from: Date
  to: Date
  utmSource?: string
  deviceType?: string
}): Promise<{ summary: TrafficDailySummaryRow; series: DailyTrafficRow[] }> {
  const utmClause = buildUtmSqlClause(Prisma.sql`"utmSource"`, params.utmSource)
  const deviceClause = params.deviceType
    ? Prisma.sql`AND "deviceType" = ${params.deviceType}`
    : Prisma.empty

  const [summaryRows, series] = await Promise.all([
    prisma.$queryRaw<TrafficDailySummaryRow[]>`
      SELECT
        COUNT(DISTINCT COALESCE('u:' || "userId"::text, 'ip:' || "ipAddress"))::int AS "estimatedUniqueVisitors",
        COUNT(DISTINCT "sessionId")::int AS "sessions",
        COUNT(*) FILTER (WHERE "eventType" = 'PAGE_VIEW')::int AS "pageViews"
      FROM "TrafficEventLog"
      WHERE "isSuspiciousClick" = false
        AND "createdAt" >= ${params.from}
        AND "createdAt" <= ${params.to}
        ${utmClause}
        ${deviceClause}
    `,
    prisma.$queryRaw<DailyTrafficRow[]>`
      SELECT
        TO_CHAR("createdAt" + INTERVAL '7 hours', 'YYYY-MM-DD') AS "date",
        COUNT(DISTINCT COALESCE('u:' || "userId"::text, 'ip:' || "ipAddress"))::int AS "estimatedUniqueVisitors",
        COUNT(DISTINCT "sessionId")::int AS "sessions",
        COUNT(*) FILTER (WHERE "eventType" = 'PAGE_VIEW')::int AS "pageViews"
      FROM "TrafficEventLog"
      WHERE "isSuspiciousClick" = false
        AND "createdAt" >= ${params.from}
        AND "createdAt" <= ${params.to}
        ${utmClause}
        ${deviceClause}
      GROUP BY 1
      ORDER BY 1 ASC
    `,
  ])

  return {
    summary: summaryRows[0] ?? {
      estimatedUniqueVisitors: 0,
      sessions: 0,
      pageViews: 0,
    },
    series,
  }
}

export async function findUtmCampaignTrafficAttribution(
  from: Date,
  to: Date,
  utmSource?: string,
): Promise<UtmCampaignTrafficRow[]> {
  const utmClause = buildUtmSqlClause(Prisma.sql`"utmSource"`, utmSource)
  return prisma.$queryRaw<UtmCampaignTrafficRow[]>`
    SELECT
      COALESCE(NULLIF(LOWER(TRIM("utmSource")), ''), 'direct') AS "source",
      COALESCE(NULLIF(LOWER(TRIM("utmMedium")), ''), 'none') AS "medium",
      COALESCE(NULLIF(LOWER(TRIM("utmCampaign")), ''), '(chưa gắn chiến dịch)') AS "campaign",
      COUNT(DISTINCT CASE WHEN "isSuspiciousClick" = false THEN "sessionId" END)::int AS "sessions",
      COUNT(*)::int AS "events",
      COUNT(*) FILTER (WHERE "isSuspiciousClick" = true)::int AS "suspiciousClicks"
    FROM "TrafficEventLog"
    WHERE "createdAt" >= ${from}
      AND "createdAt" <= ${to}
      ${utmClause}
    GROUP BY 1, 2, 3
    ORDER BY "sessions" DESC
  `
}

export async function findUtmCampaignBookingAttribution(
  filter: AnalyticsScopeFilter,
): Promise<UtmCampaignBookingRow[]> {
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

  return prisma.$queryRaw<UtmCampaignBookingRow[]>`
    SELECT
      COALESCE(NULLIF(LOWER(TRIM(b."utmSource")), ''), 'direct') AS "source",
      COALESCE(NULLIF(LOWER(TRIM(b."utmMedium")), ''), 'none') AS "medium",
      COALESCE(NULLIF(LOWER(TRIM(b."utmCampaign")), ''), '(chưa gắn chiến dịch)') AS "campaign",
      COUNT(*)::int AS "bookings",
      COALESCE(SUM(b."finalAmount"), 0)::bigint::text AS "revenue"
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
    GROUP BY 1, 2, 3
    ORDER BY SUM(b."finalAmount") DESC
  `
}

export async function findUtmCampaignOrderAttribution(
  filter: AnalyticsScopeFilter,
): Promise<UtmCampaignOrderRow[]> {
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

  return prisma.$queryRaw<UtmCampaignOrderRow[]>`
    WITH order_net AS (
      SELECT
        COALESCE(NULLIF(LOWER(TRIM(o."utmSource")), ''), 'direct') AS "source",
        COALESCE(NULLIF(LOWER(TRIM(o."utmMedium")), ''), 'none') AS "medium",
        COALESCE(NULLIF(LOWER(TRIM(o."utmCampaign")), ''), '(chưa gắn chiến dịch)') AS "campaign",
        GREATEST(
          o."finalTotal" - COALESCE(
            (SELECT SUM(rr."refundAmount")
             FROM "ReturnRequest" rr
             JOIN "OrderItem" oi ON oi."id" = rr."orderItemId"
             WHERE oi."orderId" = o."id" AND rr."status" = 'REFUNDED'),
            0
          ),
          0
        ) AS "netRevenue"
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
    )
    SELECT
      "source",
      "medium",
      "campaign",
      COUNT(*)::int AS "orders",
      COALESCE(SUM("netRevenue"), 0)::bigint::text AS "revenue"
    FROM order_net
    GROUP BY 1, 2, 3
    ORDER BY SUM("netRevenue") DESC
  `
}

export async function findTopLandingPages(
  params: {
    from: Date
    to: Date
    utmSource?: string
    deviceType?: string
    district?: string
  },
  limit = 10,
): Promise<TopLandingPageRow[]> {
  const utmClause = buildUtmSqlClause(Prisma.sql`"utmSource"`, params.utmSource)
  const deviceClause = params.deviceType
    ? Prisma.sql`AND "deviceType" = ${params.deviceType}`
    : Prisma.empty
  const districtSessionClause = params.district
    ? Prisma.sql`AND "sessionId" IN (
        SELECT DISTINCT "sessionId"
        FROM "TrafficEventLog"
        WHERE "isSuspiciousClick" = false
          AND "createdAt" >= ${params.from}
          AND "createdAt" <= ${params.to}
          AND LOWER(TRIM("searchDistrict")) = LOWER(${params.district})
      )`
    : Prisma.empty

  return prisma.$queryRaw<TopLandingPageRow[]>`
    WITH scoped AS (
      SELECT "id", "sessionId", "eventType", "pageUrl", "createdAt"
      FROM "TrafficEventLog"
      WHERE "isSuspiciousClick" = false
        AND "createdAt" >= ${params.from}
        AND "createdAt" <= ${params.to}
        ${utmClause}
        ${deviceClause}
        ${districtSessionClause}
    ),
    first_landing AS (
      SELECT DISTINCT ON ("sessionId")
        "sessionId",
        COALESCE(NULLIF(REGEXP_REPLACE(SPLIT_PART(SPLIT_PART("pageUrl", '#', 1), '?', 1), '/+$', ''), ''), '/') AS "landingPage"
      FROM scoped
      WHERE "eventType" = 'PAGE_VIEW'
        AND "pageUrl" ~ '^/([^/\\\\]|$)'
      ORDER BY "sessionId", "createdAt" ASC, "id" ASC
    ),
    session_outcomes AS (
      SELECT
        "sessionId",
        BOOL_OR("eventType" IN ('VIEW_VENUE', 'VIEW_PRODUCT', 'ADD_TO_CART', 'BEGIN_CHECKOUT', 'BOOKING_CREATED', 'PURCHASE')) AS "isEngaged",
        BOOL_OR("eventType" IN ('BOOKING_CREATED', 'PURCHASE')) AS "isConverted"
      FROM scoped
      GROUP BY "sessionId"
    )
    SELECT
      fl."landingPage",
      COUNT(*)::int AS "sessions",
      COUNT(*) FILTER (WHERE so."isEngaged")::int AS "engagedSessions",
      COUNT(*) FILTER (WHERE so."isConverted")::int AS "conversions"
    FROM first_landing fl
    JOIN session_outcomes so ON so."sessionId" = fl."sessionId"
    GROUP BY fl."landingPage"
    ORDER BY "sessions" DESC, "conversions" DESC
    LIMIT ${limit}
  `
}

export interface CustomerAnalyticsSummaryRow {
  totalBuyers: number
  newBuyers: number
  repeatBuyers: number
}

export interface NewBuyerDailyRow {
  date: string
  newBuyers: number
}

export interface TopSpenderRow {
  userId: number
  fullName: string
  email: string
  phoneNumber: string
  purchaseCount: number
  bookingCount: number
  orderCount: number
  bookingSpent: string
  orderSpent: string
  totalSpent: string
  isNewBuyer: boolean
  isRepeatBuyer: boolean
  lastPurchaseAt: Date
}

export async function findCustomerAnalytics(
  from: Date,
  to: Date,
): Promise<{
  summary: CustomerAnalyticsSummaryRow
  newBuyersSeries: NewBuyerDailyRow[]
  topSpenders: TopSpenderRow[]
}> {
  const [summaryRows, newBuyersSeries, topSpenders] = await Promise.all([
    prisma.$queryRaw<CustomerAnalyticsSummaryRow[]>`
      WITH all_tx AS (
        SELECT
          b."userId" AS "userId",
          'B:' || b."id"::text AS "purchaseKey",
          b."createdAt" AS "createdAt"
        FROM "Booking" b
        WHERE b."paymentStatus" = 'PAID'
          AND b."status" <> 'CANCELLED'
          AND b."createdAt" <= ${to}
        UNION ALL
        SELECT
          o."userId" AS "userId",
          CASE
            WHEN o."bookingId" IS NOT NULL THEN 'B:' || o."bookingId"::text
            ELSE 'O:' || o."id"::text
          END AS "purchaseKey",
          o."createdAt" AS "createdAt"
        FROM "Order" o
        WHERE o."paymentStatus" = 'PAID'
          AND o."status" <> 'CANCELLED'
          AND o."createdAt" <= ${to}
      ),
      user_stats AS (
        SELECT
          "userId",
          MIN("createdAt") AS "firstPaidAt",
          BOOL_OR("createdAt" >= ${from}) AS "hasInPeriod",
          COUNT(DISTINCT "purchaseKey")::int AS "totalPurchases"
        FROM all_tx
        GROUP BY "userId"
      )
      SELECT
        COUNT(*) FILTER (WHERE "hasInPeriod")::int AS "totalBuyers",
        COUNT(*) FILTER (WHERE "firstPaidAt" >= ${from} AND "firstPaidAt" <= ${to})::int AS "newBuyers",
        COUNT(*) FILTER (WHERE "hasInPeriod" AND "totalPurchases" >= 2)::int AS "repeatBuyers"
      FROM user_stats
    `,
    prisma.$queryRaw<NewBuyerDailyRow[]>`
      WITH all_tx AS (
        SELECT b."userId" AS "userId", b."createdAt" AS "createdAt"
        FROM "Booking" b
        WHERE b."paymentStatus" = 'PAID'
          AND b."status" <> 'CANCELLED'
          AND b."createdAt" <= ${to}
        UNION ALL
        SELECT o."userId" AS "userId", o."createdAt" AS "createdAt"
        FROM "Order" o
        WHERE o."paymentStatus" = 'PAID'
          AND o."status" <> 'CANCELLED'
          AND o."createdAt" <= ${to}
      ),
      user_first AS (
        SELECT "userId", MIN("createdAt") AS "firstPaidAt"
        FROM all_tx
        GROUP BY "userId"
      )
      SELECT
        TO_CHAR("firstPaidAt" + INTERVAL '7 hours', 'YYYY-MM-DD') AS "date",
        COUNT(*)::int AS "newBuyers"
      FROM user_first
      WHERE "firstPaidAt" >= ${from}
        AND "firstPaidAt" <= ${to}
      GROUP BY 1
      ORDER BY 1 ASC
    `,
    prisma.$queryRaw<TopSpenderRow[]>`
      WITH period_tx AS (
        SELECT
          b."userId" AS "userId",
          'BOOKING' AS "kind",
          'B:' || b."id"::text AS "purchaseKey",
          b."finalAmount"::bigint AS "amount",
          b."createdAt" AS "createdAt"
        FROM "Booking" b
        WHERE b."paymentStatus" = 'PAID'
          AND b."status" <> 'CANCELLED'
          AND b."createdAt" >= ${from}
          AND b."createdAt" <= ${to}
        UNION ALL
        SELECT
          o."userId" AS "userId",
          'ORDER' AS "kind",
          CASE
            WHEN o."bookingId" IS NOT NULL THEN 'B:' || o."bookingId"::text
            ELSE 'O:' || o."id"::text
          END AS "purchaseKey",
          GREATEST(
            o."finalTotal" - COALESCE(
              (SELECT SUM(rr."refundAmount")
               FROM "ReturnRequest" rr
               JOIN "OrderItem" oi ON oi."id" = rr."orderItemId"
               WHERE oi."orderId" = o."id" AND rr."status" = 'REFUNDED'),
              0
            ),
            0
          )::bigint AS "amount",
          o."createdAt" AS "createdAt"
        FROM "Order" o
        WHERE o."paymentStatus" = 'PAID'
          AND o."status" <> 'CANCELLED'
          AND o."createdAt" >= ${from}
          AND o."createdAt" <= ${to}
      ),
      period_agg AS (
        SELECT
          "userId",
          COUNT(DISTINCT "purchaseKey")::int AS "purchaseCount",
          COUNT(*) FILTER (WHERE "kind" = 'BOOKING')::int AS "bookingCount",
          COUNT(*) FILTER (WHERE "kind" = 'ORDER')::int AS "orderCount",
          COALESCE(SUM("amount") FILTER (WHERE "kind" = 'BOOKING'), 0)::bigint AS "bookingSpent",
          COALESCE(SUM("amount") FILTER (WHERE "kind" = 'ORDER'), 0)::bigint AS "orderSpent",
          COALESCE(SUM("amount"), 0)::bigint AS "totalSpent",
          MAX("createdAt") AS "lastPurchaseAt"
        FROM period_tx
        GROUP BY "userId"
      ),
      top_users AS (
        SELECT *
        FROM period_agg
        ORDER BY "totalSpent" DESC, "purchaseCount" DESC, "userId" ASC
        LIMIT 10
      ),
      top_history_tx AS (
        SELECT
          b."userId" AS "userId",
          'B:' || b."id"::text AS "purchaseKey",
          b."createdAt" AS "createdAt"
        FROM "Booking" b
        JOIN top_users tu ON tu."userId" = b."userId"
        WHERE b."paymentStatus" = 'PAID'
          AND b."status" <> 'CANCELLED'
          AND b."createdAt" <= ${to}
        UNION ALL
        SELECT
          o."userId" AS "userId",
          CASE
            WHEN o."bookingId" IS NOT NULL THEN 'B:' || o."bookingId"::text
            ELSE 'O:' || o."id"::text
          END AS "purchaseKey",
          o."createdAt" AS "createdAt"
        FROM "Order" o
        JOIN top_users tu ON tu."userId" = o."userId"
        WHERE o."paymentStatus" = 'PAID'
          AND o."status" <> 'CANCELLED'
          AND o."createdAt" <= ${to}
      ),
      top_history AS (
        SELECT
          "userId",
          MIN("createdAt") AS "firstPaidAt",
          COUNT(DISTINCT "purchaseKey")::int AS "totalPurchases"
        FROM top_history_tx
        GROUP BY "userId"
      )
      SELECT
        tu."userId" AS "userId",
        u."fullName" AS "fullName",
        u."email" AS "email",
        u."phoneNumber" AS "phoneNumber",
        tu."purchaseCount" AS "purchaseCount",
        tu."bookingCount" AS "bookingCount",
        tu."orderCount" AS "orderCount",
        tu."bookingSpent"::text AS "bookingSpent",
        tu."orderSpent"::text AS "orderSpent",
        tu."totalSpent"::text AS "totalSpent",
        (th."firstPaidAt" >= ${from} AND th."firstPaidAt" <= ${to}) AS "isNewBuyer",
        (th."totalPurchases" >= 2) AS "isRepeatBuyer",
        tu."lastPurchaseAt" AS "lastPurchaseAt"
      FROM top_users tu
      JOIN "User" u ON u."id" = tu."userId"
      JOIN top_history th ON th."userId" = tu."userId"
      ORDER BY tu."totalSpent" DESC, tu."purchaseCount" DESC, tu."userId" ASC
    `,
  ])

  return {
    summary: summaryRows[0] ?? {
      totalBuyers: 0,
      newBuyers: 0,
      repeatBuyers: 0,
    },
    newBuyersSeries,
    topSpenders,
  }
}

export interface RecentTrafficEventsFilter {
  from: Date
  to: Date
  utmSource?: string
  eventType?: EventType
  deviceType?: string
  search?: string
}

export async function findRecentTrafficEvents(
  filter: RecentTrafficEventsFilter,
  skip: number,
  take: number,
) {
  const andConditions: Prisma.TrafficEventLogWhereInput[] = []
  const utmWhere = buildUtmPrismaWhere(filter.utmSource)
  if (Object.keys(utmWhere).length > 0) {
    andConditions.push(utmWhere)
  }
  if (filter.search) {
    andConditions.push({
      pageUrl: { contains: filter.search, mode: 'insensitive' },
    })
  }

  const where: Prisma.TrafficEventLogWhereInput = {
    isSuspiciousClick: false,
    createdAt: { gte: filter.from, lte: filter.to },
    ...(filter.eventType ? { eventType: filter.eventType } : {}),
    ...(filter.deviceType ? { deviceType: filter.deviceType } : {}),
    ...(andConditions.length > 0 ? { AND: andConditions } : {}),
  }

  const [totalItems, items] = await Promise.all([
    prisma.trafficEventLog.count({ where }),
    prisma.trafficEventLog.findMany({
      where,
      skip,
      take,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        sessionId: true,
        eventType: true,
        pageUrl: true,
        targetEntityType: true,
        targetEntityId: true,
        utmSource: true,
        utmMedium: true,
        utmCampaign: true,
        deviceType: true,
        searchDistrict: true,
        createdAt: true,
        user: {
          select: { id: true, fullName: true, email: true },
        },
      },
    }),
  ])

  return { totalItems, items }
}

export async function findProductsBriefByIdsOrSlugs(ids: number[], slugs: string[]) {
  if (ids.length === 0 && slugs.length === 0) return []
  const orConditions: Prisma.ProductWhereInput[] = []
  if (ids.length > 0) orConditions.push({ id: { in: ids } })
  if (slugs.length > 0) orConditions.push({ slug: { in: slugs } })
  return prisma.product.findMany({
    where: { OR: orConditions },
    select: { id: true, name: true, slug: true },
  })
}

export async function findVenuesBriefByIdsOrSlugs(ids: number[], slugs: string[]) {
  if (ids.length === 0 && slugs.length === 0) return []
  const orConditions: Prisma.VenueWhereInput[] = []
  if (ids.length > 0) orConditions.push({ id: { in: ids } })
  if (slugs.length > 0) orConditions.push({ slug: { in: slugs } })
  return prisma.venue.findMany({
    where: { OR: orConditions },
    select: { id: true, name: true, slug: true },
  })
}
