import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  AdminVenueStatusRequest,
  CreateVenueRequest,
  ListMyVenuesQuery,
  ListVenuesQuery,
  UpdateVenueRequest,
  VenueDetailItem,
  VenueSummaryItem,
} from '@/types/booking'

export async function listVenues(
  query: ListVenuesQuery = {},
): Promise<ApiSuccessResponse<VenueSummaryItem[]>> {
  const params = new URLSearchParams()
  if (query.page) params.set('page', String(query.page))
  if (query.limit) params.set('limit', String(query.limit))
  if (query.province) params.set('province', query.province)
  if (query.district) params.set('district', query.district)
  if (query.sportType) params.set('sportType', query.sportType)
  if (query.search) params.set('search', query.search)
  if (query.lat !== undefined) params.set('lat', String(query.lat))
  if (query.lng !== undefined) params.set('lng', String(query.lng))
  if (query.radiusMeters !== undefined) params.set('radiusMeters', String(query.radiusMeters))
  if (query.status) params.set('status', query.status)
  if (query.includeAll !== undefined) params.set('includeAll', String(query.includeAll))
  const qs = params.toString()
  return apiFetch<VenueSummaryItem[]>(`/booking-o2o/venues${qs ? `?${qs}` : ''}`)
}

export async function getVenueBySlug(slug: string): Promise<VenueDetailItem> {
  const res = await apiFetch<VenueDetailItem>(
    `/booking-o2o/venues/${encodeURIComponent(slug)}`,
  )
  return res.data
}

export async function listMyVenues(
  query: ListMyVenuesQuery = {},
): Promise<ApiSuccessResponse<VenueSummaryItem[]>> {
  const params = new URLSearchParams()
  if (query.page) params.set('page', String(query.page))
  if (query.limit) params.set('limit', String(query.limit))
  if (query.status) params.set('status', query.status)
  const qs = params.toString()
  return apiFetch<VenueSummaryItem[]>(`/booking-o2o/venues/mine${qs ? `?${qs}` : ''}`)
}

export async function createVenue(payload: CreateVenueRequest): Promise<VenueDetailItem> {
  const res = await apiFetch<VenueDetailItem>('/booking-o2o/venues', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function updateVenue(
  id: number,
  payload: UpdateVenueRequest,
): Promise<VenueDetailItem> {
  const res = await apiFetch<VenueDetailItem>(`/booking-o2o/venues/${id}`, {
    method: 'PATCH',
    body: payload,
  })
  return res.data
}

export async function updateVenueStatus(
  id: number,
  payload: AdminVenueStatusRequest,
): Promise<VenueDetailItem> {
  const res = await apiFetch<VenueDetailItem>(`/booking-o2o/venues/${id}/status`, {
    method: 'PATCH',
    body: payload,
  })
  return res.data
}
