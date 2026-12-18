import { Suspense } from 'react'
import { Skeleton } from '@/components/ui'
import { ChatInboxView } from '@/features/engage-promo/components/chat-inbox-view'

export default function MessagesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[520px] w-full" rounded="lg" />}>
      <ChatInboxView />
    </Suspense>
  )
}
