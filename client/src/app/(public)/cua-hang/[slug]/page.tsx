import { cache } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ShopStorefrontView } from '@/features/marketplace/components/shop-storefront-view'
import { getServerApiBaseUrl } from '@/lib/api'
import { formatTimeShort } from '@/lib/format'
import {
  buildBreadcrumbJsonLd,
  buildShopJsonLd,
  serializeJsonLd,
  SITE_URL,
  toAbsoluteUrl,
} from '@/lib/seo'
import type { ShopItem } from '@/types/shop'

const API_BASE = getServerApiBaseUrl()

const fetchShop = cache(async (slug: string): Promise<ShopItem | null> => {
  try {
    const res = await fetch(
      `${API_BASE}/marketplace/shops/slug/${encodeURIComponent(slug)}`,
      { next: { revalidate: 300 } },
    )
    if (!res.ok) return null
    const json = (await res.json()) as { data?: ShopItem }
    return json.data ?? null
  } catch {
    return null
  }
})

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const shop = await fetchShop(slug)
  if (!shop) {
    notFound()
  }
  if (!shop) {
    return {
      title: 'Không tìm thấy gian hàng',
      robots: { index: false, follow: false },
    }
  }

  const title = shop.seoMetadata?.metaTitle || `${shop.name} - Dụng cụ thể thao tại ${shop.district}`
  const description =
    shop.seoMetadata?.metaDescription ||
    `Mua sắm và thuê dụng cụ thể thao chính hãng tại ${shop.name}, ${shop.fullAddress}.`
  const ogImage = toAbsoluteUrl(shop.seoMetadata?.ogImage || shop.logoUrl)
  const canonical = `${SITE_URL}/cua-hang/${shop.slug}`

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      type: 'website',
      locale: 'vi_VN',
      url: canonical,
      title,
      description,
      images: [{ url: ogImage, alt: shop.name }],
    },
    twitter: { card: 'summary_large_image', title, description, images: [ogImage] },
  }
}

export default async function ShopStorefrontPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const shop = await fetchShop(slug)
  if (!shop) {
    notFound()
  }

  const jsonLdScripts = shop
    ? [
        buildShopJsonLd({
          name: shop.name,
          slug: shop.slug,
          phoneNumber: shop.phoneNumber,
          fullAddress: shop.fullAddress,
          district: shop.district,
          province: shop.province,
          latitude: Number(shop.latitude),
          longitude: Number(shop.longitude),
          openTime: formatTimeShort(shop.openTime),
          closeTime: formatTimeShort(shop.closeTime),
          logoUrl: shop.logoUrl,
        }),
        buildBreadcrumbJsonLd([
          { name: 'Trang chủ', path: '/' },
          { name: 'Cửa hàng', path: '/shop' },
          { name: shop.name, path: `/cua-hang/${shop.slug}` },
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
      <ShopStorefrontView slug={slug} />
    </>
  )
}
