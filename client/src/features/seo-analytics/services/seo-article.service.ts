import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  ArticleStatus,
  CreateArticleRequest,
  ListArticlesQuery,
  SeoArticleItem,
  UpdateArticleRequest,
} from '@/types/analytics'

export async function listArticles(
  query: ListArticlesQuery = {},
): Promise<ApiSuccessResponse<SeoArticleItem[]>> {
  const qs = new URLSearchParams()
  if (query.page) qs.set('page', String(query.page))
  if (query.limit) qs.set('limit', String(query.limit))
  if (query.targetDistrict) qs.set('targetDistrict', query.targetDistrict)
  if (query.sportType) qs.set('sportType', query.sportType)
  if (query.status) qs.set('status', query.status)
  if (query.includeAll !== undefined) qs.set('includeAll', String(query.includeAll))
  if (query.search) qs.set('search', query.search)
  const str = qs.toString()
  return apiFetch<SeoArticleItem[]>(`/seo-analytics/articles${str ? `?${str}` : ''}`)
}

export async function getArticleBySlug(slug: string): Promise<SeoArticleItem> {
  const res = await apiFetch<SeoArticleItem>(
    `/seo-analytics/articles/slug/${encodeURIComponent(slug)}`,
  )
  return res.data
}

export async function getArticleById(id: number): Promise<SeoArticleItem> {
  const res = await apiFetch<SeoArticleItem>(`/seo-analytics/articles/${id}`)
  return res.data
}

export async function createArticle(payload: CreateArticleRequest): Promise<SeoArticleItem> {
  const res = await apiFetch<SeoArticleItem>('/seo-analytics/articles', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function updateArticle(
  id: number,
  payload: UpdateArticleRequest,
): Promise<SeoArticleItem> {
  const res = await apiFetch<SeoArticleItem>(`/seo-analytics/articles/${id}`, {
    method: 'PUT',
    body: payload,
  })
  return res.data
}

export async function updateArticleStatus(
  id: number,
  status: ArticleStatus,
): Promise<SeoArticleItem> {
  const res = await apiFetch<SeoArticleItem>(`/seo-analytics/articles/${id}/status`, {
    method: 'PATCH',
    body: { status },
  })
  return res.data
}

export async function deleteArticle(id: number): Promise<void> {
  await apiFetch(`/seo-analytics/articles/${id}`, { method: 'DELETE' })
}
