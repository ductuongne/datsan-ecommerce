import type { Metadata } from 'next'
import { Be_Vietnam_Pro, JetBrains_Mono } from 'next/font/google'
import { RealtimeNotificationBridge } from '@/components/layout/realtime-notification-bridge'
import { QueryProvider } from '@/providers/query-provider'
import { ToastProvider } from '@/providers/toast-provider'
import { TrackingProvider } from '@/providers/tracking-provider'
import './globals.css'

const beVietnamPro = Be_Vietnam_Pro({
  variable: '--font-be-vietnam-pro',
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
})

const jetbrainsMono = JetBrains_Mono({
  variable: '--font-jetbrains-mono',
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  display: 'swap',
})

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: 'DatSanVN - Đặt sân thể thao & Dụng cụ toàn quốc',
    template: '%s | DatSanVN',
  },
  description:
    'Nền tảng tìm và đặt sân thể thao theo bán kính bản đồ GPS toàn Việt Nam, ghép kèo chia tiền VietQR và mua, thuê dụng cụ thể thao.',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="vi" className={`${beVietnamPro.variable} ${jetbrainsMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-background text-primary font-sans">
        <QueryProvider>
          <ToastProvider>
            <RealtimeNotificationBridge />
            <TrackingProvider>{children}</TrackingProvider>
          </ToastProvider>
        </QueryProvider>
      </body>
    </html>
  )
}
