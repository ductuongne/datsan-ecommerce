import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Skeleton } from '@/components/ui'
import { SITE_URL } from '@/lib/seo'
import { SanBaseView } from '@/features/booking-o2o/components/san-base-view'

const TITLE = 'Tìm & đặt sân thể thao theo bản đồ GPS'
const DESCRIPTION =
  'Tìm cụm sân bóng đá, cầu lông, pickleball, tennis, bóng rổ gần bạn theo bản đồ GPS toàn quốc, xem lịch trống thời gian thực và giữ chỗ 10 phút qua VietQR.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/san` },
  openGraph: {
    type: 'website',
    locale: 'vi_VN',
    url: `${SITE_URL}/san`,
    title: TITLE,
    description: DESCRIPTION,
    images: [{ url: `${SITE_URL}/images/hero-sports.png`, alt: TITLE }],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
    images: [`${SITE_URL}/images/hero-sports.png`],
  },
}

export default function SanPage() {
  return (
    <Suspense
      fallback={
        <main className="h-[calc(100dvh-64px)] w-full p-4">
          <Skeleton className="h-full w-full" rounded="lg" />
        </main>
      }
    >
      <SanBaseView />
    </Suspense>
  )
}
