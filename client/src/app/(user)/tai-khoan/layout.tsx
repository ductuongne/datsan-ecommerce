import { Footer } from '@/components/layout/footer'
import { RoleSidebar } from '@/components/layout/role-sidebar'
import { TopNavbar } from '@/components/layout/top-navbar'

export default function UserAccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <TopNavbar />
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 lg:flex-row">
        <RoleSidebar role="USER" />
        <main className="min-w-0 flex-1">{children}</main>
      </div>
      <Footer />
    </div>
  )
}
