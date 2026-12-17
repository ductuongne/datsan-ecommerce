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
