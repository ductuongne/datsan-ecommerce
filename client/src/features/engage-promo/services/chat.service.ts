import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  ChatConversationItem,
  ChatMessageItem,
  OpenChatRequest,
  SendMessageRequest,
  UnreadChatSummary,
} from '@/types/promo'

export interface ChatMessagesPageData {
  items: ChatMessageItem[]
  pagination: {
    limit: number
    nextCursor: string | null
    hasMore: boolean
  }
}

export async function getUnreadSummary(): Promise<UnreadChatSummary> {
  const res = await apiFetch<UnreadChatSummary>('/engage-promo/chats/unread-count')
  return res.data
}

export async function listChats(
  page = 1,
  limit = 20,
  scope: 'customer' | 'venue' | 'shop' | 'all' = 'customer',
): Promise<ApiSuccessResponse<ChatConversationItem[]>> {
  return apiFetch<ChatConversationItem[]>(
    `/engage-promo/chats?page=${page}&limit=${limit}&scope=${scope}`,
  )
}

export async function openChat(payload: OpenChatRequest): Promise<ChatConversationItem> {
  const res = await apiFetch<ChatConversationItem>('/engage-promo/chats', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function getChatMessages(
  chatId: number,
  cursor?: string,
  limit = 30,
): Promise<ChatMessagesPageData> {
  const qs = new URLSearchParams()
  qs.set('limit', String(limit))
  if (cursor) qs.set('cursor', cursor)
  const res = await apiFetch<ChatMessagesPageData>(
    `/engage-promo/chats/${chatId}/messages?${qs.toString()}`,
  )
  return res.data
}

export async function sendChatMessage(
  chatId: number,
  payload: SendMessageRequest,
): Promise<ChatMessageItem> {
  const res = await apiFetch<ChatMessageItem>(`/engage-promo/chats/${chatId}/messages`, {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function markChatRead(chatId: number): Promise<void> {
  await apiFetch(`/engage-promo/chats/${chatId}/read`, {
    method: 'POST',
  })
}

export async function closeChat(chatId: number): Promise<void> {
  await apiFetch(`/engage-promo/chats/${chatId}/close`, {
    method: 'POST',
  })
}
