import { apiFetch, apiFetchBlob, type ApiBlobResponse } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  BookingItem,
  CancelBookingRequest,
  CreateBookingRequest,
  ForceCancelBookingRequest,
  ListAdminBookingsQuery,
  ListMyBookingsQuery,
  ListVenueBookingsQuery,
} from '@/types/booking'

export async function createBooking(
  payload: CreateBookingRequest,
  idempotencyKey?: string,
): Promise<BookingItem> {
  const res = await apiFetch<BookingItem>('/booking-o2o/bookings', {
    method: 'POST',
    body: payload,
    idempotencyKey,
  })
  return res.data
}

export async function listMyBookings(
  query: ListMyBookingsQuery = {},
): Promise<ApiSuccessResponse<BookingItem[]>> {
  const params = new URLSearchParams()
  if (query.page) params.set('page', String(query.page))
  if (query.limit) params.set('limit', String(query.limit))
  if (query.status) params.set('status', query.status)
  if (query.search) params.set('search', query.search)
  const qs = params.toString()
  return apiFetch<BookingItem[]>(`/booking-o2o/bookings/mine${qs ? `?${qs}` : ''}`)
}

export async function getBookingById(id: number): Promise<BookingItem> {
  const res = await apiFetch<BookingItem>(`/booking-o2o/bookings/${id}`)
  return res.data
}

export async function cancelBooking(
  id: number,
  payload: CancelBookingRequest = {},
): Promise<BookingItem> {
  const res = await apiFetch<BookingItem>(`/booking-o2o/bookings/${id}/cancel`, {
    method: 'PATCH',
    body: payload,
  })
  return res.data
}

export async function listVenueBookings(
  venueId: number,
  query: ListVenueBookingsQuery = {},
): Promise<ApiSuccessResponse<BookingItem[]>> {
  const params = new URLSearchParams()
  if (query.page) params.set('page', String(query.page))
  if (query.limit) params.set('limit', String(query.limit))
  if (query.date) params.set('date', query.date)
  if (query.status) params.set('status', query.status)
  if (query.courtId) params.set('courtId', String(query.courtId))
  if (query.search) params.set('search', query.search)
  const qs = params.toString()
  return apiFetch<BookingItem[]>(
    `/booking-o2o/venues/${venueId}/bookings${qs ? `?${qs}` : ''}`,
  )
}

export async function checkInBooking(qrToken: string): Promise<BookingItem> {
  const res = await apiFetch<BookingItem>('/booking-o2o/bookings/check-in', {
    method: 'POST',
    body: { qrToken },
  })
  return res.data
}

export async function completeBooking(id: number): Promise<BookingItem> {
  const res = await apiFetch<BookingItem>(`/booking-o2o/bookings/${id}/complete`, {
    method: 'PATCH',
  })
  return res.data
}

export async function listAdminBookings(
  query: ListAdminBookingsQuery = {},
): Promise<ApiSuccessResponse<BookingItem[]>> {
  const params = new URLSearchParams()
  if (query.page) params.set('page', String(query.page))
  if (query.limit) params.set('limit', String(query.limit))
  if (query.status) params.set('status', query.status)
  if (query.paymentStatus) params.set('paymentStatus', query.paymentStatus)
  if (query.sportType) params.set('sportType', query.sportType)
  if (query.district) params.set('district', query.district)
  if (query.venueId) params.set('venueId', String(query.venueId))
  if (query.utmSource) params.set('utmSource', query.utmSource)
  if (query.search) params.set('search', query.search)
  if (query.from) params.set('from', query.from)
  if (query.to) params.set('to', query.to)
  const qs = params.toString()
  return apiFetch<BookingItem[]>(`/booking-o2o/bookings${qs ? `?${qs}` : ''}`)
}

export async function forceCancelBooking(
  id: number,
  payload: ForceCancelBookingRequest,
): Promise<BookingItem> {
  const res = await apiFetch<BookingItem>(`/booking-o2o/bookings/${id}/force-cancel`, {
    method: 'PATCH',
    body: payload,
  })
  return res.data
}

export async function downloadBookingTicketPdf(
  id: number,
  bookingCode?: string,
): Promise<ApiBlobResponse> {
  const fallback = bookingCode ? `ticket-${bookingCode}.pdf` : `ticket-${id}.pdf`
  return apiFetchBlob(`/booking-o2o/bookings/${id}/ticket/pdf`, {}, fallback)
}
