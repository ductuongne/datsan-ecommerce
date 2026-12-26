export type SportType =
  | 'FOOTBALL'
  | 'BADMINTON'
  | 'PICKLEBALL'
  | 'TENNIS'
  | 'BASKETBALL'
  | 'VOLLEYBALL'

export type CourtStatus = 'AVAILABLE' | 'MAINTENANCE' | 'INACTIVE'

export type TimeSlotCategory = 'OFF_PEAK' | 'STANDARD' | 'PEAK_HOUR'

export interface CourtPricingRule {
  category: TimeSlotCategory
  dayOfWeek?: number[]
  startTime: string
  endTime: string
  pricePerHour: string
}

export interface CourtItem {
  id: number
  venueId: number
  sportType: SportType
  name: string
  surfaceType: string
  isIndoor: boolean
  basePricePerHour: string
  pricingRules: CourtPricingRule[]
  status: CourtStatus
}

export interface CreateCourtRequest {
  venueId: number
  sportType: SportType
  name: string
  surfaceType: string
  isIndoor?: boolean
  basePricePerHour: string
  pricingRules?: CourtPricingRule[]
}

export type UpdateCourtRequest = Partial<Omit<CreateCourtRequest, 'venueId'>> & {
  status?: CourtStatus
}

export interface ListVenueCourtsQuery {
  sportType?: SportType
  includeInactive?: boolean
}

export interface AvailabilityQuery {
  date: string
  sportType?: SportType
  slotDurationMinutes?: 30 | 60
}

export interface AvailabilitySlot {
  startTime: string
  endTime: string
  isBooked: boolean
  isPast?: boolean
  price: string
  slotCategory: TimeSlotCategory
}

export interface CourtAvailabilityItem {
  courtId: number
  name: string
  sportType: SportType
  surfaceType: string
  isIndoor: boolean
  basePricePerHour: string
  slots: AvailabilitySlot[]
}

export interface VenueAvailabilityData {
  venueId: number
  venueName: string
  date: string
  openTime: string
  closeTime: string
  slotDurationMinutes: number
  courts: CourtAvailabilityItem[]
}

export type VenueStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'REJECTED'

export interface VenueSeoMetadata {
  metaTitle?: string
  metaDescription?: string
  keywords?: string[]
  ogImage?: string
}

export interface VenueOwnerBrief {
  id: number
  fullName: string
  avatarUrl: string | null
}

export interface VenueSummaryItem {
  id: number
  ownerId: number
  name: string
  slug: string
  description: string
  phoneNumber: string
  province: string
  district: string
  fullAddress: string
  latitude: string
  longitude: string
  openTime: string
  closeTime: string
  amenities: string[]
  imageUrls: string[]
  commissionRate: string
  averageRating: string
  reviewCount: number
  seoMetadata: VenueSeoMetadata
  status: VenueStatus
  createdAt: string
  owner: VenueOwnerBrief
  _count?: {
    courts: number
  }
  distanceMeters?: number
  distanceKm?: number
}

export interface VenueDetailItem extends VenueSummaryItem {
  courts?: CourtItem[]
}

export interface ListVenuesQuery {
  page?: number
  limit?: number
  province?: string
  district?: string
  sportType?: SportType
  surfaceType?: string
  amenities?: string | string[]
  search?: string
  lat?: number
  lng?: number
  radiusMeters?: number
  status?: VenueStatus
  includeAll?: boolean
}

export interface ListMyVenuesQuery {
  page?: number
  limit?: number
  status?: VenueStatus
}

export interface CreateVenueRequest {
  name: string
  slug?: string
  description: string
  phoneNumber: string
  province: string
  district: string
  fullAddress: string
  latitude: number
  longitude: number
  openTime: string
  closeTime: string
  amenities?: string[]
  imageUrls?: string[]
  seoMetadata?: VenueSeoMetadata
  enableServiceCounter?: boolean
}

export type UpdateVenueRequest = Partial<CreateVenueRequest>

export interface AdminVenueStatusRequest {
  status: 'ACTIVE' | 'SUSPENDED' | 'REJECTED'
  reason?: string
}

export type PaymentMode = 'FULL_PAYMENT' | 'SPLIT_MATCH'

export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED'

export type BookingStatus =
  | 'PENDING_HOLD'
  | 'CONFIRMED'
  | 'CHECKED_IN'
  | 'COMPLETED'
  | 'CANCELLED'

export interface BookingTicketInfo {
  qrToken: string
  issuedAt?: string
}

export interface BookingItem {
  id: number
  bookingCode: string
  userId: number
  courtId: number
  voucherCode: string | null
  district: string
  sportType: SportType
  bookingDate: string
  startTime: string
  endTime: string
  slotCategory: TimeSlotCategory
  courtPrice: string
  voucherDiscount: string
  platformCommission: string
  finalAmount: string
  paymentMode: PaymentMode
  paymentStatus: PaymentStatus
  status: BookingStatus
  holdExpiresAt: string | null
  cancelWindowExpiresAt?: string | null
  ticketInfo: BookingTicketInfo | null
  cancelReason: string | null
  customerNote: string | null
  createdAt: string
  user?: {
    id: number
    fullName: string
    phoneNumber: string | null
    avatarUrl: string | null
  }
  court?: {
    id: number
    venueId: number
    name: string
    sportType: SportType
    surfaceType: string
    isIndoor: boolean
    venue: {
      id: number
      ownerId: number
      name: string
      slug: string
      district: string
      fullAddress: string
    }
  }
}

export interface CreateBookingRequest {
  courtId: number
  bookingDate: string
  startTime: string
  endTime: string
  voucherCode?: string
  customerNote?: string
  sessionId?: string
  utmSource?: string
  utmMedium?: string
  utmCampaign?: string
}

