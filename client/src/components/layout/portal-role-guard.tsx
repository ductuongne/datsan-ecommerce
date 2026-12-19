'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useMe } from '@/features/identity/hooks/use-auth'
import type { UserRole } from '@/types/auth'

export function PortalRoleGuard({ allowedRoles }: { allowedRoles: readonly UserRole[] }) {
  const router = useRouter()
  const { data: user, isLoading } = useMe()

  useEffect(() => {
    if (isLoading) return
    if (!user) {
      router.replace('/login')
      return
    }
    if (!allowedRoles.includes(user.role)) {
      router.replace('/')
    }
  }, [user, isLoading, allowedRoles, router])

  return null
}
