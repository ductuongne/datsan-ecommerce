'use client'

import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Send } from 'lucide-react'
import { Badge, Button, EmptyState, Skeleton } from '@/components/ui'
import { ApiClientError } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatDateTimeVi } from '@/lib/format'
import { connectSocket } from '@/lib/socket'
import { useToast } from '@/providers/toast-provider'
import {
  closeChat,
  getChatMessages,
  listChats,
  markChatRead,
  sendChatMessage,
} from '../services/chat.service'

export function PartnerMessagesView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [scope, setScope] = useState<'venue' | 'shop'>('venue')
  const [selectedChatId, setSelectedChatId] = useState<number>(0)
  const [messageText, setMessageText] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const chatsQuery = useQuery({
    queryKey: ['partner', 'chats', scope],
    queryFn: () => listChats(1, 30, scope),
  })

  const chats = chatsQuery.data?.data ?? []
  const activeChatId = selectedChatId || chats[0]?.id || 0
  const activeChat = chats.find((c) => c.id === activeChatId) ?? null

  const messagesQuery = useQuery({
    queryKey: ['partner', 'chat-messages', activeChatId],
    queryFn: () => getChatMessages(activeChatId),
    enabled: Boolean(activeChatId),
  })

  const messages = messagesQuery.data?.items ?? []

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView()
  }, [activeChatId, messages.length])

  useEffect(() => {
    if (!activeChatId) return
    void markChatRead(activeChatId)
  }, [activeChatId])

  useEffect(() => {
    const socket = connectSocket()
    const handleNewMessage = (payload: { chatId?: number }) => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'chats'] })
      if (payload?.chatId && payload.chatId === activeChatId) {
        void queryClient.invalidateQueries({ queryKey: ['partner', 'chat-messages', activeChatId] })
        void markChatRead(activeChatId)
      }
    }
    const handleChatClosed = () => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'chats'] })
    }
    const handleReconnect = () => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'chats'] })
      if (activeChatId) {
        void queryClient.invalidateQueries({ queryKey: ['partner', 'chat-messages', activeChatId] })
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

  const sendMutation = useMutation({
    mutationFn: () => sendChatMessage(activeChatId, { content: messageText.trim() }),
    onSuccess: () => {
      setMessageText('')
      void queryClient.invalidateQueries({ queryKey: ['partner', 'chat-messages', activeChatId] })
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Không thể gửi tin nhắn'
      showToast(msg, 'error')
    },
  })

  const closeMutation = useMutation({
    mutationFn: () => closeChat(activeChatId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'chats'] })
      showToast('Đã đóng hội thoại', 'success')
    },
    onError: (err) => {
      const msg =
        err instanceof ApiClientError ? err.message : 'Thao tác thất bại'
      showToast(msg, 'error')
    },
  })

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Hộp thư CSKH Đối tác</h1>
          <p className="mt-1 text-micro text-secondary">
            Trả lời trực tiếp thắc mắc của khách hàng về cụm sân và cửa hàng.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setScope('venue')
              setSelectedChatId(0)
            }}
            className={cn(
              'h-11 cursor-pointer rounded-md px-4 text-label font-bold',
              scope === 'venue'
                ? 'bg-booking text-on-brand'
                : 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
            )}
          >
            Hỗ trợ Cụm sân
          </button>
          <button
            type="button"
            onClick={() => {
              setScope('shop')
              setSelectedChatId(0)
            }}
            className={cn(
              'h-11 cursor-pointer rounded-md px-4 text-label font-bold',
              scope === 'shop'
                ? 'bg-shop text-on-brand'
                : 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
            )}
          >
            Hỗ trợ Cửa hàng
          </button>
        </div>
      </section>

      {chatsQuery.isLoading ? (
        <Skeleton className="h-[500px] w-full" rounded="lg" />
      ) : chats.length === 0 ? (
        <EmptyState
          title="Chưa có hội thoại nào"
          description="Khi khách hàng nhắn tin hỗ trợ, hội thoại sẽ hiển thị tại đây."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 rounded-lg bg-surface p-4 lg:grid-cols-12">
          <aside className="flex flex-col gap-1 lg:col-span-4">
            {chats.map((c) => {
              const selected = c.id === activeChatId
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedChatId(c.id)}
                  className={cn(
                    'flex cursor-pointer flex-col gap-1 rounded-md p-3 text-left',
                    selected
                      ? 'bg-booking-soft text-booking'
                      : 'bg-surface-subtle text-primary hover:bg-surface-muted',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-label font-bold">
                      {c.user?.fullName ?? `Khách #${c.userId}`}
                    </span>
                    <Badge variant={c.status === 'OPEN' ? 'success' : 'neutral'}>
                      {c.status}
                    </Badge>
                  </div>
                  <span className="truncate text-micro text-secondary">
                    {c.venue?.name ?? c.shop?.name ?? ''}
                  </span>
                </button>
              )
            })}
          </aside>

          <section className="flex h-[500px] flex-col justify-between gap-3 rounded-lg bg-surface-subtle p-4 lg:col-span-8">
            {activeChat ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-body-bold font-bold text-primary">
                    {activeChat.user?.fullName ?? `Khách #${activeChat.userId}`}
                  </span>
                  {activeChat.status === 'OPEN' ? (
                    <Button
                      variant="secondary"
                      disabled={closeMutation.isPending}
                      onClick={() => closeMutation.mutate()}
                    >
                      Đóng hội thoại
                    </Button>
                  ) : null}
                </div>

                <div className="flex flex-1 flex-col gap-2 overflow-y-auto py-2">
                  {messages.map((msg) => {
                    const isPartner = msg.senderType === 'PARTNER'
                    return (
                      <div
                        key={msg.id}
                        className={cn(
                          'flex max-w-[80%] flex-col gap-1 rounded-lg px-3 py-2 text-body',
                          isPartner
                            ? 'self-end bg-booking text-on-brand'
                            : 'self-start bg-surface text-primary',
                        )}
                      >
                        <p>{msg.content}</p>
                        <span
                          className={cn(
                            'font-mono text-micro tabular-nums',
                            isPartner ? 'text-on-brand/80' : 'text-secondary',
                          )}
                        >
                          {formatDateTimeVi(msg.sendDate)}
                        </span>
                      </div>
                    )
                  })}
                  <div ref={messagesEndRef} />
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!messageText.trim()) return
                    sendMutation.mutate()
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    disabled={activeChat.status === 'CLOSED'}
                    placeholder={
                      activeChat.status === 'CLOSED'
                        ? 'Hội thoại đã đóng'
                        : 'Nhập tin nhắn phản hồi...'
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
      )}
    </div>
  )
}
