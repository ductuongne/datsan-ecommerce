import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  AdminVenueStatusRequest,
  CreateVenueRequest,
  IpLocationResponseData,
  ListMyVenuesQuery,
  ListVenuesQuery,
  MapClusterQuery,
  MapClustersResponseData,
  MapMetaQuery,
  MapMetaResponseData,
  MapPinsQuery,
  MapPinsResponseData,
  MapVenueDetailQuery,
  MapVenueDetailResponseData,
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

function appendMapFilterParams(
  params: URLSearchParams,
  query: Partial<MapPinsQuery & MapClusterQuery>,
) {
  if (query.swLat !== undefined) params.set('swLat', String(query.swLat))
  if (query.swLng !== undefined) params.set('swLng', String(query.swLng))
  if (query.neLat !== undefined) params.set('neLat', String(query.neLat))
  if (query.neLng !== undefined) params.set('neLng', String(query.neLng))
  if (query.province) params.set('province', query.province)
  if (query.district) params.set('district', query.district)
  if (query.sportType) params.set('sportType', query.sportType)
  if (query.surfaceType) params.set('surfaceType', query.surfaceType)
  if (query.amenities) {
    const list = Array.isArray(query.amenities)
      ? query.amenities.join(',')
      : query.amenities
    if (list.trim()) params.set('amenities', list)
  }
  if (query.search) params.set('search', query.search)
  if (query.isOpenNow !== undefined) params.set('isOpenNow', String(query.isOpenNow))
  if (query.hasProducts !== undefined) params.set('hasProducts', String(query.hasProducts))
  if (query.date && query.startTime && query.endTime) {
    params.set('date', query.date)
    params.set('startTime', query.startTime)
    params.set('endTime', query.endTime)
  }
}

export async function getMapMeta(
  query: MapMetaQuery = {},
): Promise<MapMetaResponseData> {
  const params = new URLSearchParams()
  if (query.province) params.set('province', query.province)
  if (query.sportType) params.set('sportType', query.sportType)
  const qs = params.toString()
  const res = await apiFetch<MapMetaResponseData>(
    `/booking-o2o/venues/map/meta${qs ? `?${qs}` : ''}`,
  )
  return res.data
}

export async function getMapPins(
  query: MapPinsQuery = {},
): Promise<MapPinsResponseData> {
  const params = new URLSearchParams()
  appendMapFilterParams(params, query)
  if (query.lat !== undefined) params.set('lat', String(query.lat))
  if (query.lng !== undefined) params.set('lng', String(query.lng))
  if (query.radiusMeters !== undefined) {
    params.set('radiusMeters', String(query.radiusMeters))
  }
  if (query.sortBy) params.set('sortBy', query.sortBy)
  if (query.page) params.set('page', String(query.page))
  if (query.limit) params.set('limit', String(query.limit))
  const qs = params.toString()
  const res = await apiFetch<MapPinsResponseData>(
    `/booking-o2o/venues/map/pins${qs ? `?${qs}` : ''}`,
  )
  return res.data
}

export async function getMapClusters(
  query: MapClusterQuery = {},
): Promise<MapClustersResponseData> {
  const params = new URLSearchParams()
  appendMapFilterParams(params, query)
  if (query.lat !== undefined) params.set('lat', String(query.lat))
  if (query.lng !== undefined) params.set('lng', String(query.lng))
  if (query.radiusMeters !== undefined) {
    params.set('radiusMeters', String(query.radiusMeters))
  }
  if (query.zoom !== undefined) params.set('zoom', String(query.zoom))
  const qs = params.toString()
  const res = await apiFetch<MapClustersResponseData>(
    `/booking-o2o/venues/map/clusters${qs ? `?${qs}` : ''}`,
  )
  return res.data
}

export async function getMapVenueDetail(
  venueId: number,
  query: MapVenueDetailQuery = {},
): Promise<MapVenueDetailResponseData> {
  const params = new URLSearchParams()
  if (query.lat !== undefined) params.set('lat', String(query.lat))
  if (query.lng !== undefined) params.set('lng', String(query.lng))
  const qs = params.toString()
  const res = await apiFetch<MapVenueDetailResponseData>(
    `/booking-o2o/venues/map/${venueId}/detail${qs ? `?${qs}` : ''}`,
  )
  return res.data
}

export async function getIpLocation(): Promise<IpLocationResponseData> {
  const res = await apiFetch<IpLocationResponseData>(
    '/booking-o2o/venues/map/ip-location',
  )
  return res.data
}
