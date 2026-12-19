'use client'

import { useState } from 'react'
import { cn } from '@/lib/cn'
import { ChatInboxShell } from './chat-inbox-shell'

export function PartnerMessagesView() {
  const [scope, setScope] = useState<'venue' | 'shop'>('venue')

  return (
    <ChatInboxShell
      viewerRole="PARTNER"
      scope={scope}
      emptyTitle="Chưa có hội thoại nào"
      emptyDescription="Khi khách hàng nhắn tin hỗ trợ, hội thoại sẽ hiển thị tại đây."
      sendPlaceholder="Nhập tin nhắn phản hồi..."
      closedPlaceholder="Hội thoại đã đóng"
      headerSlot={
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
              onClick={() => setScope('venue')}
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
              onClick={() => setScope('shop')}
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
      }
    />
  )
}
