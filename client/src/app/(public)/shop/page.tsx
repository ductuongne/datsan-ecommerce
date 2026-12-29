import type { Metadata } from 'next'
import { SITE_URL } from '@/lib/seo'
import { ShopBaseView } from '@/features/marketplace/components/shop-base-view'

const TITLE = 'Cửa hàng dụng cụ & thuê đồ thể thao'
const DESCRIPTION =
  'Mua vợt cầu lông, giày bóng đá, bóng thi đấu, phụ kiện chính hãng giao tận nơi hoặc thuê dụng cụ nhận trực tiếp tại sân kèm lịch đặt.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/shop` },
  openGraph: {
    type: 'website',
    locale: 'vi_VN',
    url: `${SITE_URL}/shop`,
    title: TITLE,
    description: DESCRIPTION,
    images: [{ url: `${SITE_URL}/images/product-racket.png`, alt: TITLE }],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
    images: [`${SITE_URL}/images/product-racket.png`],
  },
}

export default function ShopPage() {
  return <ShopBaseView />
}
