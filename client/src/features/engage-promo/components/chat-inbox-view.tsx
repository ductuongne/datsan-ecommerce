'use client'

import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MessageSquare, Send } from 'lucide-react'
import { Badge, Button, EmptyState, Skeleton } from '@/components/ui'
import { ApiClientError } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatDateTimeVi } from '@/lib/format'
import { connectSocket } from '@/lib/socket'
import { useToast } from '@/providers/toast-provider'
import {
  getChatMessages,
  listChats,
  markChatRead,
  sendChatMessage,
} from '../services/chat.service'

export function ChatInboxView() {
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const initialChatId = Number(searchParams.get('chatId') || 0)

  const [selectedChatId, setSelectedChatId] = useState<number>(initialChatId)
  const [messageText, setMessageText] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const chatsQuery = useQuery({
    queryKey: ['chats', 'list'],
    queryFn: () => listChats(1, 30),
  })

  const chats = (chatsQuery.data?.data ?? []).filter((c) => c.chatType !== 'AI_ASSISTANT')
  const activeChatId = selectedChatId || chats[0]?.id || 0
  const activeChat = chats.find((c) => c.id === activeChatId) ?? null

  const messagesQuery = useQuery({
    queryKey: ['chats', 'messages', activeChatId],
    queryFn: () => getChatMessages(activeChatId),
    enabled: Boolean(activeChatId),
  })

  useEffect(() => {
    if (!activeChatId) return
    void markChatRead(activeChatId).then(() => {
      void queryClient.invalidateQueries({ queryKey: ['chats', 'unread'] })
    })
  }, [activeChatId, queryClient])

  useEffect(() => {
    const socket = connectSocket()
    const handleNewMessage = (payload: { chatId?: number }) => {
      void queryClient.invalidateQueries({ queryKey: ['chats', 'list'] })
      void queryClient.invalidateQueries({ queryKey: ['chats', 'unread'] })
      if (payload?.chatId && payload.chatId === activeChatId) {
        void queryClient.invalidateQueries({ queryKey: ['chats', 'messages', activeChatId] })
        void markChatRead(activeChatId).then(() => {
          void queryClient.invalidateQueries({ queryKey: ['chats', 'unread'] })
        })
      }
    }
    const handleChatClosed = () => {
      void queryClient.invalidateQueries({ queryKey: ['chats', 'list'] })
    }
    const handleReconnect = () => {
      void queryClient.invalidateQueries({ queryKey: ['chats', 'list'] })
      void queryClient.invalidateQueries({ queryKey: ['chats', 'unread'] })
      if (activeChatId) {
        void queryClient.invalidateQueries({ queryKey: ['chats', 'messages', activeChatId] })
      }
    }
    socket.on('new_message', handleNewMessage)
    socket.on('chat_closed', handleChatClosed)
    socket.on('connect', handleReconnect)
    return () => {
      socket.off('new_message', handleNewMessage)
      socket.off('chat_closed', handleChatClosed)
      socket.off('connect', handleReconnect)
    }
  }, [activeChatId, queryClient])

  const messages = messagesQuery.data?.items ?? []

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView()
  }, [activeChatId, messages.length])

  const sendMutation = useMutation({
    mutationFn: () => sendChatMessage(activeChatId, { content: messageText.trim() }),
    onSuccess: () => {
      setMessageText('')
      void queryClient.invalidateQueries({ queryKey: ['chats', 'messages', activeChatId] })
      void queryClient.invalidateQueries({ queryKey: ['chats', 'list'] })
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Không thể gửi tin nhắn'
      showToast(msg, 'error')
    },
  })

  const handleSend = (event: React.FormEvent) => {
    event.preventDefault()
    if (!activeChatId || !messageText.trim()) return
    sendMutation.mutate()
  }

  if (chatsQuery.isLoading) {
    return <Skeleton className="h-[520px] w-full" rounded="lg" />
  }

  if (chatsQuery.isError) {
    return (
      <EmptyState
        title="Không thể tải hộp thư"
        description={
          chatsQuery.error instanceof ApiClientError
            ? chatsQuery.error.message
            : 'Vui lòng thử lại sau.'
        }
        action={
          <Button variant="booking" onClick={() => void chatsQuery.refetch()}>
            Thử lại
          </Button>
        }
      />
    )
  }

  if (chats.length === 0) {
    return (
      <EmptyState
        title="Chưa có cuộc trò chuyện nào"
        description="Bạn có thể bắt đầu chat từ trang chi tiết cụm sân hoặc gian hàng."
      />
    )
  }

  return (
    <div className="grid grid-cols-1 gap-4 rounded-lg bg-surface p-4 lg:grid-cols-12">
      <aside className="flex flex-col gap-2 lg:col-span-4">
        <h1 className="px-2 text-h2 font-bold text-primary">Tin nhắn hỗ trợ</h1>
        <div className="flex flex-col gap-1">
          {chats.map((chat) => {
            const title =
              chat.venue?.name ?? chat.shop?.name ?? chat.user?.fullName ?? `Hội thoại #${chat.id}`
            const isSelected = chat.id === activeChatId
            return (
              <button
                key={chat.id}
                type="button"
                onClick={() => setSelectedChatId(chat.id)}
                className={cn(
                  'flex cursor-pointer flex-col gap-1 rounded-md p-3 text-left',
                  isSelected
                    ? 'bg-booking-soft text-booking'
                    : 'bg-surface-subtle text-primary hover:bg-surface-muted',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-label font-bold">{title}</span>
                  <Badge variant={chat.status === 'OPEN' ? 'success' : 'neutral'}>
                    {chat.status}
                  </Badge>
                </div>
                <span className="text-micro text-secondary">
                  {chat.chatType === 'VENUE_SUPPORT' ? 'Hỗ trợ sân' : 'Hỗ trợ Shop'}
                </span>
              </button>
            )
          })}
        </div>
      </aside>

      <section className="flex h-[520px] flex-col justify-between gap-3 rounded-lg bg-surface-subtle p-4 lg:col-span-8">
        {activeChat ? (
          <>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-booking" strokeWidth={1.75} />
                <span className="text-body-bold font-bold text-primary">
                  {activeChat.venue?.name ?? activeChat.shop?.name ?? `Hội thoại #${activeChat.id}`}
                </span>
              </div>
              <Badge variant={activeChat.status === 'OPEN' ? 'success' : 'neutral'}>
                {activeChat.status === 'OPEN' ? 'Đang mở' : 'Đã đóng'}
              </Badge>
            </div>

            <div className="flex flex-1 flex-col gap-2 overflow-y-auto py-2">
              {messagesQuery.isLoading ? (
                <Skeleton className="h-40 w-full" rounded="md" />
              ) : messages.length === 0 ? (
                <p className="text-center text-micro text-secondary">
                  Hãy gửi tin nhắn đầu tiên để được hỗ trợ.
                </p>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.senderType === 'CUSTOMER'
                  return (
                    <div
                      key={msg.id}
                      className={cn(
                        'flex max-w-[80%] flex-col gap-1 rounded-lg px-3 py-2 text-body',
                        isMine
                          ? 'self-end bg-booking text-on-brand'
                          : 'self-start bg-surface text-primary',
                      )}
                    >
                      <p>{msg.content}</p>
                      <span
                        className={cn(
                          'font-mono text-micro tabular-nums',
                          isMine ? 'text-on-brand/80' : 'text-secondary',
                        )}
                      >
                        {formatDateTimeVi(msg.sendDate)}
                      </span>
                    </div>
                  )
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            <form onSubmit={handleSend} className="flex gap-2">
              <input
                type="text"
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                disabled={activeChat.status === 'CLOSED'}
                placeholder={
                  activeChat.status === 'CLOSED'
                    ? 'Cuộc trò chuyện đã đóng'
                    : 'Nhập tin nhắn...'
                }
                className="h-11 min-w-0 flex-1 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary"
              />
              <Button
                type="submit"
                variant="booking"
                disabled={
                  activeChat.status === 'CLOSED' ||
                  !messageText.trim() ||
                  sendMutation.isPending
                }
                leftIcon={<Send className="h-4 w-4" strokeWidth={1.75} />}
              >
                Gửi
              </Button>
            </form>
          </>
        ) : null}
      </section>
    </div>
  )
}
