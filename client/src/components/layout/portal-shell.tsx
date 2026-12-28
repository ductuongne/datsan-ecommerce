'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Home, Menu } from 'lucide-react'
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  return (
    <div className="min-h-screen bg-background">
      <PortalRoleGuard allowedRoles={allowedRoles}>
        {headerExtra}
        <div className="flex w-full flex-col lg:flex-row">
        <RoleSidebar
          role={role}
          mobileOpen={mobileMenuOpen}
          onMobileOpenChange={setMobileMenuOpen}
          hideMobileTrigger
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-[1100] flex min-h-16 items-center justify-between gap-3 bg-surface px-4 py-2 shadow-xs lg:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                aria-label="Mở menu điều hướng"
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen(true)}
                className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-md bg-surface-muted text-primary hover:bg-surface-muted-hover lg:hidden"
              >
                <Menu className="h-5 w-5" strokeWidth={1.75} />
              </button>
              <p className="truncate text-body-bold font-bold text-primary">
                {title}
              </p>
              <span
                className={cn(
                  'hidden shrink-0 rounded-md px-2 py-1 text-label font-bold sm:inline-flex',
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
              aria-label="Về trang chủ"
              className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-md px-3 text-micro font-bold text-secondary hover:bg-surface-subtle hover:text-primary"
            >
              <Home className="h-4 w-4" strokeWidth={1.75} />
              <span className="hidden sm:inline">Trang chủ</span>
            </Link>
          </header>
          <main className="mx-auto w-full max-w-7xl flex-1 p-4 lg:p-6">
            {children}
          </main>
        </div>
      </div>
      </PortalRoleGuard>
    </div>
  )
}
