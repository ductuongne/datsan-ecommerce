import { Suspense } from 'react'
import { Skeleton } from '@/components/ui'
import { UserOrdersView } from '@/features/marketplace/components/user-orders-view'

export default function UserOrdersPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" rounded="lg" />}>
      <UserOrdersView />
    </Suspense>
  )
}
