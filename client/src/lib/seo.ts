export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
).replace(/\/$/, '')

export const RESERVED_SHOP_SLUGS = ['cart', 'checkout', 'product'] as const

export function toAbsoluteUrl(url?: string | null): string {
  if (!url || !url.trim()) return `${SITE_URL}/images/hero-sports.png`
  const trimmed = url.trim()
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return `${SITE_URL}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`
}

export interface JsonLdReviewItem {
  authorName: string
  rating: number
  content: string
  createdAt?: string
}

export function buildBreadcrumbJsonLd(
  items: Array<{ name: string; path: string }>,
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.path.startsWith('http')
        ? item.path
        : `${SITE_URL}${item.path.startsWith('/') ? '' : '/'}${item.path}`,
    })),
  }
}

export function buildSportsVenueJsonLd(venue: {
  name: string
  slug: string
  description: string
  fullAddress: string
  district: string
  province: string
  phoneNumber: string
  latitude: number
  longitude: number
  openTime?: string
  closeTime?: string
  averageRating?: number
  reviewCount?: number
  imageUrls?: string[]
  reviews?: JsonLdReviewItem[]
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'SportsActivityLocation',
    name: venue.name,
    url: `${SITE_URL}/san/${venue.slug}`,
    description: venue.description,
    telephone: venue.phoneNumber,
    image: (venue.imageUrls ?? []).map((u) => toAbsoluteUrl(u)),
    address: {
      '@type': 'PostalAddress',
      streetAddress: venue.fullAddress,
      addressLocality: venue.district,
      addressRegion: venue.province,
      addressCountry: 'VN',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: venue.latitude,
      longitude: venue.longitude,
    },
    ...(venue.openTime && venue.closeTime
      ? {
          openingHoursSpecification: [
            {
              '@type': 'OpeningHoursSpecification',
              dayOfWeek: [
                'Monday',
                'Tuesday',
                'Wednesday',
                'Thursday',
                'Friday',
                'Saturday',
                'Sunday',
              ],
              opens: venue.openTime,
              closes: venue.closeTime,
            },
          ],
        }
      : {}),
    ...(venue.reviewCount && venue.reviewCount > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number((venue.averageRating ?? 0).toFixed(2)),
            reviewCount: venue.reviewCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
    ...(venue.reviews && venue.reviews.length > 0
      ? {
          review: venue.reviews.map((r) => ({
            '@type': 'Review',
            author: { '@type': 'Person', name: r.authorName },
            datePublished: r.createdAt?.slice(0, 10),
            reviewBody: r.content,
            reviewRating: {
              '@type': 'Rating',
              ratingValue: r.rating,
              bestRating: 5,
              worstRating: 1,
            },
          })),
        }
      : {}),
  }
}

export function buildProductJsonLd(product: {
  name: string
  slug: string
  description: string
  brandName: string
  categoryName?: string
  thumbnailUrl: string
  imageUrls?: string[]
  salePrice: string
  inStock: boolean
  includeOffer?: boolean
  averageRating?: number
  reviewCount?: number
  reviews?: JsonLdReviewItem[]
}) {
  const images =
    product.imageUrls && product.imageUrls.length > 0
      ? product.imageUrls.map((u) => toAbsoluteUrl(u))
      : [toAbsoluteUrl(product.thumbnailUrl)]

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    url: `${SITE_URL}/shop/product/${product.slug}`,
    description: product.description,
    image: images,
    ...(product.categoryName ? { category: product.categoryName } : {}),
    brand: {
      '@type': 'Brand',
      name: product.brandName,
    },
    ...(product.includeOffer !== false
      ? {
          offers: {
            '@type': 'Offer',
            url: `${SITE_URL}/shop/product/${product.slug}`,
            priceCurrency: 'VND',
            price: product.salePrice,
            availability: product.inStock
              ? 'https://schema.org/InStock'
              : 'https://schema.org/OutOfStock',
          },
        }
      : {}),
    ...(product.reviewCount && product.reviewCount > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number((product.averageRating ?? 0).toFixed(2)),
            reviewCount: product.reviewCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
    ...(product.reviews && product.reviews.length > 0
      ? {
          review: product.reviews.map((r) => ({
            '@type': 'Review',
            author: { '@type': 'Person', name: r.authorName },
            datePublished: r.createdAt?.slice(0, 10),
            reviewBody: r.content,
            reviewRating: {
              '@type': 'Rating',
              ratingValue: r.rating,
              bestRating: 5,
              worstRating: 1,
            },
          })),
        }
      : {}),
  }
}

export function buildShopJsonLd(shop: {
  name: string
  slug: string
  phoneNumber: string
  fullAddress: string
  district: string
  province: string
  latitude: number
  longitude: number
  openTime?: string
  closeTime?: string
  logoUrl?: string
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'SportingGoodsStore',
    name: shop.name,
    url: `${SITE_URL}/cua-hang/${shop.slug}`,
    telephone: shop.phoneNumber,
    image: toAbsoluteUrl(shop.logoUrl),
    address: {
      '@type': 'PostalAddress',
      streetAddress: shop.fullAddress,
      addressLocality: shop.district,
      addressRegion: shop.province,
      addressCountry: 'VN',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: shop.latitude,
      longitude: shop.longitude,
    },
    ...(shop.openTime && shop.closeTime
      ? {
          openingHoursSpecification: [
            {
              '@type': 'OpeningHoursSpecification',
              dayOfWeek: [
                'Monday',
                'Tuesday',
                'Wednesday',
                'Thursday',
                'Friday',
                'Saturday',
                'Sunday',
              ],
              opens: shop.openTime,
              closes: shop.closeTime,
            },
          ],
        }
      : {}),
  }
}

export function buildArticleJsonLd(article: {
  title: string
  description?: string
  slug: string
  thumbnailUrl: string
  publishedAt?: string | null
  authorName?: string
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: article.title,
    ...(article.description ? { description: article.description } : {}),
    url: `${SITE_URL}/blog/${article.slug}`,
    image: [toAbsoluteUrl(article.thumbnailUrl)],
    datePublished: article.publishedAt || undefined,
    author: {
      '@type': 'Person',
      name: article.authorName || 'Ban biên tập DatSanVN',
    },
    publisher: {
      '@type': 'Organization',
      name: 'DatSanVN',
      url: SITE_URL,
    },
  }
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}
