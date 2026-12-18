import { apiFetch } from '@/lib/api'
import type {
  AvailabilityQuery,
  CourtItem,
  CreateCourtRequest,
  ListVenueCourtsQuery,
  UpdateCourtRequest,
  VenueAvailabilityData,
} from '@/types/booking'

export async function listVenueCourts(
  venueId: number,
  query: ListVenueCourtsQuery = {},
): Promise<CourtItem[]> {
  const params = new URLSearchParams()
  if (query.sportType) params.set('sportType', query.sportType)
  if (query.includeInactive !== undefined) {
    params.set('includeInactive', String(query.includeInactive))
  }
  const qs = params.toString()
  const res = await apiFetch<CourtItem[]>(
    `/booking-o2o/venues/${venueId}/courts${qs ? `?${qs}` : ''}`,
  )
  return res.data
}

export async function getVenueAvailability(
  venueId: number,
  query: AvailabilityQuery,
): Promise<VenueAvailabilityData> {
  const params = new URLSearchParams()
  params.set('date', query.date)
  if (query.sportType) params.set('sportType', query.sportType)
  if (query.slotDurationMinutes) {
    params.set('slotDurationMinutes', String(query.slotDurationMinutes))
  }
  const res = await apiFetch<VenueAvailabilityData>(
    `/booking-o2o/venues/${venueId}/availability?${params.toString()}`,
  )
  return res.data
}

export async function createCourt(payload: CreateCourtRequest): Promise<CourtItem> {
  const res = await apiFetch<CourtItem>('/booking-o2o/courts', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function updateCourt(
  id: number,
  payload: UpdateCourtRequest,
): Promise<CourtItem> {
  const res = await apiFetch<CourtItem>(`/booking-o2o/courts/${id}`, {
    method: 'PATCH',
    body: payload,
  })
  return res.data
}
