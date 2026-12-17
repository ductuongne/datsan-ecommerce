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
