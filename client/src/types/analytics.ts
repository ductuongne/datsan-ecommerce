import type { SportType, TimeSlotCategory } from './booking'
import type { SecurityActionType, SeverityLevel } from './auth'
import type { SeoMetadata } from './shop'

export type ArticleStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'

export interface SeoArticleItem {
  id: number
  authorId: number
  targetDistrict: string
  sportType: SportType | null
  title: string
  slug: string
  content: string
  thumbnailUrl: string
  seoMetadata: SeoMetadata
  viewCount: number
  status: ArticleStatus
  publishedAt: string | null
  author?: {
    id: number
    fullName: string
    avatarUrl: string | null
  }
}

export interface CreateArticleRequest {
  targetDistrict: string
  sportType?: SportType | null
  title: string
  slug?: string
  content: string
  thumbnailUrl: string
  seoMetadata?: SeoMetadata
  status?: ArticleStatus
}

export type UpdateArticleRequest = Partial<CreateArticleRequest>

export interface UpdateArticleStatusRequest {
  status: ArticleStatus
}

export interface ListArticlesQuery {
  page?: number
  limit?: number
  targetDistrict?: string
  sportType?: SportType
  status?: ArticleStatus
  includeAll?: boolean
  search?: string
}

export type EventType =
  | 'PAGE_VIEW'
  | 'SEARCH_VENUE'
  | 'VIEW_VENUE'
  | 'VIEW_PRODUCT'
  | 'CLICK_REFERRAL'
  | 'ADD_TO_CART'
  | 'BEGIN_CHECKOUT'
  | 'BOOKING_CREATED'
  | 'PURCHASE'

export type DeviceType = 'desktop' | 'mobile' | 'tablet' | 'other'

export interface TrackEventRequest {
  sessionId: string
  eventType: EventType
  pageUrl: string
  targetEntityType?: string
  targetEntityId?: number
  utmSource?: string
  utmMedium?: string
  utmCampaign?: string
  deviceType?: DeviceType
  userLatitude?: number
  userLongitude?: number
  searchDistrict?: string
}

export type AnalyticsGranularity = 'day' | 'month'

export interface DashboardFilterQuery {
  from?: string
  to?: string
  venueId?: number
  district?: string
  sportType?: SportType
  utmSource?: string
}

export interface RevenueBreakdownQuery extends DashboardFilterQuery {
  granularity?: AnalyticsGranularity
}

export interface FunnelQuery {
  from?: string
  to?: string
  utmSource?: string
  deviceType?: DeviceType
  district?: string
}

export interface SafetyFilterQuery {
  from?: string
  to?: string
}

export interface AnalyticsOverviewData {
  period: {
    from: string
    to: string
  }
  kpis: {
    totalRevenue: string
    courtRevenue: string
    orderRevenue: string
    totalPlatformCommission: string
    totalBookings: number
    totalOrders: number
    averageOrderValue: string
    returnRatePercent: number
    returnedOrders: number
    deliveredOrders: number
    csatPercent: number
    positiveReviews: number
    totalReviews: number
    repeatPurchaseRatePercent: number
    repeatCustomers: number
    uniqueCustomers: number
    avgOrderCycleTimeHours: number | null
    cycleTimeSampleCount: number
    totalEvents?: number
    validSessions?: number
    suspiciousClicks?: number
    conversionRatePercent?: number
    cartAbandonmentRatePercent?: number
    addToCartSessions?: number
    convertedCartSessions?: number
  }
}

export interface RevenueSeriesPoint {
  period: string
  courtRevenue: string
  auxRevenue: string
  auxRentalRevenue?: string
  auxSaleRevenue?: string
  marketplaceRevenue: string
  totalRevenue: string
  bookingCount: number
  orderCount: number
}

export interface RevenueBreakdownData {
  granularity: AnalyticsGranularity
  period: {
    from: string
    to: string
  }
  series: RevenueSeriesPoint[]
}

export interface BookingHeatmapCell {
  sportType: SportType
  dayOfWeek: number
  hour: number
  slotCategory?: TimeSlotCategory
  bookings: number
  revenue: string
}

export interface BookingHeatmapData {
  period: {
    from: string
    to: string
  }
  dateField?: 'bookingDate' | 'createdAt'
  totalAvailableCourts?: number
  courtsBySport?: Array<{ sportType: SportType; courtCount: number }>
  cells: BookingHeatmapCell[]
}

export interface DistrictDensityItem {
  district: string
  province?: string
  bookingCount: number
  courtRevenue: string
  orderCount: number
  orderRevenue: string
  totalRevenue: string
  avgLat?: number | null
  avgLng?: number | null
}

export interface ProvinceDensityItem {
  province: string
  bookingCount: number
  orderCount: number
  totalRevenue: string
}

export interface DistrictDensityData {
  period: {
    from: string
    to: string
  }
  districts: DistrictDensityItem[]
  provinces?: ProvinceDensityItem[]
}

export interface FunnelStageItem {
  stage: string
  label: string
  sessions: number
  stepConversionPercent: number
  overallConversionPercent: number
}

export interface LandingPagePerformanceItem {
  landingPage: string
  sessions: number
  engagedSessions: number
  conversions: number
  engagementRatePercent: number
  conversionRatePercent: number
  needsOptimization: boolean
}

export interface FunnelRawEventCountItem {
  eventType: EventType
  uniqueSessions: number
  totalEvents: number
}

export interface ConversionFunnelData {
  period: {
    from: string
    to: string
  }
  stages: FunnelStageItem[]
  rawByEventType?: FunnelRawEventCountItem[]
  landingPages?: LandingPagePerformanceItem[]
}

