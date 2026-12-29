import { describe, it, expect, vi } from 'vitest'
import type { Request } from 'express'
import {
  EventType,
  PaymentStatus,
  SecurityActionType,
  SeverityLevel,
  UserRole,
} from '@/generated/prisma/client'
import { ForbiddenError, NotFoundError } from '@/common/errors'

vi.mock('@/config/env.config', () => ({
  envConfig: {
    NODE_ENV: 'test',
  },
}))

vi.mock('@/database/redis', () => ({
  incrWithTtl: vi.fn(),
}))

vi.mock('@/common/logger', () => ({
  createLogger: () => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}))

vi.mock('@/modules/engage-promo/notification/notification.service', () => ({
  notifyAdmins: vi.fn(),
}))

vi.mock('@/middlewares/interceptors/audit-log.interceptor', () => ({
  recordSecurityAuditLog: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('./analytics.repo')

import { incrWithTtl } from '@/database/redis'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import { notifyAdmins } from '@/modules/engage-promo/notification/notification.service'
import * as analyticsRepo from './analytics.repo'
import {
  dashboardFilterQuerySchema,
  trafficDailyQuerySchema,
} from './analytics.schema'
import * as analyticsService from './analytics.service'

const fakeReq = {
  headers: { 'x-forwarded-for': '203.0.113.10, 10.0.0.1' },
  ip: '203.0.113.10',
} as unknown as Request

describe('analytics.service', () => {
  describe('trackEvent', () => {
    it('gắn cờ isSuspiciousClick=true ngay từ mốc >= 20 sự kiện trong 1 phút và giữ false khi < 20', async () => {
      vi.mocked(incrWithTtl).mockResolvedValueOnce(19).mockResolvedValueOnce(20)
      vi.mocked(analyticsRepo.createTrafficEventLog)
        .mockResolvedValueOnce({
          id: 1n,
          sessionId: 'sess-1234',
          eventType: EventType.SEARCH_VENUE,
          isSuspiciousClick: false,
          createdAt: new Date('2026-12-14T10:00:00.000Z'),
        })
        .mockResolvedValueOnce({
          id: 2n,
          sessionId: 'sess-1234',
          eventType: EventType.SEARCH_VENUE,
          isSuspiciousClick: true,
          createdAt: new Date('2026-12-14T10:00:05.000Z'),
        })

      const normal = await analyticsService.trackEvent(
        {
          sessionId: 'sess-1234',
          eventType: EventType.SEARCH_VENUE,
          pageUrl: '/venues?district=quan-7',
          searchDistrict: '  Quận   7 ',
        },
        fakeReq,
        50,
      )
      expect(normal.isSuspiciousClick).toBe(false)

      const flagged = await analyticsService.trackEvent(
        {
          sessionId: 'sess-1234',
          eventType: EventType.SEARCH_VENUE,
          pageUrl: '/venues?district=quan-7',
          utmSource: 'facebook',
          searchDistrict: '  Quận   7 ',
        },
        fakeReq,
        50,
      )

      expect(analyticsRepo.createTrafficEventLog).toHaveBeenLastCalledWith(
        expect.objectContaining({
          userId: 50,
          ipAddress: '203.0.113.10',
          searchDistrict: 'Quận 7',
          isSuspiciousClick: true,
        }),
      )
      expect(flagged.isSuspiciousClick).toBe(true)
    })

    it('vẫn ghi nhận sự kiện bình thường (isSuspiciousClick=false) khi Redis lỗi tạm thời', async () => {
      vi.mocked(incrWithTtl).mockRejectedValue(new Error('Redis timeout'))
      vi.mocked(analyticsRepo.createTrafficEventLog).mockResolvedValue({
        id: 2n,
        sessionId: 'sess-5678',
        eventType: EventType.PAGE_VIEW,
        isSuspiciousClick: false,
        createdAt: new Date('2026-12-14T10:00:00.000Z'),
      })

      const result = await analyticsService.trackEvent(
        {
          sessionId: 'sess-5678',
          eventType: EventType.PAGE_VIEW,
          pageUrl: '/',
        },
        fakeReq,
      )

      expect(analyticsRepo.createTrafficEventLog).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: null,
          isSuspiciousClick: false,
        }),
      )
      expect(result.isSuspiciousClick).toBe(false)
    })

    it('bỏ qua ghi nhận TrafficEventLog khi user đã tắt analyticsTracking', async () => {
      vi.mocked(analyticsRepo.findUserPrivacyPreferencesById).mockResolvedValueOnce({
        privacyPreferences: {
          gpsLocation: false,
          abandonedCartEmail: true,
          analyticsTracking: false,
        },
      })
      vi.mocked(analyticsRepo.createTrafficEventLog).mockClear()

      const result = await analyticsService.trackEvent(
        { sessionId: 'sess-optout', eventType: EventType.PAGE_VIEW, pageUrl: '/san' },
        fakeReq,
        50,
      )

      expect(analyticsRepo.createTrafficEventLog).not.toHaveBeenCalled()
      expect(result).toMatchObject({
        id: null,
        sessionId: 'sess-optout',
        eventType: EventType.PAGE_VIEW,
        isSuspiciousClick: false,
        skipped: true,
      })
    })
  })

  describe('getOverview & Partner ABAC scoping', () => {
    it('chặn PARTNER xem thống kê cụm sân không thuộc sở hữu của mình và ghi ABAC_DENIED khi có req', async () => {
      vi.mocked(analyticsRepo.findVenueOwnerById).mockResolvedValue({
        id: 10,
        ownerId: 999,
      })

      await expect(
        analyticsService.getOverview(
          { venueId: 10 },
          { userId: 20, role: UserRole.PARTNER },
          fakeReq,
        ),
      ).rejects.toThrow(ForbiddenError)

      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.ABAC_DENIED,
          targetEntity: 'Venue',
          targetId: 10,
          userId: 20,
        }),
      )
    })

    it('ném NotFoundError nếu PARTNER lọc theo venueId không tồn tại', async () => {
      vi.mocked(analyticsRepo.findVenueOwnerById).mockResolvedValue(null)

      await expect(
        analyticsService.getOverview(
          { venueId: 404 },
          { userId: 20, role: UserRole.PARTNER },
        ),
      ).rejects.toThrow(NotFoundError)
    })

    it('tổng hợp KPI doanh thu, hoa hồng và tỷ lệ chuyển đổi chính xác cho ADMIN', async () => {
      vi.mocked(analyticsRepo.findBookingSummary).mockResolvedValue({
        _count: { _all: 15 },
        _sum: { finalAmount: 4_500_000n, platformCommission: 450_000n },
      })
      vi.mocked(analyticsRepo.findOrderSummary).mockResolvedValue({
        _count: { _all: 5 },
        _sum: { finalTotal: 1_500_000n, platformCommission: 150_000n },
      })
      vi.mocked(analyticsRepo.findTrafficSummary).mockResolvedValue({
        totalEvents: 500,
        suspiciousClicks: 10,
        validSessions: 200,
      })

      const result = await analyticsService.getOverview(
        {},
        { userId: 1, role: UserRole.ADMIN },
      )

      expect(result.kpis).toEqual({
        totalRevenue: '6000000',
        courtRevenue: '4500000',
        orderRevenue: '1500000',
        totalPlatformCommission: '600000',
        totalBookings: 15,
        totalOrders: 5,
        totalEvents: 500,
        validSessions: 200,
        suspiciousClicks: 10,
        conversionRatePercent: 10,
      })
    })
  })

  describe('getRevenueBreakdown & getConversionFunnel', () => {
    it('tính tổng doanh thu từng kỳ từ courtRevenue + auxRevenue + marketplaceRevenue bằng BigInt', async () => {
      vi.mocked(analyticsRepo.findRevenueSourceRecords).mockResolvedValue({
        bookings: [
          {
            createdAt: new Date('2026-11-10T03:00:00.000Z'),
            finalAmount: 2_000_000n,
          },
        ],
        orders: [
          {
            createdAt: new Date('2026-11-11T03:00:00.000Z'),
            venueId: 1,
            finalTotal: 500_000n,
            itemsSubTotal: 500_000n,
            items: [
              { itemType: 'RENTAL' as never, unitPrice: 300_000n, quantity: 1, rentalSlots: 1, returnRequests: [] },
              { itemType: 'SALE' as never, unitPrice: 200_000n, quantity: 1, rentalSlots: 1, returnRequests: [] },
            ],
          },
          {
            createdAt: new Date('2026-11-12T03:00:00.000Z'),
            venueId: null,
            finalTotal: 1_200_000n,
            itemsSubTotal: 1_200_000n,
            items: [],
          },
        ],
      })

      const result = await analyticsService.getRevenueBreakdown(
        { granularity: 'month' },
        { userId: 1, role: UserRole.ADMIN },
      )

      expect(result.series[0]).toMatchObject({
        courtRevenue: '2000000',
        auxRevenue: '500000',
        auxRentalRevenue: '300000',
        auxSaleRevenue: '200000',
        marketplaceRevenue: '1200000',
        totalRevenue: '3700000',
      })
    })

    it('dựng đúng 5 tầng phễu chuyển đổi không cộng trùng session và tính step/overall conversion rate', async () => {
      vi.mocked(analyticsRepo.findFunnelEventCounts).mockResolvedValue([
        { eventType: EventType.PAGE_VIEW, uniqueSessions: 1000, totalEvents: 2400 },
        { eventType: EventType.VIEW_VENUE, uniqueSessions: 300, totalEvents: 500 },
        { eventType: EventType.VIEW_PRODUCT, uniqueSessions: 200, totalEvents: 350 },
        { eventType: EventType.ADD_TO_CART, uniqueSessions: 150, totalEvents: 180 },
        { eventType: EventType.BEGIN_CHECKOUT, uniqueSessions: 90, totalEvents: 95 },
        { eventType: EventType.BOOKING_CREATED, uniqueSessions: 35, totalEvents: 35 },
        { eventType: EventType.PURCHASE, uniqueSessions: 25, totalEvents: 25 },
      ])
      vi.mocked(analyticsRepo.findSequentialFunnelCounts).mockResolvedValue({
        pageViewSessions: 1000,
        viewDetailSessions: 450,
        addToCartSessions: 150,
        beginCheckoutSessions: 90,
        conversionSessions: 55,
      })

      const result = await analyticsService.getConversionFunnel({})

      expect(result.stages).toEqual([
        {
          stage: 'PAGE_VIEW',
          label: 'Truy cập trang',
          sessions: 1000,
          stepConversionPercent: 100,
          overallConversionPercent: 100,
        },
        {
          stage: 'VIEW_DETAIL',
          label: 'Xem sân / sản phẩm',
          sessions: 450,
          stepConversionPercent: 45,
          overallConversionPercent: 45,
        },
        {
          stage: 'ADD_TO_CART',
          label: 'Thêm vào giỏ hàng',
          sessions: 150,
          stepConversionPercent: 33.33,
          overallConversionPercent: 15,
        },
        {
          stage: 'BEGIN_CHECKOUT',
          label: 'Bắt đầu thanh toán',
          sessions: 90,
          stepConversionPercent: 60,
          overallConversionPercent: 9,
        },
        {
          stage: 'CONVERSION',
          label: 'Đặt sân / Mua hàng thành công',
          sessions: 55,
          stepConversionPercent: 61.11,
          overallConversionPercent: 5.5,
        },
      ])
    })

    it('getBookingHeatmap & getDistrictDensity trả về dữ liệu heatmap và mật độ theo quận/huyện', async () => {
      vi.mocked(analyticsRepo.findHeatmapBookings).mockResolvedValue([
        {
          sportType: 'FOOTBALL' as never,
          bookingDate: new Date('2026-12-19T00:00:00.000Z'),
          startTime: new Date('1970-01-01T19:00:00.000Z'),
          slotCategory: 'PEAK_HOUR' as never,
          finalAmount: 3_600_000n,
        },
      ])
      vi.mocked(analyticsRepo.findAvailableCourtCountsBySport).mockResolvedValue([
        { sportType: 'FOOTBALL' as never, courtCount: 4 },
      ])
      vi.mocked(analyticsRepo.findDistrictDensityAggregates).mockResolvedValue({
        bookingRows: [
          {
            districtKey: 'quận 7',
            district: 'Quận 7',
            province: 'TP. Hồ Chí Minh',
            bookingCount: 2,
            courtRevenue: '3000000',
            sumLat: 21.468,
            sumLng: 213.442,
            coordCount: 2,
          },
        ],
        orderRows: [
          {
            districtKey: 'quận 7',
            district: 'Quận 7',
            province: 'TP. Hồ Chí Minh',
            orderCount: 1,
            orderRevenue: '1200000',
            sumLat: 0,
            sumLng: 0,
            coordCount: 0,
          },
          {
            districtKey: 'tp. thủ dầu một',
            district: 'TP. Thủ Dầu Một',
            province: 'Bình Dương',
            orderCount: 1,
            orderRevenue: '500000',
            sumLat: 0,
            sumLng: 0,
            coordCount: 0,
          },
        ],
        venueFallbackRows: [
          {
            districtKey: 'tp. thủ dầu một',
            province: 'Bình Dương',
            avgLat: 10.98,
            avgLng: 106.65,
          },
        ],
      })

      const heatmapRes = await analyticsService.getBookingHeatmap(
        { dateField: 'bookingDate' },
        { userId: 1, role: UserRole.ADMIN },
      )
      const densityRes = await analyticsService.getDistrictDensity(
        {},
        { userId: 1, role: UserRole.ADMIN },
      )

      expect(heatmapRes.cells).toHaveLength(1)
      expect(heatmapRes.cells[0]).toMatchObject({
        dayOfWeek: 6,
        hour: 19,
        slotCategory: 'PEAK_HOUR',
        bookings: 1,
        revenue: '3600000',
      })
      expect(heatmapRes.totalAvailableCourts).toBe(4)
      expect(densityRes.districts[0]).toMatchObject({
        district: 'Quận 7',
        province: 'TP. Hồ Chí Minh',
        bookingCount: 2,
        orderCount: 1,
        totalRevenue: '4200000',
        avgLat: 10.734,
        avgLng: 106.721,
      })
      expect(densityRes.districts[1]).toMatchObject({
        district: 'TP. Thủ Dầu Một',
        province: 'TP. Hồ Chí Minh',
        avgLat: 10.98,
        avgLng: 106.65,
      })
      expect(densityRes.provinces[0]).toMatchObject({
        province: 'TP. Hồ Chí Minh',
        totalRevenue: '4700000',
      })
    })
  })

  describe('getUtmAttribution & getOperationalSafety', () => {
    it('gộp traffic, booking và order theo utmSource và sắp xếp giảm dần theo tổng doanh thu', async () => {
      vi.mocked(analyticsRepo.findUtmTrafficAttribution).mockResolvedValue([
        { source: 'facebook', sessions: 100, events: 300, suspiciousClicks: 5 },
        { source: 'google', sessions: 80, events: 200, suspiciousClicks: 0 },
      ])
      vi.mocked(analyticsRepo.findUtmBookingAttribution).mockResolvedValue([
        { source: 'google', bookings: 10, revenue: '3000000' },
        { source: 'facebook', bookings: 5, revenue: '1000000' },
      ])
      vi.mocked(analyticsRepo.findUtmOrderAttribution).mockResolvedValue([
        { source: 'facebook', orders: 5, revenue: '500000' },
      ])

      const result = await analyticsService.getUtmAttribution(
        {},
        { userId: 1, role: UserRole.ADMIN },
      )

      expect(result.sources[0]).toMatchObject({
        source: 'google',
        totalRevenue: '3000000',
        conversionRatePercent: 12.5,
      })
      expect(result.sources[1]).toMatchObject({
        source: 'facebook',
        totalRevenue: '1500000',
        conversionRatePercent: 10,
      })
    })

    it('tính chính xác tỷ lệ lỗi thanh toán, hủy đơn và click ảo cho khu vực giám sát an toàn', async () => {
      vi.mocked(analyticsRepo.findOperationalSafetyStats).mockResolvedValue({
        paymentByStatus: [
          { status: PaymentStatus.PAID, _count: { _all: 95 } },
          { status: PaymentStatus.FAILED, _count: { _all: 5 } },
        ] as never,
        paymentErrorCodes: [{ errorCode: 'CHECKSUM_ERR', _count: { _all: 3 } }] as never,
        auditByAction: [{ actionType: SecurityActionType.LOGIN_FAILED, _count: { _all: 12 } }],
        auditBySeverity: [{ severity: SeverityLevel.WARNING, _count: { _all: 12 } }],
        topSuspiciousAuditIps: [{ ipAddress: '1.2.3.4', _count: { _all: 8 } }] as never,
        totalBookings: 100,
        cancelledBookings: 8,
        totalOrders: 50,
        cancelledOrders: 5,
        totalTrafficEvents: 1000,
        suspiciousClickEvents: 25,
        topFraudClickIps: [{ ipAddress: '9.8.7.6', _count: { _all: 25 } }] as never,
      })

      vi.mocked(analyticsRepo.findSafetyIncidentTimestamps).mockResolvedValue({
        failedPayments: [{ createdAt: new Date('2026-12-15T05:00:00.000Z') }],
        securityIncidents: [{ createdAt: new Date('2026-12-15T06:00:00.000Z') }],
        cancelledBookings: [{ createdAt: new Date('2026-12-15T07:00:00.000Z') }],
        cancelledOrders: [{ createdAt: new Date('2026-12-15T08:00:00.000Z') }],
        suspiciousClicks: [{ createdAt: new Date('2026-12-15T09:00:00.000Z') }],
      })
      vi.mocked(analyticsRepo.findCancelledCountsByUser).mockResolvedValue({
        bookingGroups: [{ userId: 42, _count: { _all: 2 } }] as never,
        orderGroups: [{ userId: 42, _count: { _all: 2 } }] as never,
      })
      vi.mocked(analyticsRepo.findUsersBriefByIds).mockResolvedValue([
        { id: 42, fullName: 'Nguyen Van B', email: 'b@example.com' },
      ])

      const result = await analyticsService.getOperationalSafety({})

      expect(result.paymentHealth.failureRatePercent).toBe(5)
      expect(result.cancellationMonitoring.bookingCancelRatePercent).toBe(8)
      expect(result.cancellationMonitoring.orderCancelRatePercent).toBe(10)
      expect(result.cancellationMonitoring.topCancellingUsers[0]).toMatchObject({
        userId: 42,
        isAbnormal: true,
      })
      expect(result.dailyTrend).toHaveLength(1)
      expect(result.clickFraudMonitoring.fraudRatePercent).toBe(2.5)
    })
  })

  describe('scanAndFlagSuspiciousClicks (cron hook)', () => {
    it('trả về 0 và không cảnh báo admin nếu không có IP nào vượt ngưỡng', async () => {
      vi.mocked(analyticsRepo.findSuspiciousIpsInWindow).mockResolvedValue([])

      const result = await analyticsService.scanAndFlagSuspiciousClicks({
        windowMinutes: 1,
        threshold: 20,
      })

      expect(analyticsRepo.markEventsSuspiciousByIps).not.toHaveBeenCalled()
      expect(notifyAdmins).not.toHaveBeenCalled()
      expect(result).toEqual({ flaggedIpCount: 0, flaggedEventCount: 0, ips: [] })
    })

    it('gắn cờ toàn bộ log chưa bị đánh dấu của IP nghi ngờ và gửi cảnh báo cho ADMIN', async () => {
      vi.mocked(analyticsRepo.findSuspiciousIpsInWindow).mockResolvedValue([
        { ipAddress: '203.0.113.99', eventCount: 45 },
      ])
      vi.mocked(analyticsRepo.markEventsSuspiciousByIps).mockResolvedValue({ count: 30 })

      const result = await analyticsService.scanAndFlagSuspiciousClicks({
        windowMinutes: 5,
        threshold: 20,
      })

      expect(analyticsRepo.markEventsSuspiciousByIps).toHaveBeenCalledWith(
        ['203.0.113.99'],
        expect.any(Date),
      )
      expect(notifyAdmins).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'SYSTEM_ALERT',
          data: { flaggedIpCount: 1, flaggedEventCount: 30 },
        }),
      )
      expect(result).toEqual({
        flaggedIpCount: 1,
        flaggedEventCount: 30,
        ips: ['203.0.113.99'],
      })
    })

    it('trả về 0% an toàn khi mọi mẫu số ở getOperationalSafety bằng 0', async () => {
      vi.mocked(analyticsRepo.findOperationalSafetyStats).mockResolvedValue({
        paymentByStatus: [],
        paymentErrorCodes: [],
        auditByAction: [],
        auditBySeverity: [],
        topSuspiciousAuditIps: [],
        totalBookings: 0,
        cancelledBookings: 0,
        totalOrders: 0,
        cancelledOrders: 0,
        totalTrafficEvents: 0,
        suspiciousClickEvents: 0,
        topFraudClickIps: [],
      })

      vi.mocked(analyticsRepo.findSafetyIncidentTimestamps).mockResolvedValue({
        failedPayments: [],
        securityIncidents: [],
        cancelledBookings: [],
        cancelledOrders: [],
        suspiciousClicks: [],
      })
      vi.mocked(analyticsRepo.findCancelledCountsByUser).mockResolvedValue({
        bookingGroups: [],
        orderGroups: [],
      })
      vi.mocked(analyticsRepo.findUsersBriefByIds).mockResolvedValue([])

      const result = await analyticsService.getOperationalSafety({})

      expect(result.paymentHealth.failureRatePercent).toBe(0)
      expect(result.cancellationMonitoring.bookingCancelRatePercent).toBe(0)
      expect(result.clickFraudMonitoring.fraudRatePercent).toBe(0)
      expect(result.dailyTrend).toEqual([])
      expect(result.cancellationMonitoring.topCancellingUsers).toEqual([])
    })

    it('getSeoPerformance ghép đúng attributedBookings và areaBookings theo district + sportType', async () => {
      vi.mocked(analyticsRepo.findSeoPerformanceSources).mockResolvedValue({
        articles: [
          {
            id: 1,
            title: 'Top sân bóng đá Quận 7',
            slug: 'top-san-bong-da-q7',
            targetDistrict: 'Quận 7',
            sportType: 'FOOTBALL' as never,
            viewCount: 500,
            publishedAt: new Date('2026-12-01T00:00:00.000Z'),
          },
        ],
        blogTrafficLogs: [
          { sessionId: 'sess-blog-1', pageUrl: '/blog/top-san-bong-da-q7?utm_source=google' },
        ],
        bookingGroups: [
          {
            district: 'Quận 7',
            sportType: 'FOOTBALL',
            _count: { _all: 4 },
            _sum: { finalAmount: 1_200_000n },
          },
        ] as never,
        convertedBookingsByBlogSessions: [
          { id: 101, sessionId: 'sess-blog-1', finalAmount: 350_000n },
        ],
      })

      const result = await analyticsService.getSeoPerformance({})

      expect(result.totalArticles).toBe(1)
      expect(result.totalViews).toBe(500)
      expect(result.attributedSummary).toEqual({
        bookings: 1,
        revenue: '350000',
      })
      expect(result.articles[0]).toMatchObject({
        trackedSessions: 1,
        attributedBookings: 1,
        attributedRevenue: '350000',
        areaBookings: 4,
        areaRevenue: '1200000',
      })
    })

    it('getSeoPerformance khử trùng attributedSummary khi 1 sessionId đọc 2 bài viết và đặt 1 booking', async () => {
      vi.mocked(analyticsRepo.findSeoPerformanceSources).mockResolvedValue({
        articles: [
          {
            id: 1,
            title: 'Bài 1',
            slug: 'bai-1',
            targetDistrict: 'Quận 7',
            sportType: 'FOOTBALL' as never,
            viewCount: 100,
            publishedAt: new Date('2026-12-01T00:00:00.000Z'),
          },
          {
            id: 2,
            title: 'Bài 2',
            slug: 'bai-2',
            targetDistrict: 'Quận 7',
            sportType: 'FOOTBALL' as never,
            viewCount: 200,
            publishedAt: new Date('2026-12-02T00:00:00.000Z'),
          },
        ],
        blogTrafficLogs: [
          { sessionId: 'sess-shared', pageUrl: '/blog/bai-1' },
          { sessionId: 'sess-shared', pageUrl: '/blog/bai-2' },
        ],
        bookingGroups: [] as never,
        convertedBookingsByBlogSessions: [
          { id: 500, sessionId: 'sess-shared', finalAmount: 400_000n },
        ],
      })

      const result = await analyticsService.getSeoPerformance({})

      expect(result.articles[0].attributedBookings).toBe(1)
      expect(result.articles[1].attributedBookings).toBe(1)
      expect(result.attributedSummary).toEqual({
        bookings: 1,
        revenue: '400000',
      })
    })
  })

  describe('recordServerAnalyticsEvent', () => {
    it('ưu tiên kế thừa deviceType từ sessionId thay vì User-Agent của webhook server', async () => {
      vi.mocked(analyticsRepo.findLatestDeviceTypeBySessionId).mockResolvedValueOnce('mobile')
      vi.mocked(analyticsRepo.createTrafficEventLog).mockResolvedValueOnce({} as never)

      const webhookReq = {
        headers: { 'user-agent': 'SePay-Webhook/1.0' },
        ip: '103.1.2.3',
      } as unknown as Request

      await analyticsService.recordServerAnalyticsEvent({
        eventType: EventType.PURCHASE,
        userId: 20,
        sessionId: 'sess-mobile-1',
        pageUrl: '/shop/checkout',
        targetEntityType: 'Order',
        targetEntityId: 88,
        skipUserAgentDeviceFallback: true,
        req: webhookReq,
      })

      expect(analyticsRepo.findLatestDeviceTypeBySessionId).toHaveBeenCalledWith('sess-mobile-1')
      expect(analyticsRepo.createTrafficEventLog).toHaveBeenCalledWith(
        expect.objectContaining({ deviceType: 'mobile' }),
      )
    })

    it('giữ deviceType = null khi skipUserAgentDeviceFallback = true và chưa có log session trước đó', async () => {
      vi.mocked(analyticsRepo.findLatestDeviceTypeBySessionId).mockResolvedValueOnce(null)
      vi.mocked(analyticsRepo.createTrafficEventLog).mockResolvedValueOnce({} as never)

      const webhookReq = {
        headers: { 'user-agent': 'SePay-Webhook/1.0' },
        ip: '103.1.2.3',
      } as unknown as Request

      await analyticsService.recordServerAnalyticsEvent({
        eventType: EventType.PURCHASE,
        userId: 20,
        sessionId: 'sess-unknown',
        pageUrl: '/shop/checkout',
        skipUserAgentDeviceFallback: true,
        req: webhookReq,
      })

      expect(analyticsRepo.createTrafficEventLog).toHaveBeenCalledWith(
        expect.objectContaining({ deviceType: null }),
      )
    })
  })

  describe('getDailyTraffic', () => {
    it('truyền đúng filter và trả về summary, series theo ngày', async () => {
      const from = new Date('2026-12-01T00:00:00.000+07:00')
      const to = new Date('2026-12-07T23:59:59.999+07:00')
      vi.mocked(analyticsRepo.findDailyTrafficStats).mockResolvedValueOnce({
        summary: {
          estimatedUniqueVisitors: 42,
          sessions: 68,
          pageViews: 195,
        },
        series: [
          {
            date: '2026-12-01',
            estimatedUniqueVisitors: 20,
            sessions: 30,
            pageViews: 90,
          },
          {
            date: '2026-12-02',
            estimatedUniqueVisitors: 25,
            sessions: 38,
            pageViews: 105,
          },
        ],
      })

      const result = await analyticsService.getDailyTraffic({
        from,
        to,
        utmSource: 'google',
        deviceType: 'mobile',
      })

      expect(analyticsRepo.findDailyTrafficStats).toHaveBeenCalledWith({
        from,
        to,
        utmSource: 'google',
        deviceType: 'mobile',
      })
      expect(result.period).toEqual({ from, to })
      expect(result.summary).toEqual({
        estimatedUniqueVisitors: 42,
        sessions: 68,
        pageViews: 195,
      })
      expect(result.series).toHaveLength(2)
    })

    it('dùng khoảng mặc định 90 ngày khi không truyền from/to', async () => {
      vi.mocked(analyticsRepo.findDailyTrafficStats).mockResolvedValueOnce({
        summary: { estimatedUniqueVisitors: 0, sessions: 0, pageViews: 0 },
        series: [],
      })

      const result = await analyticsService.getDailyTraffic({})
      const spanDays = Math.round(
        (result.period.to.getTime() - result.period.from.getTime()) /
          (24 * 60 * 60 * 1000),
      )
      expect(spanDays).toBe(90)
      expect(result.series).toEqual([])
    })
  })

  describe('getCustomerAnalytics', () => {
    it('tính đúng tỷ lệ quay lại, trả về chuỗi khách mới và top 10 chi tiêu', async () => {
      const from = new Date('2026-12-01T00:00:00.000+07:00')
      const to = new Date('2026-12-20T23:59:59.999+07:00')
      const lastPurchaseAt = new Date('2026-12-19T12:00:00.000Z')
      vi.mocked(analyticsRepo.findCustomerAnalytics).mockResolvedValueOnce({
        summary: {
          totalBuyers: 8,
          newBuyers: 5,
          repeatBuyers: 3,
        },
        newBuyersSeries: [
          { date: '2026-12-01', newBuyers: 2 },
          { date: '2026-12-05', newBuyers: 3 },
        ],
        topSpenders: [
          {
            userId: 10,
            fullName: 'Nguyen Van A',
            email: 'a@example.com',
            phoneNumber: '0901234567',
            purchaseCount: 4,
            bookingCount: 3,
            orderCount: 2,
            bookingSpent: '900000',
            orderSpent: '450000',
            totalSpent: '1350000',
            isNewBuyer: false,
            isRepeatBuyer: true,
            lastPurchaseAt,
          },
        ],
      })

      const result = await analyticsService.getCustomerAnalytics({ from, to })

      expect(analyticsRepo.findCustomerAnalytics).toHaveBeenCalledWith(from, to)
      expect(result.period).toEqual({ from, to })
      expect(result.summary).toEqual({
        totalBuyers: 8,
        newBuyers: 5,
        repeatBuyers: 3,
        repeatRatePercent: 37.5,
      })
      expect(result.newBuyersSeries).toHaveLength(2)
      expect(result.topSpenders[0]).toMatchObject({
        userId: 10,
        totalSpent: '1350000',
        isRepeatBuyer: true,
      })
    })

    it('trả repeatRatePercent = 0 an toàn khi totalBuyers = 0', async () => {
      vi.mocked(analyticsRepo.findCustomerAnalytics).mockResolvedValueOnce({
        summary: { totalBuyers: 0, newBuyers: 0, repeatBuyers: 0 },
        newBuyersSeries: [],
        topSpenders: [],
      })

      const result = await analyticsService.getCustomerAnalytics({})
      const spanDays = Math.round(
        (result.period.to.getTime() - result.period.from.getTime()) /
          (24 * 60 * 60 * 1000),
      )
      expect(spanDays).toBe(90)
      expect(result.summary.repeatRatePercent).toBe(0)
      expect(result.newBuyersSeries).toEqual([])
      expect(result.topSpenders).toEqual([])
    })
  })

  describe('analytics.schema - date range guard', () => {
    it('từ chối khoảng ngày thống kê vượt quá 366 ngày', () => {
      const tooWide = dashboardFilterQuerySchema.safeParse({
        from: '2025-01-01',
        to: '2026-06-01',
      })
      expect(tooWide.success).toBe(false)

      const valid = dashboardFilterQuerySchema.safeParse({
        from: '2026-01-01',
        to: '2026-12-31',
      })
      expect(valid.success).toBe(true)
    })

    it('trafficDailyQuerySchema từ chối from lớn hơn to', () => {
      const invalid = trafficDailyQuerySchema.safeParse({
        from: '2026-12-10',
        to: '2026-12-01',
      })
      expect(invalid.success).toBe(false)

      const valid = trafficDailyQuerySchema.safeParse({
        from: '2026-12-01',
        to: '2026-12-10',
        utmSource: 'facebook',
        deviceType: 'desktop',
      })
      expect(valid.success).toBe(true)
    })
  })
})
