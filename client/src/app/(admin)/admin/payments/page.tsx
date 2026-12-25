import { Suspense } from 'react'
import { Skeleton } from '@/components/ui'
import { AdminPaymentsView } from '@/features/match-payment/components/admin-payments-view'

export default function AdminPaymentsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" rounded="lg" />}>
      <AdminPaymentsView />
    </Suspense>
  )
}
