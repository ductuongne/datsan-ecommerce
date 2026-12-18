import { apiFetch } from '@/lib/api'
import type {
  CategoryItem,
  CreateCategoryRequest,
  UpdateCategoryRequest,
} from '@/types/shop'

export async function listCategories(includeHidden = false): Promise<CategoryItem[]> {
  const qs = includeHidden ? '?includeHidden=true' : ''
  const res = await apiFetch<CategoryItem[]>(`/marketplace/categories${qs}`)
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
