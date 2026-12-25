import type { Metadata } from 'next'
import { BlogListView } from '@/features/seo-analytics/components/blog-list-view'

export const metadata: Metadata = {
  title: 'Cẩm nang đặt sân & chọn dụng cụ thể thao',
}

export default function BlogPage() {
  return <BlogListView />
}
