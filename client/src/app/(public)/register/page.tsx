import { Suspense } from 'react'
import { Skeleton } from '@/components/ui'
import { RegisterForm } from '@/features/identity/components/register-form'

export default function RegisterPage() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 items-center justify-center px-4 py-10">
      <Suspense fallback={<Skeleton className="h-[520px] w-full max-w-[28rem]" rounded="lg" />}>
        <RegisterForm />
      </Suspense>
    </main>
  )
}
