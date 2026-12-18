import { Suspense } from 'react'
import { Skeleton } from '@/components/ui'
import { SanBaseView } from '@/features/booking-o2o/components/san-base-view'

export default function SanPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
          <Skeleton className="h-28 w-full" rounded="lg" />
          <Skeleton className="h-96 w-full" rounded="lg" />
        </main>
      }
    >
      <SanBaseView />
    </Suspense>
  )
}
