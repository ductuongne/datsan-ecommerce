'use client'

import { useEffect, useRef, useState } from 'react'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, MessageSquare, Send } from 'lucide-react'
import { Button, EmptyState, Skeleton, StatusBadge } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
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
import type { ChatConversationItem } from '@/types/promo'

interface ChatInboxShellProps {
  viewerRole: 'CUSTOMER' | 'PARTNER'
  scope: 'customer' | 'venue' | 'shop'
  initialChatId?: number
  sidebarTitle?: string
  emptyTitle?: string
  emptyDescription?: string
  sendPlaceholder?: string
  closedPlaceholder?: string
  headerSlot?: React.ReactNode
}

function getChatTitle(chat: ChatConversationItem, viewerRole: 'CUSTOMER' | 'PARTNER'): string {
  if (viewerRole === 'PARTNER') {
    return chat.user?.fullName ?? `Khách #${chat.userId}`
  }
  return chat.venue?.name ?? chat.shop?.name ?? chat.user?.fullName ?? `Hội thoại #${chat.id}`
}

function getChatSubtitle(chat: ChatConversationItem, viewerRole: 'CUSTOMER' | 'PARTNER'): string {
  if (viewerRole === 'PARTNER') {
    return chat.venue?.name ?? chat.shop?.name ?? ''
  }
  return chat.chatType === 'VENUE_SUPPORT' ? 'Hỗ trợ sân' : 'Hỗ trợ Shop'
}

