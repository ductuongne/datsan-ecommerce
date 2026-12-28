'use client'

import { useEffect, type ReactNode } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Button, EmptyState, Skeleton } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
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
  const { data: user, isLoading, isFetching, isError, error, refetch } = useMe()

  useEffect(() => {
    if (isLoading || (isError && !user)) return
    if (!user) {
      const search = typeof window !== 'undefined' ? window.location.search : ''
      const nextPath = pathname && search ? `${pathname}${search}` : pathname
      const nextParam = nextPath ? `?next=${encodeURIComponent(nextPath)}` : ''
      router.replace(`/login${nextParam}`)
      return
    }
    if (!allowedRoles.includes(user.role)) {
      router.replace('/')
    }
  }, [user, isLoading, isError, allowedRoles, router, pathname])

  if (isError && !user) {
    return (
      <div className="mx-auto flex w-full max-w-7xl flex-1 items-center justify-center p-4 lg:p-6">
        <EmptyState
          title="Không thể xác thực phiên đăng nhập"
          description={getApiErrorMessage(
            error,
            'Không thể kết nối tới máy chủ để kiểm tra quyền truy cập. Vui lòng thử lại.',
          )}
          action={
            <Button
              variant="booking"
              isLoading={isFetching}
              loadingText="Đang thử lại..."
              onClick={() => void refetch()}
            >
              Thử lại
            </Button>
          }
        />
      </div>
    )
  }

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
