import { Suspense } from 'react'
import { Skeleton } from '@/components/ui'
import { AdminOrdersView } from '@/features/marketplace/components/admin-orders-view'

export default function AdminOrdersPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" rounded="lg" />}>
      <AdminOrdersView />
    </Suspense>
  )
}
