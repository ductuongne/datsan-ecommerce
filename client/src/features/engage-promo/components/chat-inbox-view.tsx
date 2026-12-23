'use client'

import { useSearchParams } from 'next/navigation'
import { ChatInboxShell } from './chat-inbox-shell'

export function ChatInboxView() {
  const searchParams = useSearchParams()
  const rawChatId = Number(searchParams.get('chatId') || 0)
  const initialChatId = Number.isInteger(rawChatId) && rawChatId > 0 ? rawChatId : 0

  return (
    <ChatInboxShell
      viewerRole="CUSTOMER"
      scope="customer"
      initialChatId={initialChatId}
      sidebarTitle="Tin nhắn hỗ trợ"
      emptyTitle="Chưa có cuộc trò chuyện nào"
      emptyDescription="Bạn có thể bắt đầu chat từ trang chi tiết cụm sân hoặc gian hàng."
      sendPlaceholder="Nhập tin nhắn..."
      closedPlaceholder="Cuộc trò chuyện đã đóng"
    />
  )
}
