'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import Markdown, { type Components } from 'react-markdown'
import { Bot, Loader2, Send, X } from 'lucide-react'
import { Button, Skeleton } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatVnd } from '@/lib/format'
import { useMe } from '@/features/identity/hooks/use-auth'
import { getChatMessages } from '@/features/engage-promo/services/chat.service'
import { useToast } from '@/providers/toast-provider'
import {
  askAiAssistant,
  getAiRecommendations,
  getAiSession,
} from '../services/ai.service'
import { AiMessageCards } from './ai-message-cards'

const QUICK_PROMPTS = [
  'Tìm sân bóng đá Quận 7 dưới 300k',
  'Gợi ý vợt cầu lông Yonex',
  'Xem mã giảm giá hôm nay',
  'Tìm kèo ghép đội',
] as const

const AI_MARKDOWN_COMPONENTS: Components = {
  p: ({ children }) => (
    <p className="mb-1.5 last:mb-0 leading-relaxed">{children}</p>
  ),
  ul: ({ children }) => (
    <ul className="my-1 flex list-disc flex-col gap-1 pl-4">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="my-1 flex list-decimal flex-col gap-1 pl-4">{children}</ol>
  ),
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  strong: ({ children }) => (
    <strong className="font-bold text-primary">{children}</strong>
  ),
  code: ({ children }) => (
    <code className="rounded bg-surface-muted px-1 py-0.5 font-mono text-[12px]">
      {children}
    </code>
  ),
  a: ({ children }) => <span className="font-bold text-primary">{children}</span>,
  img: () => null,
}

