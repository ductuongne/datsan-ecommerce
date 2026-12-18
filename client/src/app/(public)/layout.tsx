import { Footer } from '@/components/layout/footer'
import { TopNavbar } from '@/components/layout/top-navbar'
import { AiAssistantWidget } from '@/features/ai-assistant/components/ai-assistant-widget'

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <TopNavbar />
      <div className="flex flex-1 flex-col">{children}</div>
      <Footer />
      <AiAssistantWidget />
    </div>
  )
}
