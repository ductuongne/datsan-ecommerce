import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type { ListProductsQuery, ProductItem } from '@/types/shop'

export async function listProducts(
  query: ListProductsQuery = {},
): Promise<ApiSuccessResponse<ProductItem[]>> {
  const params = new URLSearchParams()
  if (query.page) params.set('page', String(query.page))
  if (query.limit) params.set('limit', String(query.limit))
  if (query.shopId) params.set('shopId', String(query.shopId))
  if (query.categoryId) params.set('categoryId', String(query.categoryId))
  if (query.sportType) params.set('sportType', query.sportType)
  if (query.businessType) params.set('businessType', query.businessType)
  if (query.isSellOnline !== undefined) params.set('isSellOnline', String(query.isSellOnline))
  if (query.minPrice) params.set('minPrice', query.minPrice)
  if (query.maxPrice) params.set('maxPrice', query.maxPrice)
  if (query.search) params.set('search', query.search)
  const qs = params.toString()
  return apiFetch<ProductItem[]>(`/marketplace/products${qs ? `?${qs}` : ''}`)
}

export async function getProductBySlug(slug: string): Promise<ProductItem> {
  const res = await apiFetch<ProductItem>(
    `/marketplace/products/slug/${encodeURIComponent(slug)}`,
  )
  return res.data
}
