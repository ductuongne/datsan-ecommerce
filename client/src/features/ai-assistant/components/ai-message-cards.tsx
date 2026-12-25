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
  const quickReplies = Array.isArray(parsed.quickReplies)
    ? parsed.quickReplies.filter((q): q is string => typeof q === 'string')
    : []

  const hasCards = Array.isArray(parsed.cards) && parsed.cards.length > 0
  if (!hasCards && (!showQuickReplies || quickReplies.length === 0)) {
    return null
  }

  return (
    <div className="mt-2 flex flex-col gap-2">
      {parsed.intent === 'FIND_VENUE' && Array.isArray(parsed.cards) && parsed.cards.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {parsed.cards.slice(0, 4).map((card) => (
            <Link
              key={`v-${card.id}`}
              href={`/san/${card.slug}`}
              onClick={onNavigate}
              className="rounded-md bg-surface p-2.5 text-micro hover:bg-booking-soft"
            >
              <p className="font-bold text-primary">{card.name}</p>
              <p className="text-secondary">
                {card.district}
                {card.minPricePerHour
                  ? ` | Từ ${formatVnd(card.minPricePerHour)}/giờ`
                  : ''}
              </p>
            </Link>
          ))}
        </div>
      ) : null}

      {parsed.intent === 'FIND_PRODUCT' && Array.isArray(parsed.cards) && parsed.cards.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {parsed.cards.slice(0, 4).map((card) => (
            <Link
              key={`p-${card.id}`}
              href={`/shop/product/${card.slug}`}
              onClick={onNavigate}
              className="rounded-md bg-surface p-2.5 text-micro hover:bg-shop-soft"
            >
              <p className="font-bold text-primary">{card.name}</p>
              <p className="font-mono font-bold tabular-nums text-shop">
                {formatVnd(card.salePrice)}
              </p>
            </Link>
          ))}
        </div>
      ) : null}

      {parsed.intent === 'FIND_MATCH' && Array.isArray(parsed.cards) && parsed.cards.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {parsed.cards.slice(0, 4).map((card) => (
            <Link
              key={`m-${card.id}`}
              href={`/keo/${card.inviteCode}`}
              onClick={onNavigate}
              className="rounded-md bg-surface p-2.5 text-micro hover:bg-booking-soft"
            >
              <p className="font-bold text-primary">{card.hostTeamName}</p>
              <p className="text-secondary">
                {card.venueName ?? card.district} | Còn {card.remainingSlots} suất
              </p>
            </Link>
          ))}
        </div>
      ) : null}

      {parsed.intent === 'FIND_VOUCHER' && Array.isArray(parsed.cards) && parsed.cards.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {parsed.cards.slice(0, 4).map((card) => (
            <button
              key={`vc-${card.id}`}
              type="button"
              onClick={() => void copyText(card.code, `mã ${card.code}`)}
              className="flex cursor-pointer items-center justify-between gap-2 rounded-md bg-surface p-2.5 text-left text-micro hover:bg-booking-soft"
            >
              <span className="font-mono font-bold text-booking">{card.code}</span>
              <span className="inline-flex items-center gap-1 text-secondary">
                <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Chép</span>
              </span>
            </button>
          ))}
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
