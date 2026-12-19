import { PortalShell } from '@/components/layout/portal-shell'
import { PartnerRealtimeJoiner } from '@/features/booking-o2o/components/partner-realtime-joiner'
import type { UserRole } from '@/types/auth'

const PARTNER_ALLOWED_ROLES: readonly UserRole[] = ['PARTNER', 'ADMIN']

export default function PartnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <PortalShell
      role="PARTNER"
      title="Cổng Đối tác DatSanVN"
      badgeLabel="PARTNER"
      allowedRoles={PARTNER_ALLOWED_ROLES}
      headerExtra={<PartnerRealtimeJoiner />}
    >
      {children}
    </PortalShell>
  )
}
