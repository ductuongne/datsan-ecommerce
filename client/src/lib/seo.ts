export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(
  /\/$/,
  '',
)

export const RESERVED_SHOP_SLUGS = ['cart', 'checkout', 'product'] as const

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
  averageRating?: number
  reviewCount?: number
  imageUrls?: string[]
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'SportsActivityLocation',
    name: venue.name,
    url: `${SITE_URL}/san/${venue.slug}`,
    description: venue.description,
    telephone: venue.phoneNumber,
    image: venue.imageUrls || [],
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
    ...(venue.reviewCount && venue.reviewCount > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: venue.averageRating ?? 0,
            reviewCount: venue.reviewCount,
          },
        }
      : {}),
  }
}

export function buildProductJsonLd(product: {
  name: string
  slug: string
  description: string
  brandName: string
  thumbnailUrl: string
  salePrice: string
  inStock: boolean
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    url: `${SITE_URL}/shop/product/${product.slug}`,
    description: product.description,
    image: product.thumbnailUrl,
    brand: {
      '@type': 'Brand',
      name: product.brandName,
    },
    offers: {
      '@type': 'Offer',
      priceCurrency: 'VND',
      price: product.salePrice,
      availability: product.inStock
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock',
    },
  }
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

export function buildArticleJsonLd(article: {
  title: string
  slug: string
  thumbnailUrl: string
  publishedAt?: string | null
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: article.title,
    url: `${SITE_URL}/blog/${article.slug}`,
    image: article.thumbnailUrl,
    datePublished: article.publishedAt || undefined,
  }
}
