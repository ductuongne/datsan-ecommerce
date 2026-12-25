import Link from 'next/link'
import { Home } from 'lucide-react'
import { RoleSidebar } from '@/components/layout/role-sidebar'
import { PortalRoleGuard } from '@/components/layout/portal-role-guard'
import { cn } from '@/lib/cn'
import type { UserRole } from '@/types/auth'

interface PortalShellProps {
  role: 'ADMIN' | 'PARTNER'
  title: string
  badgeLabel: string
  allowedRoles: readonly UserRole[]
  headerExtra?: React.ReactNode
  children: React.ReactNode
}

export function PortalShell({
  role,
  title,
  badgeLabel,
  allowedRoles,
  headerExtra,
  children,
}: PortalShellProps) {
  return (
    <div className="min-h-screen bg-background">
      <PortalRoleGuard allowedRoles={allowedRoles} />
      {headerExtra}
      <div className="flex w-full flex-col lg:flex-row">
        <RoleSidebar role={role} portalTitle={title} portalBadgeLabel={badgeLabel} />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="hidden h-16 items-center justify-between bg-surface px-6 lg:flex">
            <div className="flex items-center gap-3">
              <p className="text-body-bold font-bold text-primary">{title}</p>
              <span
                className={cn(
                  'rounded-md px-2 py-1 text-label font-bold',
                  role === 'PARTNER'
                    ? 'bg-booking-soft text-booking'
                    : 'bg-surface-muted text-primary',
                )}
              >
                {badgeLabel}
              </span>
            </div>
            <Link
              href="/"
              className="inline-flex items-center gap-1 text-micro text-secondary hover:text-primary"
            >
              <Home className="h-4 w-4" strokeWidth={1.75} />
              <span>Trang chủ</span>
            </Link>
          </header>
          <main className="mx-auto w-full max-w-7xl flex-1 p-4 lg:p-6">{children}</main>
        </div>
      </div>
    </div>
  )
}
