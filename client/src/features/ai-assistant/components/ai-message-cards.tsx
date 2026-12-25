'use client'

import Link from 'next/link'
import { Copy } from 'lucide-react'
import { formatVnd } from '@/lib/format'
import { useCopyText } from '@/hooks/use-copy-text'
import type { AssistantMessageMetadata } from '@/types/promo'

interface AiMessageCardsProps {
  metadata: Record<string, unknown> | null
  onNavigate: () => void
  onSelectQuickReply?: (text: string) => void
  showQuickReplies?: boolean
}

export function AiMessageCards({
  metadata,
  onNavigate,
  onSelectQuickReply,
  showQuickReplies = false,
}: AiMessageCardsProps) {
  const copyText = useCopyText()
  if (!metadata) return null

  const parsed = metadata as AssistantMessageMetadata
  const intent = parsed.intent
  const cards = Array.isArray(parsed.cards) ? parsed.cards : []
  const quickReplies = Array.isArray(parsed.quickReplies)
    ? parsed.quickReplies.filter((q): q is string => typeof q === 'string')
    : []

  if (cards.length === 0 && (!showQuickReplies || quickReplies.length === 0)) {
    return null
  }

  return (
    <div className="mt-2 flex flex-col gap-2">
      {cards.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {cards.slice(0, 4).map((raw, idx) => {
            if (intent === 'FIND_VENUE' && typeof raw.slug === 'string') {
              return (
                <Link
                  key={`v-${String(raw.id ?? idx)}`}
                  href={`/san/${raw.slug}`}
                  onClick={onNavigate}
                  className="rounded-md bg-surface p-2.5 text-micro hover:bg-booking-soft"
                >
                  <p className="font-bold text-primary">
                    {String(raw.name ?? 'Cụm sân')}
                  </p>
                  <p className="text-secondary">
                    {String(raw.district ?? '')}
                    {raw.minPricePerHour
                      ? ` | Từ ${formatVnd(String(raw.minPricePerHour))}/giờ`
                      : ''}
                  </p>
                </Link>
              )
            }

            if (intent === 'FIND_PRODUCT' && typeof raw.slug === 'string') {
              return (
                <Link
                  key={`p-${String(raw.id ?? idx)}`}
                  href={`/shop/product/${raw.slug}`}
                  onClick={onNavigate}
                  className="rounded-md bg-surface p-2.5 text-micro hover:bg-shop-soft"
                >
                  <p className="font-bold text-primary">
                    {String(raw.name ?? 'Sản phẩm')}
                  </p>
                  <p className="font-mono font-bold tabular-nums text-shop">
                    {raw.salePrice ? formatVnd(String(raw.salePrice)) : ''}
                  </p>
                </Link>
              )
            }

            if (intent === 'FIND_MATCH' && typeof raw.inviteCode === 'string') {
              return (
                <Link
                  key={`m-${String(raw.id ?? idx)}`}
                  href={`/keo/${raw.inviteCode}`}
                  onClick={onNavigate}
                  className="rounded-md bg-surface p-2.5 text-micro hover:bg-booking-soft"
                >
                  <p className="font-bold text-primary">
                    {String(raw.hostTeamName ?? 'Phòng ghép đội')}
                  </p>
                  <p className="text-secondary">
                    {String(raw.venueName ?? raw.district ?? '')} | Còn{' '}
                    {String(raw.remainingSlots ?? 0)} suất
                  </p>
                </Link>
              )
            }

            if (intent === 'FIND_VOUCHER' && typeof raw.code === 'string') {
              const code = raw.code
              return (
                <button
                  key={`vc-${String(raw.id ?? idx)}`}
                  type="button"
                  onClick={() => void copyText(code, `mã ${code}`)}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-md bg-surface p-2.5 text-left text-micro hover:bg-booking-soft"
                >
                  <span className="font-mono font-bold text-booking">{code}</span>
                  <span className="inline-flex items-center gap-1 text-secondary">
                    <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Chép</span>
                  </span>
                </button>
              )
            }

            return null
          })}
        </div>
      ) : null}

      {showQuickReplies && quickReplies.length > 0 && onSelectQuickReply ? (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {quickReplies.slice(0, 4).map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => onSelectQuickReply(q)}
              className="cursor-pointer rounded-md bg-surface px-2.5 py-1.5 text-left text-micro font-bold text-booking hover:bg-booking-soft"
            >
              {q}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
