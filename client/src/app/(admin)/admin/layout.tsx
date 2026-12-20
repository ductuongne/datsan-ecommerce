import { PortalShell } from '@/components/layout/portal-shell'
import type { UserRole } from '@/types/auth'

const ADMIN_ALLOWED_ROLES: readonly UserRole[] = ['ADMIN']

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <PortalShell
      role="ADMIN"
      title="Trung tâm Điều hành Admin"
      badgeLabel="ADMIN"
      allowedRoles={ADMIN_ALLOWED_ROLES}
    >
      {children}
    </PortalShell>
  )
}
