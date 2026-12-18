import { Suspense } from 'react'
import { LoginForm } from '@/features/identity/components/login-form'
import { Skeleton } from '@/components/ui'

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 items-center justify-center px-4 py-10">
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-[28rem]" rounded="lg" />}>
        <LoginForm />
      </Suspense>
    </main>
  )
}
