import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Skeleton } from '@/components/ui'
import { SanBaseView } from '@/features/booking-o2o/components/san-base-view'

export const metadata: Metadata = {
  title: 'Tìm & đặt sân thể thao theo bản đồ GPS',
}

export default function SanPage() {
  return (
    <Suspense
      fallback={
        <main className="h-[calc(100dvh-64px)] w-full p-4">
          <Skeleton className="h-full w-full" rounded="lg" />
        </main>
      }
    >
      <SanBaseView />
    </Suspense>
  )
}
