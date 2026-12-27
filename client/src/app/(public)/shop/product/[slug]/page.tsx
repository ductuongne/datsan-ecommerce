import { cache } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ProductDetailView } from '@/features/marketplace/components/product-detail-view'
import { getServerApiBaseUrl } from '@/lib/api'
import {
  buildBreadcrumbJsonLd,
  buildProductJsonLd,
  serializeJsonLd,
  SITE_URL,
  toAbsoluteUrl,
} from '@/lib/seo'
import type { ReviewItem } from '@/types/promo'
import type { ProductItem } from '@/types/shop'

const API_BASE = getServerApiBaseUrl()

const fetchProduct = cache(async (slug: string): Promise<ProductItem | null> => {
  try {
    const res = await fetch(
      `${API_BASE}/marketplace/products/slug/${encodeURIComponent(slug)}`,
      { next: { revalidate: 300 } },
    )
    if (!res.ok) return null
    const json = (await res.json()) as { data?: ProductItem }
    return json.data ?? null
  } catch {
    return null
  }
})

async function fetchProductReviews(productId: number): Promise<ReviewItem[]> {
  try {
    const res = await fetch(
      `${API_BASE}/engage-promo/reviews?productId=${productId}&limit=5`,
      { next: { revalidate: 300 } },
    )
    if (!res.ok) return []
    const json = (await res.json()) as { data?: ReviewItem[] }
    return json.data ?? []
  } catch {
    return []
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const product = await fetchProduct(slug)
  if (!product) {
    return {
      title: 'Không tìm thấy sản phẩm',
      robots: { index: false, follow: false },
    }
  }
  const title =
    product.seoMetadata?.metaTitle || `${product.name} (${product.brandName})`
  const description =
    product.seoMetadata?.metaDescription ||
    product.description.replace(/\s+/g, ' ').slice(0, 160)
  const ogImage = toAbsoluteUrl(
    product.seoMetadata?.ogImage || product.thumbnailUrl,
  )
  const canonical = `${SITE_URL}/shop/product/${product.slug}`

  return {
    title,
    description,
    keywords: product.seoMetadata?.keywords,
    alternates: { canonical },
    openGraph: {
      type: 'website',
      locale: 'vi_VN',
      url: canonical,
      title,
      description,
      images: [{ url: ogImage, alt: product.name }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImage],
    },
  }
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const product = await fetchProduct(slug)
  if (!product) {
    notFound()
  }
  const reviews = await fetchProductReviews(product.id)

  const jsonLdScripts = product
    ? [
        buildProductJsonLd({
          name: product.name,
          slug: product.slug,
          description: product.description,
          brandName: product.brandName,
          categoryName: product.category?.name,
          thumbnailUrl: product.thumbnailUrl,
          imageUrls: product.imageUrls,
          salePrice: product.salePrice,
          includeOffer: product.businessType !== 'RENTAL_ONLY',
          inStock:
            product.status === 'ACTIVE' &&
            (product.businessType === 'RENTAL_ONLY' ||
              product.onlineStockQty > 0),
          averageRating: Number(product.averageRating || 0),
          reviewCount: product.reviewCount,
          reviews: reviews.map((r) => ({
            authorName: r.user?.fullName || 'Khách hàng DatSanVN',
            rating: r.rating,
            content: r.content,
            createdAt: r.createdAt,
          })),
        }),
        buildBreadcrumbJsonLd([
          { name: 'Trang chủ', path: '/' },
          { name: 'Cửa hàng', path: '/shop' },
          ...(product.category
            ? [
                {
                  name: product.category.name,
                  path: `/shop/${product.category.slug}`,
                },
              ]
            : []),
          { name: product.name, path: `/shop/product/${product.slug}` },
        ]),
      ]
    : []

  return (
    <>
      {jsonLdScripts.map((schema, idx) => (
        <script
          key={idx}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(schema) }}
        />
      ))}
      <ProductDetailView slug={slug} />
    </>
  )
}
