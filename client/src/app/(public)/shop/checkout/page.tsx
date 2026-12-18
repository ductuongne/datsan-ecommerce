import { Suspense } from 'react'
import { Skeleton } from '@/components/ui'
import { CheckoutView } from '@/features/marketplace/components/checkout-view'

export default function CheckoutPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto my-6 h-96 w-full max-w-6xl" rounded="lg" />}>
      <CheckoutView />
    </Suspense>
  )
}
