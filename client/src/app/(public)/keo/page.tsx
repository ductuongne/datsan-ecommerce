import type { Metadata } from 'next'
import { SITE_URL } from '@/lib/seo'
import { KeoListView } from '@/features/match-payment/components/keo-list-view'

const TITLE = 'Ghép kèo & chia tiền sân thể thao'
const DESCRIPTION =
  'Tìm kèo giao hữu bóng đá, cầu lông, pickleball theo khu vực và trình độ. Chia tiền sân tự động từng suất qua VietQR và Ví nội bộ.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/keo` },
  openGraph: {
    type: 'website',
    locale: 'vi_VN',
    url: `${SITE_URL}/keo`,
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

export default function KeoPage() {
  return <KeoListView />
}
