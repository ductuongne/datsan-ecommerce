'use client'

import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useMe } from '@/features/identity/hooks/use-auth'
import type { UserRole } from '@/types/auth'

export function PortalRoleGuard({ allowedRoles }: { allowedRoles: readonly UserRole[] }) {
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

  return null
}
