import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  CreateProductRequest,
  ListProductsQuery,
  ProductItem,
  UpdateProductRequest,
} from '@/types/shop'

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
  if (query.brandName) params.set('brandName', query.brandName)
  if (query.minPrice) params.set('minPrice', query.minPrice)
  if (query.maxPrice) params.set('maxPrice', query.maxPrice)
  if (query.sortBy) params.set('sortBy', query.sortBy)
  if (query.status) params.set('status', query.status)
  if (query.includeAll !== undefined) params.set('includeAll', String(query.includeAll))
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

export async function createProduct(payload: CreateProductRequest): Promise<ProductItem> {
  const res = await apiFetch<ProductItem>('/marketplace/products', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function updateProduct(
  productId: number,
  payload: UpdateProductRequest,
): Promise<ProductItem> {
  const res = await apiFetch<ProductItem>(`/marketplace/products/${productId}`, {
    method: 'PUT',
    body: payload,
  })
  return res.data
}

export async function deleteProduct(productId: number): Promise<void> {
  await apiFetch(`/marketplace/products/${productId}`, {
    method: 'DELETE',
  })
}
