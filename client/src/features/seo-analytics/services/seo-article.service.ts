import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  ArticleStatus,
  CreateArticleRequest,
  ListArticlesQuery,
  SeoArticleItem,
  SeoLandingResponse,
  SitemapFullResponse,
  UpdateArticleRequest,
} from '@/types/analytics'
import type { SportType } from '@/types/booking'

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

export async function getFullSitemap(): Promise<SitemapFullResponse> {
  const res = await apiFetch<SitemapFullResponse>('/seo-analytics/articles/sitemap/full')
  return res.data
}

export async function getSeoLanding(query: {
  province?: string
  district?: string
  sportType?: SportType
  limit?: number
}): Promise<SeoLandingResponse> {
  const qs = new URLSearchParams()
  if (query.province) qs.set('province', query.province)
  if (query.district) qs.set('district', query.district)
  if (query.sportType) qs.set('sportType', query.sportType)
  if (query.limit) qs.set('limit', String(query.limit))
  const str = qs.toString()
  const res = await apiFetch<SeoLandingResponse>(
    `/seo-analytics/articles/landing${str ? `?${str}` : ''}`,
  )
  return res.data
}
