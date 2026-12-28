'use client'

import { useEffect, type ReactNode } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Skeleton } from '@/components/ui'
import { useMe } from '@/features/identity/hooks/use-auth'
import type { UserRole } from '@/types/auth'

export function PortalRoleGuard({
  allowedRoles,
  children,
}: {
  allowedRoles: readonly UserRole[]
  children?: ReactNode
}) {
  const router = useRouter()
  const pathname = usePathname()
  const { data: user, isLoading } = useMe()

  useEffect(() => {
    if (isLoading) return
    if (!user) {
      const nextParam = pathname ? `?next=${encodeURIComponent(pathname)}` : ''
      router.replace(`/login${nextParam}`)
      return
    }
    if (!allowedRoles.includes(user.role)) {
      router.replace('/')
    }
  }, [user, isLoading, allowedRoles, router, pathname])

  if (isLoading || !user || !allowedRoles.includes(user.role)) {
    return (
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 p-4 lg:p-6">
        <Skeleton className="h-16 w-full" rounded="lg" />
        <Skeleton className="h-96 w-full" rounded="lg" />
      </div>
    )
  }

  return <>{children}</>
}
