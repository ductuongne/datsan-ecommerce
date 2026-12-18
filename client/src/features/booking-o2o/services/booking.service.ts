import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  BookingItem,
  CancelBookingRequest,
  CreateBookingRequest,
  ListMyBookingsQuery,
} from '@/types/booking'

export async function createBooking(payload: CreateBookingRequest): Promise<BookingItem> {
  const res = await apiFetch<BookingItem>('/booking-o2o/bookings', {
    method: 'POST',
    body: payload,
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