export function ChatInboxShell({
  viewerRole,
  scope,
  initialChatId = 0,
  sidebarTitle,
  emptyTitle = 'Chưa có cuộc trò chuyện nào',
  emptyDescription = 'Bạn có thể bắt đầu chat từ trang chi tiết cụm sân hoặc gian hàng.',
  sendPlaceholder = 'Nhập tin nhắn...',
  closedPlaceholder = 'Cuộc trò chuyện đã đóng',
  headerSlot,
}: ChatInboxShellProps) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [selectedChatId, setSelectedChatId] = useState<number>(initialChatId)
  const [mobileView, setMobileView] = useState<'list' | 'thread'>(() =>
    initialChatId > 0 ? 'thread' : 'list',
  )
  const [prevScope, setPrevScope] = useState(scope)
  const [prevInitialChatId, setPrevInitialChatId] = useState(initialChatId)
  const [messageText, setMessageText] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const skipAutoScrollRef = useRef(false)

  if (prevScope !== scope) {
    setPrevScope(scope)
    setSelectedChatId(0)
    setMobileView('list')
  } else if (prevInitialChatId !== initialChatId) {
    setPrevInitialChatId(initialChatId)
    if (initialChatId > 0) {
      setSelectedChatId(initialChatId)
      setMobileView('thread')
    }
  }

  const listQueryKey = ['chats', viewerRole, 'list', scope] as const

  const chatsQuery = useQuery({
    queryKey: listQueryKey,
    queryFn: () => listChats(1, 30, scope),
  })

  const chats = (chatsQuery.data?.data ?? []).filter((c) => c.chatType !== 'AI_ASSISTANT')
  const activeChatId = selectedChatId || chats[0]?.id || 0
  const activeChat = chats.find((c) => c.id === activeChatId) ?? null

  const messagesQuery = useInfiniteQuery({
    queryKey: ['chats', viewerRole, 'messages', activeChatId],
    queryFn: ({ pageParam }) =>
      getChatMessages(activeChatId, pageParam as string | undefined, 30),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.pagination.hasMore ? (lastPage.pagination.nextCursor ?? undefined) : undefined,
    enabled: Boolean(activeChatId),
  })

  const messages = [...(messagesQuery.data?.pages ?? [])]
    .reverse()
    .flatMap((page) => page.items)

  useEffect(() => {
    const isThreadVisible =
      mobileView === 'thread' ||
      (typeof window !== 'undefined' && window.innerWidth >= 1024)
    if (!activeChatId || !isThreadVisible) return
    void markChatRead(activeChatId).then(() => {
      void queryClient.invalidateQueries({ queryKey: ['chats', 'unread'] })
    })
  }, [activeChatId, mobileView, queryClient])

  useEffect(() => {
    const socket = connectSocket()
    const isThreadVisible = () =>
      mobileView === 'thread' ||
      (typeof window !== 'undefined' && window.innerWidth >= 1024)
    const handleNewMessage = (payload: { chatId?: number; senderType?: string }) => {
      void queryClient.invalidateQueries({ queryKey: ['chats', viewerRole, 'list'] })
      void queryClient.invalidateQueries({ queryKey: ['chats', 'unread'] })
      if (payload?.chatId && payload.chatId === activeChatId) {
        skipAutoScrollRef.current = false
        void queryClient.invalidateQueries({
          queryKey: ['chats', viewerRole, 'messages', activeChatId],
        })
        if (payload.senderType !== viewerRole && isThreadVisible()) {
          void markChatRead(activeChatId).then(() => {
            void queryClient.invalidateQueries({ queryKey: ['chats', 'unread'] })
          })
        }
      }
    }
    const handleChatClosed = () => {
      void queryClient.invalidateQueries({ queryKey: ['chats', viewerRole, 'list'] })
    }
    const handleReconnect = () => {
      void queryClient.invalidateQueries({ queryKey: ['chats', viewerRole, 'list'] })
      void queryClient.invalidateQueries({ queryKey: ['chats', 'unread'] })
      if (activeChatId) {
        void queryClient.invalidateQueries({
          queryKey: ['chats', viewerRole, 'messages', activeChatId],
        })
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
  }, [activeChatId, mobileView, queryClient, viewerRole])

  useEffect(() => {
    if (skipAutoScrollRef.current) {
      skipAutoScrollRef.current = false
      return
    }
    messagesEndRef.current?.scrollIntoView()
  }, [activeChatId, messages.length])

  const sendMutation = useMutation({
    mutationFn: () => sendChatMessage(activeChatId, { content: messageText.trim() }),
    onSuccess: () => {
      setMessageText('')
      skipAutoScrollRef.current = false
      void queryClient.invalidateQueries({
        queryKey: ['chats', viewerRole, 'messages', activeChatId],
      })
      void queryClient.invalidateQueries({ queryKey: ['chats', viewerRole, 'list'] })
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Không thể gửi tin nhắn'), 'error')
    },
  })

  const closeMutation = useMutation({
    mutationFn: () => closeChat(activeChatId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['chats', viewerRole, 'list'] })
      showToast('Đã đóng hội thoại', 'success')
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Thao tác thất bại'), 'error')
    },
  })

  const handleLoadOlder = () => {
    skipAutoScrollRef.current = true
    void messagesQuery.fetchNextPage()
  }

  const handleSend = (event: React.FormEvent) => {
    event.preventDefault()
    if (!activeChatId || !messageText.trim()) return
    sendMutation.mutate()
  }

  return (
    <div className="flex flex-col gap-6">
      {headerSlot}

      {chatsQuery.isLoading ? (
        <Skeleton className="h-[520px] w-full" rounded="lg" />
      ) : chatsQuery.isError ? (
        <EmptyState
          title="Không thể tải hộp thư"
          description={getApiErrorMessage(chatsQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant="booking" onClick={() => void chatsQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : chats.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        <div className="grid grid-cols-1 gap-4 rounded-lg bg-surface p-3 sm:p-4 lg:grid-cols-12">
          <aside
            className={cn(
              'flex-col gap-2 lg:col-span-4 lg:flex',
              mobileView === 'thread' ? 'hidden' : 'flex',
            )}
          >
            {sidebarTitle ? (
              <h1 className="px-2 text-h2 font-bold text-primary">{sidebarTitle}</h1>
            ) : null}
            <div className="flex max-h-[65dvh] flex-col gap-1 overflow-y-auto lg:max-h-[520px]">
              {chats.map((chat) => {
                const isSelected = chat.id === activeChatId
                return (
                  <button
                    key={chat.id}
                    type="button"
                    onClick={() => {
                      setSelectedChatId(chat.id)
                      setMobileView('thread')
                    }}
                    className={cn(
                      'flex min-h-14 cursor-pointer flex-col gap-1 rounded-md p-3 text-left',
                      isSelected
                        ? 'bg-booking-soft text-booking'
                        : 'bg-surface-subtle text-primary hover:bg-surface-muted',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-label font-bold">
                        {getChatTitle(chat, viewerRole)}
                      </span>
                      <StatusBadge domain="chat" status={chat.status} />
                    </div>
                    <span className="truncate text-micro text-secondary">
                      {getChatSubtitle(chat, viewerRole)}
                    </span>
                  </button>
                )
              })}
            </div>
          </aside>

          <section
            className={cn(
              'h-[calc(100dvh-15rem)] min-h-[420px] max-h-[620px] flex-col justify-between gap-3 rounded-lg bg-surface-subtle p-3 sm:p-4 lg:col-span-8 lg:flex lg:h-[520px]',
              mobileView === 'list' ? 'hidden' : 'flex',
            )}
          >
            {activeChat ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      aria-label="Quay lại danh sách hội thoại"
                      onClick={() => setMobileView('list')}
                      className="h-11 px-3 lg:hidden"
                      leftIcon={<ArrowLeft className="h-4 w-4" strokeWidth={1.75} />}
                    >
                      Danh sách
                    </Button>
                    {viewerRole === 'CUSTOMER' ? (
                      <MessageSquare
                        className="hidden h-4 w-4 shrink-0 text-booking sm:block"
                        strokeWidth={1.75}
                      />
                    ) : null}
                    <span className="truncate text-body-bold font-bold text-primary">
                      {getChatTitle(activeChat, viewerRole)}
                    </span>
                  </div>
                  {viewerRole === 'PARTNER' ? (
                    activeChat.status === 'OPEN' ? (
                      <Button
                        variant="secondary"
                        disabled={closeMutation.isPending}
                        onClick={() => closeMutation.mutate()}
                      >
                        Đóng hội thoại
                      </Button>
                    ) : (
                      <StatusBadge domain="chat" status={activeChat.status} />
                    )
                  ) : (
                    <StatusBadge domain="chat" status={activeChat.status} />
                  )}
                </div>

                <div className="flex flex-1 flex-col gap-2 overflow-y-auto py-2">
                  {messagesQuery.hasNextPage ? (
                    <div className="flex justify-center pb-1">
                      <Button
                        variant="secondary"
                        disabled={messagesQuery.isFetchingNextPage}
                        onClick={handleLoadOlder}
                      >
                        {messagesQuery.isFetchingNextPage
                          ? 'Đang tải...'
                          : 'Tải tin nhắn cũ hơn'}
                      </Button>
                    </div>
                  ) : null}

                  {messagesQuery.isLoading ? (
                    <Skeleton className="h-40 w-full" rounded="md" />
                  ) : messages.length === 0 ? (
                    <p className="text-center text-micro text-secondary">
                      Hãy gửi tin nhắn đầu tiên để được hỗ trợ.
                    </p>
                  ) : (
                    messages.map((msg) => {
                      const isMine = msg.senderType === viewerRole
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
                    aria-label="Nhập nội dung tin nhắn"
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    disabled={activeChat.status === 'CLOSED'}
                    placeholder={
                      activeChat.status === 'CLOSED' ? closedPlaceholder : sendPlaceholder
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
