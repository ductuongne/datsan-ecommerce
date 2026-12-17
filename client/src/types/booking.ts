export type SportType =
  | 'FOOTBALL'
  | 'BADMINTON'
  | 'PICKLEBALL'
  | 'TENNIS'
  | 'BASKETBALL'
  | 'VOLLEYBALL'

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

export type VenueDetailItem = VenueSummaryItem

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
