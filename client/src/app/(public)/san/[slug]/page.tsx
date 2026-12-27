import { cache } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { VenueDetailView } from '@/features/booking-o2o/components/venue-detail-view'
import { getServerApiBaseUrl } from '@/lib/api'
import { formatTimeShort } from '@/lib/format'
import {
  buildBreadcrumbJsonLd,
  buildSportsVenueJsonLd,
  serializeJsonLd,
  SITE_URL,
  toAbsoluteUrl,
} from '@/lib/seo'
import type { VenueDetailItem } from '@/types/booking'
import type { ReviewItem } from '@/types/promo'

const API_BASE = getServerApiBaseUrl()

const fetchVenue = cache(async (slug: string): Promise<VenueDetailItem | null> => {
  try {
    const res = await fetch(
      `${API_BASE}/booking-o2o/venues/${encodeURIComponent(slug)}`,
      { next: { revalidate: 300 } },
    )
    if (!res.ok) return null
    const json = (await res.json()) as { data?: VenueDetailItem }
    return json.data ?? null
  } catch {
    return null
  }
})

async function fetchVenueReviews(venueId: number): Promise<ReviewItem[]> {
  try {
    const res = await fetch(
      `${API_BASE}/engage-promo/reviews?venueId=${venueId}&limit=5`,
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
  const venue = await fetchVenue(slug)
  if (!venue) {
    return {
      title: 'Không tìm thấy cụm sân',
      robots: { index: false, follow: false },
    }
  }
  const title =
    venue.seoMetadata?.metaTitle ||
    `${venue.name} - Đặt sân tại ${venue.district}, ${venue.province}`
  const description =
    venue.seoMetadata?.metaDescription ||
    venue.description.replace(/\s+/g, ' ').slice(0, 160)
  const ogImage = toAbsoluteUrl(venue.seoMetadata?.ogImage || venue.imageUrls[0])
  const canonical = `${SITE_URL}/san/${venue.slug}`

  return {
    title,
    description,
    keywords: venue.seoMetadata?.keywords,
    alternates: { canonical },
    openGraph: {
      type: 'website',
      locale: 'vi_VN',
      url: canonical,
      title,
      description,
      images: [{ url: ogImage, alt: venue.name }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImage],
    },
  }
}

export default async function VenueDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const venue = await fetchVenue(slug)
  if (!venue) {
    notFound()
  }
  const reviews = await fetchVenueReviews(venue.id)

  const jsonLdScripts = venue
    ? [
        buildSportsVenueJsonLd({
          name: venue.name,
          slug: venue.slug,
          description: venue.description,
          fullAddress: venue.fullAddress,
          district: venue.district,
          province: venue.province,
          phoneNumber: venue.phoneNumber,
          latitude: Number(venue.latitude),
          longitude: Number(venue.longitude),
          openTime: formatTimeShort(venue.openTime),
          closeTime: formatTimeShort(venue.closeTime),
          averageRating: Number(venue.averageRating || 0),
          reviewCount: venue.reviewCount,
          imageUrls: venue.imageUrls,
          reviews: reviews.map((r) => ({
            authorName: r.user?.fullName || 'Khách hàng DatSanVN',
            rating: r.rating,
            content: r.content,
            createdAt: r.createdAt,
          })),
        }),
        buildBreadcrumbJsonLd([
          { name: 'Trang chủ', path: '/' },
          { name: 'Tìm sân', path: '/san' },
          { name: venue.name, path: `/san/${venue.slug}` },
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
      <VenueDetailView slug={slug} />
    </>
  )
}