export interface CancelBookingRequest {
  reason?: string
}

export interface ForceCancelBookingRequest {
  reason: string
}

export interface CheckinBookingRequest {
  qrToken: string
}

export interface ListMyBookingsQuery {
  page?: number
  limit?: number
  status?: BookingStatus
  search?: string
}

export interface ListVenueBookingsQuery {
  page?: number
  limit?: number
  date?: string
  status?: BookingStatus
  courtId?: number
  search?: string
}

export interface ListAdminBookingsQuery {
  page?: number
  limit?: number
  status?: BookingStatus
  paymentStatus?: PaymentStatus
  sportType?: SportType
  venueId?: number
  date?: string
  search?: string
}

export interface ListAdminBookingsQuery {
  page?: number
  limit?: number
  status?: BookingStatus
  paymentStatus?: PaymentStatus
  sportType?: SportType
  district?: string
  venueId?: number
  utmSource?: string
  search?: string
  from?: string
  to?: string
}

export type MapPinSortBy = 'most_courts' | 'distance' | 'rating' | 'price_asc'

export interface MapMetaQuery {
  province?: string
  sportType?: SportType
}

export interface MapProvinceMetaItem {
  slug: string
  name: string
  lat: number
  lng: number
  venueCount: number
}

export interface MapSportMetaItem {
  sportType: SportType
  venueCount: number
}

export interface MapMetaResponseData {
  defaultCenter: {
    lat: number
    lng: number
    zoom: number
  }
  totalActiveVenues: number
  totalNationwide: number
  totalInSelectedProvince: number
  provinces: MapProvinceMetaItem[]
  sports: MapSportMetaItem[]
}

export interface MapPinsQuery {
  swLat?: number
  swLng?: number
  neLat?: number
  neLng?: number
  lat?: number
  lng?: number
  radiusMeters?: number
  province?: string
  district?: string
  sportType?: SportType
  surfaceType?: string
  amenities?: string | string[]
  search?: string
  isOpenNow?: boolean
  hasProducts?: boolean
  date?: string
  startTime?: string
  endTime?: string
  sortBy?: MapPinSortBy
  page?: number
  limit?: number
}

export interface MapClusterQuery {
  swLat?: number
  swLng?: number
  neLat?: number
  neLng?: number
  lat?: number
  lng?: number
  radiusMeters?: number
  zoom?: number
  province?: string
  district?: string
  sportType?: SportType
  surfaceType?: string
  amenities?: string | string[]
  search?: string
  isOpenNow?: boolean
  hasProducts?: boolean
  date?: string
  startTime?: string
  endTime?: string
}

export interface MapClusterNode {
  kind: 'cluster'
  id: string
  lat: number
  lng: number
  count: number
  totalCourts: number
  bounds: {
    swLat: number
    swLng: number
    neLat: number
    neLng: number
  }
}

export interface MapVenueClusterItemNode {
  kind: 'venue'
  id: string
  venueId: number
  name: string
  slug: string
  lat: number
  lng: number
  count: 1
  courtCount: number
  sportTypes: SportType[]
  minPricePerHour: string | null
  isOpenNow: boolean
}

export interface MapClustersResponseData {
  zoom: number
  totalVenues: number
  nodes: Array<MapClusterNode | MapVenueClusterItemNode>
}

export interface IpLocationResponseData {
  ip: string
  lat: number
  lng: number
  province: string
  city: string
  source: 'ip-geolocation' | 'fallback'
  isFallback: boolean
}

export interface MapVenuePinItem {
  id: number
  name: string
  slug: string
  phoneNumber: string
  province: string
  district: string
  fullAddress: string
  latitude: number
  longitude: number
  openTime: string
  closeTime: string
  isOpenNow: boolean
  thumbnailUrl: string | null
  averageRating: number
  reviewCount: number
  courtCount: number
  totalCourtCount: number
  sportTypes: SportType[]
  minPricePerHour: string | null
  venueProductCount: number
  distanceMeters: number | null
  distanceKm: number | null
}

export interface MapPinsResponseData {
  total: number
  page: number
  limit: number
  totalPages: number
  sortBy: MapPinSortBy
  items: MapVenuePinItem[]
}

export interface MapVenueDetailQuery {
  lat?: number
  lng?: number
}

export interface MapVenueProductItem {
  venueProductId: number
  productId: number
  shopId: number
  shopName: string
  shopSlug: string
  category: {
    id: number
    name: string
    slug: string
    iconUrl: string | null
  }
  name: string
  slug: string
  brandName: string
  sportType: SportType
  specs: string | null
  businessType: 'SALE_ONLY' | 'RENTAL_ONLY' | 'BOTH'
  thumbnailUrl: string | null
  averageRating: number
  reviewCount: number
  venueStockQty: number
  rentalStockQty: number
  baseSalePrice: string
  venueSalePrice: string | null
  effectiveSalePrice: string
  rentalPricePerSlot: string | null
  canBuyAtVenue: boolean
  canRentAtVenue: boolean
}

export interface MapVenueDetailResponseData {
  id: number
  name: string
  slug: string
  description: string
  phoneNumber: string
  province: string
  district: string
  fullAddress: string
  latitude: number
  longitude: number
  googleMapsUrl: string
  openTime: string
  closeTime: string
  isOpenNow: boolean
  amenities: string[]
  imageUrls: string[]
  averageRating: number
  reviewCount: number
  distanceMeters: number | null
  distanceKm: number | null
  owner: VenueOwnerBrief
  courts: CourtItem[]
  products: MapVenueProductItem[]
  productSummary: {
    total: number
    buyableCount: number
    rentableCount: number
  }
}
