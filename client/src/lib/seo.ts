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

export const DISTRICT_SLUG_MAP: Readonly<Record<string, string>> = {
  'quan-1': 'Quận 1',
  'quan-2': 'TP. Thủ Đức',
  'quan-3': 'Quận 3',
  'quan-4': 'Quận 4',
  'quan-5': 'Quận 5',
  'quan-6': 'Quận 6',
  'quan-7': 'Quận 7',
  'quan-8': 'Quận 8',
  'quan-9': 'TP. Thủ Đức',
  'quan-10': 'Quận 10',
  'quan-11': 'Quận 11',
  'quan-12': 'Quận 12',
  'binh-thanh': 'Quận Bình Thạnh',
  'quan-binh-thanh': 'Quận Bình Thạnh',
  'go-vap': 'Quận Gò Vấp',
  'quan-go-vap': 'Quận Gò Vấp',
  'phu-nhuan': 'Quận Phú Nhuận',
  'quan-phu-nhuan': 'Quận Phú Nhuận',
  'tan-binh': 'Quận Tân Bình',
  'quan-tan-binh': 'Quận Tân Bình',
  'tan-phu': 'Quận Tân Phú',
  'quan-tan-phu': 'Quận Tân Phú',
  'binh-tan': 'Quận Bình Tân',
  'quan-binh-tan': 'Quận Bình Tân',
  'thu-duc': 'TP. Thủ Đức',
  'tp-thu-duc': 'TP. Thủ Đức',
  'binh-chanh': 'Huyện Bình Chánh',
  'huyen-binh-chanh': 'Huyện Bình Chánh',
  'nha-be': 'Huyện Nhà Bè',
  'huyen-nha-be': 'Huyện Nhà Bè',
  'hoc-mon': 'Huyện Hóc Môn',
  'cu-chi': 'Huyện Củ Chi',
  'ba-dinh': 'Quận Ba Đình',
  'quan-ba-dinh': 'Quận Ba Đình',
  'hoan-kiem': 'Quận Hoàn Kiếm',
  'quan-hoan-kiem': 'Quận Hoàn Kiếm',
  'hai-ba-trung': 'Quận Hai Bà Trưng',
  'quan-hai-ba-trung': 'Quận Hai Bà Trưng',
  'dong-da': 'Quận Đống Đa',
  'quan-dong-da': 'Quận Đống Đa',
  'tay-ho': 'Quận Tây Hồ',
  'quan-tay-ho': 'Quận Tây Hồ',
  'cau-giay': 'Quận Cầu Giấy',
  'quan-cau-giay': 'Quận Cầu Giấy',
  'thanh-xuan': 'Quận Thanh Xuân',
  'quan-thanh-xuan': 'Quận Thanh Xuân',
  'hoang-mai': 'Quận Hoàng Mai',
  'quan-hoang-mai': 'Quận Hoàng Mai',
  'long-bien': 'Quận Long Biên',
  'quan-long-bien': 'Quận Long Biên',
  'nam-tu-liem': 'Quận Nam Từ Liêm',
  'quan-nam-tu-liem': 'Quận Nam Từ Liêm',
  'bac-tu-liem': 'Quận Bắc Từ Liêm',
  'quan-bac-tu-liem': 'Quận Bắc Từ Liêm',
  'ha-dong': 'Quận Hà Đông',
  'quan-ha-dong': 'Quận Hà Đông',
  'gia-lam': 'Huyện Gia Lâm',
  'huyen-gia-lam': 'Huyện Gia Lâm',
  'hai-chau': 'Quận Hải Châu',
  'quan-hai-chau': 'Quận Hải Châu',
  'thanh-khe': 'Quận Thanh Khê',
  'son-tra': 'Quận Sơn Trà',
  'ngu-hanh-son': 'Quận Ngũ Hành Sơn',
  'lien-chieu': 'Quận Liên Chiểu',
  'cam-le': 'Quận Cẩm Lệ',
  'hong-bang': 'Quận Hồng Bàng',
  'quan-hong-bang': 'Quận Hồng Bàng',
  'le-chan': 'Quận Lê Chân',
  'quan-le-chan': 'Quận Lê Chân',
  'hai-an': 'Quận Hải An',
  'quan-hai-an': 'Quận Hải An',
  'ninh-kieu': 'Quận Ninh Kiều',
  'quan-ninh-kieu': 'Quận Ninh Kiều',
  'binh-thuy': 'Quận Bình Thủy',
  'quan-binh-thuy': 'Quận Bình Thủy',
  'bien-hoa': 'TP. Biên Hòa',
  'tp-bien-hoa': 'TP. Biên Hòa',
  'trang-bom': 'Huyện Trảng Bom',
  'huyen-trang-bom': 'Huyện Trảng Bom',
}

export function toVietnameseSlug(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
}
