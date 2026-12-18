import { apiFetch } from '@/lib/api'
import type { CategoryItem } from '@/types/shop'

export async function listCategories(): Promise<CategoryItem[]> {
  const res = await apiFetch<CategoryItem[]>('/marketplace/categories')
  return res.data
}
