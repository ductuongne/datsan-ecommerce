import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  CreateReviewRequest,
  ListReviewsQuery,
  ReviewItem,
  ReviewSummaryData,
} from '@/types/promo'

export async function getReviewSummary(params: {
  venueId?: number
  productId?: number
}): Promise<ReviewSummaryData> {
  const qs = new URLSearchParams()
  if (params.venueId) qs.set('venueId', String(params.venueId))
  if (params.productId) qs.set('productId', String(params.productId))
  const res = await apiFetch<ReviewSummaryData>(
    `/engage-promo/reviews/summary?${qs.toString()}`,
  )
  return res.data
}

export async function listReviews(
  query: ListReviewsQuery = {},
): Promise<ApiSuccessResponse<ReviewItem[]>> {
  const qs = new URLSearchParams()
  if (query.page) qs.set('page', String(query.page))
  if (query.limit) qs.set('limit', String(query.limit))
  if (query.venueId) qs.set('venueId', String(query.venueId))
  if (query.productId) qs.set('productId', String(query.productId))
  if (query.rating) qs.set('rating', String(query.rating))
  if (query.isHidden !== undefined) qs.set('isHidden', String(query.isHidden))
  if (query.includeHidden !== undefined) qs.set('includeHidden', String(query.includeHidden))
  if (query.unrepliedOnly !== undefined) {
    qs.set('unrepliedOnly', String(query.unrepliedOnly))
  }
  const str = qs.toString()
  return apiFetch<ReviewItem[]>(`/engage-promo/reviews${str ? `?${str}` : ''}`)
}

export async function createReview(payload: CreateReviewRequest): Promise<ReviewItem> {
  const res = await apiFetch<ReviewItem>('/engage-promo/reviews', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function replyReview(
  reviewId: number,
  partnerReply: string,
): Promise<ReviewItem> {
  const res = await apiFetch<ReviewItem>(`/engage-promo/reviews/${reviewId}/reply`, {
    method: 'POST',
    body: { partnerReply },
  })
  return res.data
}

export async function toggleReviewVisibility(
  reviewId: number,
  isHidden: boolean,
  reason?: string,
): Promise<{
  review: ReviewItem
  ratingSummary: { averageRating: number; reviewCount: number }
}> {
  const res = await apiFetch<{
    review: ReviewItem
    ratingSummary: { averageRating: number; reviewCount: number }
  }>(`/engage-promo/reviews/${reviewId}/visibility`, {
    method: 'PATCH',
    body: { isHidden, ...(reason ? { reason } : {}) },
  })
  return res.data
}