export function AiAssistantWidget() {
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const { data: me } = useMe()

  const recsQuery = useQuery({
    queryKey: ['ai', 'recommendations'],
    queryFn: () => getAiRecommendations({ limit: 3 }),
    enabled: open && !me,
  })

  const sessionQuery = useQuery({
    queryKey: ['ai', 'session', me?.id],
    queryFn: getAiSession,
    enabled: open && Boolean(me),
  })

  const chatId = sessionQuery.data?.id

  const messagesQuery = useQuery({
    queryKey: ['ai', 'messages', chatId],
    queryFn: () => getChatMessages(chatId!),
    enabled: open && Boolean(chatId),
  })

  const askMutation = useMutation({
    mutationFn: (message: string) => askAiAssistant({ chatId, message }),
    onSuccess: (data) => {
      setPendingQuestion(null)
      void queryClient.invalidateQueries({ queryKey: ['ai', 'session', me?.id] })
      void queryClient.invalidateQueries({
        queryKey: ['ai', 'messages', data.chatId],
      })
    },
    onError: (err, sentMessage) => {
      setPendingQuestion(null)
      setInput((prev) => (prev.trim() ? prev : sentMessage))
      const msg = getApiErrorMessage(err, 'Trợ lý AI tạm bận')
      showToast(msg, 'error')
    },
  })

  const handleAsk = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || askMutation.isPending) return
    setInput('')
    setPendingQuestion(trimmed)
    askMutation.mutate(trimmed)
  }

  const messages = messagesQuery.data?.items ?? []

  useEffect(() => {
    if (!open) return
    messagesEndRef.current?.scrollIntoView()
  }, [open, messages.length, pendingQuestion])

  return (
    <div className="fixed right-3 bottom-6 z-[1150] sm:right-4 sm:bottom-4">
      {open ? (
        <section
          aria-label="Trợ lý AI DatSanVN"
          className="flex h-[min(30rem,calc(100dvh-5.5rem))] w-[22rem] max-w-[calc(100vw-1.5rem)] flex-col justify-between rounded-lg bg-surface p-4 shadow-xl"
        >
          <div className="flex items-center justify-between pb-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-md bg-booking text-on-brand">
                <Bot className="h-4 w-4" strokeWidth={1.75} />
              </span>
              <div>
                <p className="text-label font-bold text-primary">
                  Trợ lý AI DatSanVN
                </p>
                <p className="text-micro text-secondary">
                  Tư vấn sân, kèo &amp; dụng cụ
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Đóng trợ lý AI"
              onClick={() => setOpen(false)}
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-md text-secondary hover:bg-surface-subtle hover:text-primary"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>

          {!me ? (
            <div className="flex flex-1 flex-col justify-between gap-3 overflow-y-auto py-2">
              <div className="flex flex-col gap-2">
                <p className="text-micro font-bold text-primary">
                  Gợi ý nổi bật cho bạn
                </p>
                {recsQuery.isLoading ? (
                  <Skeleton className="h-32 w-full" rounded="md" />
                ) : (
                  <>
                    {(recsQuery.data?.venues ?? []).map((v) => (
                      <Link
                        key={v.id}
                        href={`/san/${v.slug}`}
                        onClick={() => setOpen(false)}
                        className="rounded-md bg-surface-subtle p-2.5 text-micro hover:bg-surface-muted"
                      >
                        <p className="font-bold text-primary">{v.name}</p>
                        <p className="text-secondary">
                          {v.district}, {v.province}
                        </p>
                      </Link>
                    ))}
                    {(recsQuery.data?.products ?? []).map((p) => (
                      <Link
                        key={p.id}
                        href={`/shop/product/${p.slug}`}
                        onClick={() => setOpen(false)}
                        className="rounded-md bg-surface-subtle p-2.5 text-micro hover:bg-surface-muted"
                      >
                        <p className="font-bold text-primary">{p.name}</p>
                        <p className="font-mono font-bold tabular-nums text-shop">
                          {formatVnd(p.salePrice)}
                        </p>
                      </Link>
                    ))}
                  </>
                )}
              </div>
              <Link href="/login" onClick={() => setOpen(false)}>
                <Button variant="booking" className="w-full">
                  Đăng nhập để chat với Trợ lý AI
                </Button>
              </Link>
            </div>
          ) : (
            <>
              <div className="flex flex-1 flex-col gap-2 overflow-y-auto overscroll-contain py-2 [scrollbar-width:thin]">
                {sessionQuery.isLoading || messagesQuery.isLoading ? (
                  <Skeleton className="h-32 w-full" rounded="md" />
                ) : sessionQuery.isError || messagesQuery.isError ? (
                  <div className="flex flex-col items-center gap-2 rounded-md bg-surface-subtle p-4 text-center text-micro text-secondary">
                    <p>
                      {getApiErrorMessage(
                        sessionQuery.error ?? messagesQuery.error,
                        'Không thể tải lịch sử trò chuyện AI.',
                      )}
                    </p>
                    <Button
                      variant="booking"
                      onClick={() => {
                        if (sessionQuery.isError) void sessionQuery.refetch()
                        if (messagesQuery.isError) void messagesQuery.refetch()
                      }}
                    >
                      Thử lại
                    </Button>
                  </div>
                ) : messages.length === 0 && !pendingQuestion ? (
                  <div className="flex flex-col gap-2">
                    <p className="text-micro text-secondary">
                      Chọn nhanh câu hỏi hoặc nhập yêu cầu của bạn:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_PROMPTS.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => handleAsk(q)}
                          className="cursor-pointer rounded-md bg-surface-subtle px-2.5 py-1.5 text-left text-micro text-primary hover:bg-booking-soft"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <>
                    {messages.map((m, idx) => {
                      const isUser = m.senderType === 'CUSTOMER'
                      const isLatest =
                        idx === messages.length - 1 && !pendingQuestion
                      return (
                        <div
                          key={m.id}
                          className={cn(
                            'max-w-[90%] rounded-lg px-3 py-2 text-micro',
                            isUser
                              ? 'self-end bg-booking text-on-brand'
                              : 'self-start bg-surface-subtle text-primary',
                          )}
                        >
                          {isUser ? (
                            <p className="whitespace-pre-line">{m.content}</p>
                          ) : (
                            <>
                              <Markdown components={AI_MARKDOWN_COMPONENTS}>
                                {m.content}
                              </Markdown>
                              <AiMessageCards
                                metadata={m.metadata}
                                onNavigate={() => setOpen(false)}
                                showQuickReplies={isLatest}
                                onSelectQuickReply={handleAsk}
                              />
                            </>
                          )}
                        </div>
                      )
                    })}

                    {pendingQuestion ? (
                      <>
                        <div className="max-w-[90%] self-end rounded-lg bg-booking px-3 py-2 text-micro text-on-brand">
                          <p className="whitespace-pre-line">{pendingQuestion}</p>
                        </div>
                        <div className="inline-flex max-w-[90%] items-center gap-2 self-start rounded-lg bg-surface-subtle px-3 py-2 text-micro text-secondary">
                          <Loader2
                            className="h-4 w-4 shrink-0 animate-spin text-booking"
                            strokeWidth={2}
                          />
                          <span>Trợ lý AI đang tìm thông tin...</span>
                        </div>
                      </>
                    ) : null}
                  </>
                )}
                <div ref={messagesEndRef} />
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  handleAsk(input)
                }}
                className="flex gap-2 pt-2"
              >
                <input
                  type="text"
                  aria-label="Nhập câu hỏi cho Trợ lý AI"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={askMutation.isPending}
                  placeholder="Hỏi tìm sân, kèo, vợt..."
                  className="h-11 min-w-0 flex-1 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary disabled:opacity-60"
                />
                <Button
                  type="submit"
                  variant="booking"
                  disabled={!input.trim() || askMutation.isPending}
                  aria-label="Gửi câu hỏi"
                >
                  <Send className="h-4 w-4" strokeWidth={1.75} />
                </Button>
              </form>
            </>
          )}
        </section>
      ) : (
        <Button
          variant="booking"
          size="cta"
          aria-label="Mở Trợ lý AI"
          onClick={() => setOpen(true)}
          className="h-11 w-11 rounded-full p-0 shadow-lg sm:w-auto sm:rounded-md sm:px-4"
        >
          <Bot className="h-5 w-5 shrink-0 sm:h-4 sm:w-4" strokeWidth={1.75} />
          <span className="hidden sm:inline">Trợ lý AI</span>
        </Button>
      )}
    </div>
  )
}