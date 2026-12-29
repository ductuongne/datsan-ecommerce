import { apiFetch, apiFetchBlob, type ApiBlobResponse } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  CancelOrderRequest,
  CreateOrderRequest,
  ListOrdersQuery,
  OrderDetailItem,
  UpdateOrderStatusRequest,
} from '@/types/shop'

export async function listOrders(
  query: ListOrdersQuery & { scope?: 'my' | 'shop' | 'all' } = {},
): Promise<ApiSuccessResponse<OrderDetailItem[]>> {
  const params = new URLSearchParams()
  if (query.page) params.set('page', String(query.page))
  if (query.limit) params.set('limit', String(query.limit))
  if (query.scope) params.set('scope', query.scope)
  if (query.shopId) params.set('shopId', String(query.shopId))
  if (query.venueId) params.set('venueId', String(query.venueId))
  if (query.status) params.set('status', query.status)
  if (query.paymentStatus) params.set('paymentStatus', query.paymentStatus)
  if (query.channel) params.set('channel', query.channel)
  if (query.fulfillmentType) params.set('fulfillmentType', query.fulfillmentType)
  if (query.district) params.set('district', query.district)
  if (query.utmSource) params.set('utmSource', query.utmSource)
  if (query.sportType) params.set('sportType', query.sportType)
  if (query.from) params.set('from', query.from)
  if (query.to) params.set('to', query.to)
  if (query.search) params.set('search', query.search)
  const qs = params.toString()
  return apiFetch<OrderDetailItem[]>(`/marketplace/orders${qs ? `?${qs}` : ''}`)
}

export async function getOrderById(orderId: number): Promise<OrderDetailItem> {
  const res = await apiFetch<OrderDetailItem>(`/marketplace/orders/${orderId}`)
  return res.data
}

export async function createOrder(
  payload: CreateOrderRequest,
  idempotencyKey?: string,
): Promise<OrderDetailItem> {
  const res = await apiFetch<OrderDetailItem>('/marketplace/orders', {
    method: 'POST',
    body: payload,
    idempotencyKey,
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

export async function confirmOrderReceived(
  orderId: number,
  idempotencyKey?: string,
): Promise<OrderDetailItem> {
  const res = await apiFetch<OrderDetailItem>(
    `/marketplace/orders/${orderId}/confirm-received`,
    { method: 'POST', idempotencyKey },
  )
  return res.data
}

export async function updateOrderStatus(
  orderId: number,
  payload: UpdateOrderStatusRequest,
): Promise<OrderDetailItem> {
  const res = await apiFetch<OrderDetailItem>(`/marketplace/orders/${orderId}/status`, {
    method: 'PATCH',
    body: payload,
  })
  return res.data
}

export async function downloadOrderInvoicePdf(
  orderId: number,
  orderCode?: string,
): Promise<ApiBlobResponse> {
  const fallback = orderCode ? `invoice-${orderCode}.pdf` : `invoice-${orderId}.pdf`
  return apiFetchBlob(`/marketplace/orders/${orderId}/invoice/pdf`, {}, fallback)
}
