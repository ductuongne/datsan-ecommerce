import { apiFetch } from '@/lib/api'
import type {
  AskAssistantRequest,
  AssistantAskResponse,
  AssistantRecommendationsData,
  AssistantRecommendationsQuery,
  ChatConversationItem,
} from '@/types/promo'

export async function getAiRecommendations(
  query: AssistantRecommendationsQuery = {},
): Promise<AssistantRecommendationsData> {
  const qs = new URLSearchParams()
  if (query.sportType) qs.set('sportType', query.sportType)
  if (query.district) qs.set('district', query.district)
  if (query.maxPrice) qs.set('maxPrice', query.maxPrice)
  if (query.limit) qs.set('limit', String(query.limit))
  const str = qs.toString()
  const res = await apiFetch<AssistantRecommendationsData>(
    `/ai/assistant/recommendations${str ? `?${str}` : ''}`,
  )
  return res.data
}

export async function getAiSession(): Promise<ChatConversationItem> {
  const res = await apiFetch<ChatConversationItem>('/ai/assistant/session')
  return res.data
}

export async function askAiAssistant(
  payload: AskAssistantRequest,
): Promise<AssistantAskResponse> {
  const res = await apiFetch<AssistantAskResponse>('/ai/assistant/ask', {
    method: 'POST',
    body: payload,
  })
  return res.data
}
