import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  CreateShopRequest,
  ListShopsQuery,
  NearbyShopsQuery,
  ShopItem,
  UpdateShopRequest,
  UpdateShopStatusRequest,
} from '@/types/shop'

export async function listShops(
  query: ListShopsQuery = {},
): Promise<ApiSuccessResponse<ShopItem[]>> {
  const params = new URLSearchParams()
  if (query.page) params.set('page', String(query.page))
  if (query.limit) params.set('limit', String(query.limit))
  if (query.province) params.set('province', query.province)
  if (query.district) params.set('district', query.district)
  if (query.allowDelivery !== undefined) params.set('allowDelivery', String(query.allowDelivery))
  if (query.status) params.set('status', query.status)
  if (query.includeAll !== undefined) params.set('includeAll', String(query.includeAll))
  if (query.search) params.set('search', query.search)
  const qs = params.toString()
  return apiFetch<ShopItem[]>(`/marketplace/shops${qs ? `?${qs}` : ''}`)
}

export async function getShopBySlug(slug: string): Promise<ShopItem> {
  const res = await apiFetch<ShopItem>(
    `/marketplace/shops/slug/${encodeURIComponent(slug)}`,
  )
  return res.data
}

export async function getMyShop(): Promise<ShopItem> {
  const res = await apiFetch<ShopItem>('/marketplace/shops/me')
  return res.data
}

export async function createShop(payload: CreateShopRequest): Promise<ShopItem> {
  const res = await apiFetch<ShopItem>('/marketplace/shops', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function updateShop(shopId: number, payload: UpdateShopRequest): Promise<ShopItem> {
  const res = await apiFetch<ShopItem>(`/marketplace/shops/${shopId}`, {
    method: 'PUT',
    body: payload,
  })
  return res.data
}

export async function updateShopStatus(
  shopId: number,
  payload: UpdateShopStatusRequest,
): Promise<ShopItem> {
  const res = await apiFetch<ShopItem>(`/marketplace/shops/${shopId}/status`, {
    method: 'PATCH',
    body: payload,
  })
  return res.data
}

export async function updateShopCommission(
  shopId: number,
  commissionRate: number,
): Promise<ShopItem> {
  const res = await apiFetch<ShopItem>(`/marketplace/shops/${shopId}/commission`, {
    method: 'PATCH',
    body: { commissionRate },
  })
  return res.data
}

export async function findNearbyShops(
  query: NearbyShopsQuery,
): Promise<ApiSuccessResponse<ShopItem[]>> {
  const params = new URLSearchParams()
  params.set('lat', String(query.lat))
  params.set('lng', String(query.lng))
  if (query.radiusMeters !== undefined) {
    params.set('radiusMeters', String(query.radiusMeters))
  }
  if (query.allowDelivery !== undefined) {
    params.set('allowDelivery', String(query.allowDelivery))
  }
  if (query.page) params.set('page', String(query.page))
  if (query.limit) params.set('limit', String(query.limit))
  return apiFetch<ShopItem[]>(`/marketplace/shops/nearby?${params.toString()}`)
}
