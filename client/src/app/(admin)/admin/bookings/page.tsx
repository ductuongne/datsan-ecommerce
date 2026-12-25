import { Suspense } from 'react'
import { Skeleton } from '@/components/ui'
import { AdminBookingsView } from '@/features/booking-o2o/components/admin-bookings-view'

export default function AdminBookingsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" rounded="lg" />}>
      <AdminBookingsView />
    </Suspense>
  )
}