export interface UtmAttributionItem {
  source: string
  sessions: number
  events: number
  suspiciousClicks: number
  bookings: number
  orders: number
  bookingRevenue: string
  orderRevenue: string
  totalRevenue: string
  conversionRatePercent: number
}

export interface UtmCampaignAttributionItem extends UtmAttributionItem {
  medium: string
  campaign: string
}

export interface UtmAttributionData {
  period: {
    from: string
    to: string
  }
  sources: UtmAttributionItem[]
  campaigns?: UtmCampaignAttributionItem[]
}

export interface TopCancellingUserItem {
  userId: number
  fullName: string
  email: string
  cancelledBookings: number
  cancelledOrders: number
  totalCancelled: number
  isAbnormal: boolean
}

export interface SafetyDailyTrendPoint {
  date: string
  failedPayments: number
  securityIncidents: number
  cancelledBookings: number
  cancelledOrders: number
  suspiciousClicks: number
}

export interface OperationalSafetyData {
  period: {
    from: string
    to: string
  }
  paymentHealth: {
    totalTransactions: number
    paidCount: number
    failedCount: number
    pendingCount: number
    refundedCount: number
    failureRatePercent: number
    errorCodeBreakdown: Array<{ errorCode: string; count: number }>
  }
  securityAudit: {
    byActionType: Array<{ actionType: SecurityActionType; count: number }>
    bySeverity: Array<{ severity: SeverityLevel; count: number }>
    topSuspiciousIps: Array<{ ipAddress: string; incidentCount: number }>
  }
  cancellationMonitoring: {
    totalBookings: number
    cancelledBookings: number
    bookingCancelRatePercent: number
    totalOrders: number
    cancelledOrders: number
    orderCancelRatePercent: number
    topCancellingUsers?: TopCancellingUserItem[]
  }
  clickFraudMonitoring: {
    totalEvents: number
    suspiciousClicks: number
    fraudRatePercent: number
    topFraudIps: Array<{ ipAddress: string; suspiciousCount: number }>
  }
  dailyTrend?: SafetyDailyTrendPoint[]
}

export interface SitemapFullResponse {
  articles: Array<{
    slug: string
    targetDistrict: string
    sportType: SportType | null
    publishedAt: string | null
  }>
  venues: Array<{
    slug: string
    province: string
    district: string
    updatedAt: string
  }>
  shops: Array<{ slug: string; updatedAt: string }>
  products: Array<{ slug: string; updatedAt: string }>
  landingPages: Array<{
    province: string
    district: string
    sportType: SportType
    canonicalPath: string
    venueCount: number
    hasArticle?: boolean
  }>
}

export interface SeoLandingResponse {
  filters: {
    province: string | null
    district: string | null
    sportType: SportType | null
  }
  seo: {
    metaTitle: string
    metaDescription: string
    canonicalPath: string
    breadcrumbs: Array<{ name: string; path: string }>
  }
  summary: {
    totalVenues: number
    lowestPricePerHour: string | null
  }
  venues: Array<{
    id: number
    name: string
    slug: string
    province: string
    district: string
    fullAddress: string
    latitude: number
    longitude: number
    imageUrls: string[]
    averageRating: number
    reviewCount: number
    courtCount: number
    minPricePerHour: string | null
    sportTypes: SportType[]
  }>
  articles: Array<{
    id: number
    title: string
    slug: string
    targetDistrict: string
    sportType: SportType | null
    thumbnailUrl: string
    viewCount: number
    publishedAt: string | null
  }>
  offPeakVouchers: Array<{
    id: number
    code: string
    voucherCategory: string
    discountType: string
    discountValue: string
    minOrderValue: string
    maxDiscountAmt: string | null
    applicableStartTime: string | null
    applicableEndTime: string | null
    endDate: string
  }>
}

export interface TrafficDailyPoint {
  date: string
  estimatedUniqueVisitors: number
  sessions: number
  pageViews: number
}

export interface TrafficDailyData {
  period: {
    from: string
    to: string
  }
  summary: {
    estimatedUniqueVisitors: number
    sessions: number
    pageViews: number
  }
  series: TrafficDailyPoint[]
}

export interface NewBuyerDailyPoint {
  date: string
  newBuyers: number
}

export interface CustomerTopSpenderItem {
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
  lastPurchaseAt: string
}

export interface CustomerAnalyticsData {
  period: {
    from: string
    to: string
  }
  summary: {
    totalBuyers: number
    newBuyers: number
    repeatBuyers: number
    repeatRatePercent: number
  }
  newBuyersSeries: NewBuyerDailyPoint[]
  topSpenders: CustomerTopSpenderItem[]
}

export interface SeoPerformanceResponse {
  period: { from: string; to: string }
  totalArticles: number
  totalViews: number
  attributedSummary?: {
    bookings: number
    revenue: string
  }
  articles: Array<{
    id: number
    title: string
    slug: string
    targetDistrict: string
    sportType: SportType | null
    viewCount: number
    publishedAt: string | null
    trackedSessions: number
    attributedBookings: number
    attributedRevenue: string
    areaBookings: number
    areaRevenue: string
  }>
}

export interface RecentTrafficEventItem {
  id: string
  sessionId: string
  eventType: EventType
  pageUrl: string
  platform: string
  utmMedium: string | null
  utmCampaign: string | null
  deviceType: string | null
  searchDistrict: string | null
  targetEntityType: string | null
  targetEntityId: number | null
  targetName: string | null
  user: {
    id: number
    fullName: string
    email: string
  } | null
  createdAt: string
}

export interface RecentTrafficEventsQuery {
  from: string
  to: string
  utmSource?: string
  eventType?: EventType
  deviceType?: string
  search?: string
  page?: number
  limit?: number
}
