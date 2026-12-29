import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  ApproveReturnRequestPayload,
  CreateReturnRequestPayload,
  ListReturnRequestsQuery,
  RejectReturnRequestPayload,
  ReturnRequestItem,
} from '@/types/shop'

export async function listReturnRequests(
  query: ListReturnRequestsQuery = {},
): Promise<ApiSuccessResponse<ReturnRequestItem[]>> {
  const params = new URLSearchParams()
  if (query.page) params.set('page', String(query.page))
  if (query.limit) params.set('limit', String(query.limit))
  if (query.scope) params.set('scope', query.scope)
  if (query.shopId) params.set('shopId', String(query.shopId))
  if (query.orderId) params.set('orderId', String(query.orderId))
  if (query.status) params.set('status', query.status)
  if (query.search) params.set('search', query.search)
  const qs = params.toString()
  return apiFetch<ReturnRequestItem[]>(`/marketplace/returns${qs ? `?${qs}` : ''}`)
}

export async function getReturnRequestById(returnId: number): Promise<ReturnRequestItem> {
  const res = await apiFetch<ReturnRequestItem>(`/marketplace/returns/${returnId}`)
  return res.data
}

export async function createReturnRequest(
  payload: CreateReturnRequestPayload,
  idempotencyKey?: string,
): Promise<ReturnRequestItem> {
  const res = await apiFetch<ReturnRequestItem>('/marketplace/returns', {
    method: 'POST',
    body: payload,
    idempotencyKey,
  })
  return res.data
}

export async function cancelReturnRequest(returnId: number): Promise<ReturnRequestItem> {
  const res = await apiFetch<ReturnRequestItem>(`/marketplace/returns/${returnId}/cancel`, {
    method: 'PATCH',
  })
  return res.data
}

export async function approveReturnRequest(
  returnId: number,
  payload: ApproveReturnRequestPayload = { restock: false },
  idempotencyKey?: string,
): Promise<ReturnRequestItem> {
  const res = await apiFetch<ReturnRequestItem>(`/marketplace/returns/${returnId}/approve`, {
    method: 'PATCH',
    body: payload,
    idempotencyKey,
  })
  return res.data
}

export async function rejectReturnRequest(
  returnId: number,
  payload: RejectReturnRequestPayload,
): Promise<ReturnRequestItem> {
  const res = await apiFetch<ReturnRequestItem>(`/marketplace/returns/${returnId}/reject`, {
    method: 'PATCH',
    body: payload,
  })
  return res.data
}
