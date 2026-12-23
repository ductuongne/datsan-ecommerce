import { apiFetch } from '@/lib/api'
import type {
  CategoryItem,
  CreateCategoryRequest,
  UpdateCategoryRequest,
} from '@/types/shop'

export async function listCategories(options?: {
  includeHidden?: boolean
  tree?: boolean
}): Promise<CategoryItem[]> {
  const qs = new URLSearchParams()
  if (options?.includeHidden) qs.set('includeHidden', 'true')
  if (options?.tree) qs.set('tree', 'true')
  const str = qs.toString()
  const res = await apiFetch<CategoryItem[]>(`/marketplace/categories${str ? `?${str}` : ''}`)
  return res.data
}

export async function createCategory(payload: CreateCategoryRequest): Promise<CategoryItem> {
  const res = await apiFetch<CategoryItem>('/marketplace/categories', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function updateCategory(
  id: number,
  payload: UpdateCategoryRequest,
): Promise<CategoryItem> {
  const res = await apiFetch<CategoryItem>(`/marketplace/categories/${id}`, {
    method: 'PUT',
    body: payload,
  })
  return res.data
}

export async function deleteCategory(id: number): Promise<void> {
  await apiFetch(`/marketplace/categories/${id}`, { method: 'DELETE' })
}
