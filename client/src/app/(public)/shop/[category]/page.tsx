import { cache } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { RESERVED_SHOP_SLUGS } from '@/features/marketplace/schemas/shop.schema'
import { CategoryProductsView } from '@/features/marketplace/components/category-products-view'
import { getServerApiBaseUrl } from '@/lib/api'
import { buildBreadcrumbJsonLd, serializeJsonLd, SITE_URL } from '@/lib/seo'
import type { CategoryItem } from '@/types/shop'

const API_BASE = getServerApiBaseUrl()

const fetchCategoryTree = cache(async (): Promise<CategoryItem[]> => {
  try {
    const res = await fetch(`${API_BASE}/marketplace/categories?tree=true`, {
      next: { revalidate: 300 },
    })
    if (!res.ok) return []
    const json = (await res.json()) as { data?: CategoryItem[] }
    return json.data ?? []
  } catch {
    return []
  }
})

function findCat(list: CategoryItem[], slug: string): CategoryItem | null {
  for (const c of list) {
    if (c.slug === slug) return c
    if (c.children) {
      const hit = findCat(c.children, slug)
      if (hit) return hit
    }
  }
  return null
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>
}): Promise<Metadata> {
  const { category } = await params
  if (RESERVED_SHOP_SLUGS.has(category)) return {}
  const cat = findCat(await fetchCategoryTree(), category)
  if (!cat) {
    return {
      title: 'Không tìm thấy danh mục',
      robots: { index: false, follow: false },
    }
  }

  const title = `${cat.name} chính hãng - Mua & thuê`
  const description = `Khám phá ${cat.name} chính hãng trên DatSanVN, hỗ trợ giao tận nơi hoặc nhận trực tiếp tại sân.`
  const canonical = `${SITE_URL}/shop/${cat.slug}`

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: { type: 'website', locale: 'vi_VN', url: canonical, title, description },
    twitter: { card: 'summary_large_image', title, description },
  }
}

export default async function ShopCategoryPage({
  params,
}: {
  params: Promise<{ category: string }>
}) {
  const { category } = await params
  if (RESERVED_SHOP_SLUGS.has(category)) {
    notFound()
  }
  const cat = findCat(await fetchCategoryTree(), category)
  if (!cat) {
    notFound()
  }
  const breadcrumb = buildBreadcrumbJsonLd([
    { name: 'Trang chủ', path: '/' },
    { name: 'Cửa hàng', path: '/shop' },
    { name: cat.name, path: `/shop/${cat.slug}` },
  ])

  return (
    <>
      {breadcrumb ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumb) }}
        />
      ) : null}
      <CategoryProductsView categorySlug={category} />
    </>
  )
}
