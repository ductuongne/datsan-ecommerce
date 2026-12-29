import type { Metadata } from 'next'
import { buildBreadcrumbJsonLd, serializeJsonLd, SITE_URL } from '@/lib/seo'
import { BlogListView } from '@/features/seo-analytics/components/blog-list-view'

const TITLE = 'Cẩm nang đặt sân & chọn dụng cụ thể thao'
const DESCRIPTION =
  'Chia sẻ kinh nghiệm chọn sân theo khu vực, mẹo đặt giờ thấp điểm tiết kiệm và hướng dẫn chọn vợt, giày, dụng cụ thi đấu thực tế.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/blog` },
  openGraph: {
    type: 'website',
    locale: 'vi_VN',
    url: `${SITE_URL}/blog`,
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

export default function BlogPage() {
  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: 'Trang chủ', path: '/' },
    { name: 'Cẩm nang thể thao', path: '/blog' },
  ])

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbLd) }}
      />
      <BlogListView />
    </>
  )
}
