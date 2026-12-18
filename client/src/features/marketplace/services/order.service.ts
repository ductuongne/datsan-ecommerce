import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  CancelOrderRequest,
  CreateOrderRequest,
  ListOrdersQuery,
  OrderDetailItem,
} from '@/types/shop'

export async function listOrders(
  query: ListOrdersQuery = {},
): Promise<ApiSuccessResponse<OrderDetailItem[]>> {
  const params = new URLSearchParams()
  if (query.page) params.set('page', String(query.page))
  if (query.limit) params.set('limit', String(query.limit))
  if (query.shopId) params.set('shopId', String(query.shopId))
  if (query.venueId) params.set('venueId', String(query.venueId))
  if (query.status) params.set('status', query.status)
  if (query.paymentStatus) params.set('paymentStatus', query.paymentStatus)
  if (query.channel) params.set('channel', query.channel)
  const qs = params.toString()
  return apiFetch<OrderDetailItem[]>(`/marketplace/orders${qs ? `?${qs}` : ''}`)
}

export async function getOrderById(orderId: number): Promise<OrderDetailItem> {
  const res = await apiFetch<OrderDetailItem>(`/marketplace/orders/${orderId}`)
  return res.data
}

export async function createOrder(payload: CreateOrderRequest): Promise<OrderDetailItem> {
  const res = await apiFetch<OrderDetailItem>('/marketplace/orders', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function cancelOrder(
  orderId: number,
  payload: CancelOrderRequest = {},
): Promise<OrderDetailItem> {
  const res = await apiFetch<OrderDetailItem>(`/marketplace/orders/${orderId}/cancel`, {
    method: 'POST',
    body: payload,
  })
  return res.data
}
