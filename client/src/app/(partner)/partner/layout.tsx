import Link from 'next/link'
import { Home } from 'lucide-react'
import { RoleSidebar } from '@/components/layout/role-sidebar'
import { PartnerRealtimeJoiner } from '@/features/booking-o2o/components/partner-realtime-joiner'

export default function PartnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <PartnerRealtimeJoiner />
      <div className="flex w-full flex-col lg:flex-row">
        <RoleSidebar role="PARTNER" />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-16 items-center justify-between bg-surface px-4 lg:px-6">
            <div className="flex items-center gap-3">
              <p className="text-body-bold font-bold text-primary">Cổng Đối tác DatSanVN</p>
              <span className="rounded-md bg-booking-soft px-2 py-1 text-label font-bold text-booking">
                PARTNER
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
