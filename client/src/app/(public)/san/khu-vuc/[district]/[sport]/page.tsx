import { cache } from 'react'
import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { MapPin, Star, Ticket } from 'lucide-react'
import {
  Badge,
  PageHeaderCard,
  SectionCard,
  getButtonClassName,
} from '@/components/ui'
import { getServerApiBaseUrl } from '@/lib/api'
import { formatDateVi, formatTimeShort, formatVnd } from '@/lib/format'
import { findProvinceBySlug } from '@/lib/geo'
import {
  buildBreadcrumbJsonLd,
  DISTRICT_SLUG_MAP,
  serializeJsonLd,
  SITE_URL,
  toVietnameseSlug,
} from '@/lib/seo'
import { SPORT_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import { CopyCodeButton } from '@/features/engage-promo/components/copy-code-button'
import type { SeoLandingResponse, SitemapFullResponse } from '@/types/analytics'
import type { SportType } from '@/types/booking'

const API_BASE = getServerApiBaseUrl()

const fetchSitemapDistrictMap = cache(async (): Promise<Record<string, string>> => {
  try {
    const res = await fetch(`${API_BASE}/seo-analytics/articles/sitemap/full`, {
      next: { revalidate: 600 },
    })
    if (!res.ok) return {}
    const json = (await res.json()) as { data?: SitemapFullResponse }
    const map: Record<string, string> = {}
    for (const lp of json.data?.landingPages ?? []) {
      const slug = toVietnameseSlug(lp.district)
      if (slug && !map[slug]) {
        map[slug] = lp.district
      }
    }
    return map
  } catch {
    return {}
  }
})

async function resolveLocationSegment(rawSlug: string): Promise<{
  label: string
  province?: string
  districtSearch?: string
}> {
  const normalized = decodeURIComponent(rawSlug).trim().toLowerCase()
  const province = findProvinceBySlug(normalized)
  if (province) {
    return { label: province.name, province: province.name }
  }
  const mappedDistrict = DISTRICT_SLUG_MAP[normalized]
  if (mappedDistrict) {
    return { label: mappedDistrict, districtSearch: mappedDistrict }
  }
  const dynamicMap = await fetchSitemapDistrictMap()
  if (dynamicMap[normalized]) {
    return { label: dynamicMap[normalized], districtSearch: dynamicMap[normalized] }
  }
  const fallback = decodeURIComponent(rawSlug).replace(/-/g, ' ')
  return { label: fallback, districtSearch: fallback }
}

const fetchSeoLanding = cache(
  async (
    districtSlug: string,
    sportSlug: string,
  ): Promise<SeoLandingResponse | null> => {
    const location = await resolveLocationSegment(districtSlug)
    const sportKey = sportSlug.toUpperCase() as SportType
    const qs = new URLSearchParams({
      ...(location.province ? { province: location.province } : {}),
      ...(location.districtSearch ? { district: location.districtSearch } : {}),
      ...(SPORT_LABELS[sportKey] ? { sportType: sportKey } : {}),
      limit: '12',
    })
    try {
      const res = await fetch(
        `${API_BASE}/seo-analytics/articles/landing?${qs.toString()}`,
        { next: { revalidate: 300 } },
      )
      if (!res.ok) return null
      const json = (await res.json()) as { data?: SeoLandingResponse }
      return json.data ?? null
    } catch {
      return null
    }
  },
)

export async function generateMetadata({
  params,
}: {
  params: Promise<{ district: string; sport: string }>
}): Promise<Metadata> {
  const { district, sport } = await params
  const location = await resolveLocationSegment(district)
  const sportKey = sport.toUpperCase() as SportType
  const isValidSport = Boolean(SPORT_LABELS[sportKey])
  const sportLabel = SPORT_LABELS[sportKey] || sport
  const landing = isValidSport ? await fetchSeoLanding(district, sport) : null
  const venueCount = landing?.summary.totalVenues ?? landing?.venues.length ?? 0
  const hasArticle = (landing?.articles.length ?? 0) > 0
  const shouldIndex = isValidSport && (venueCount >= 2 || hasArticle)

  const title =
    landing?.seo.metaTitle || `Đặt sân ${sportLabel} tại ${location.label}`
  const description =
    landing?.seo.metaDescription ||
    `Tìm và đặt sân ${sportLabel} tại ${location.label}, xem lịch trống realtime và giữ chỗ 10 phút qua VietQR.`
  const normalizedCanonicalPath =
    landing?.seo.canonicalPath ||
    `/san/khu-vuc/${toVietnameseSlug(location.label)}/${sport.toLowerCase()}`
  const canonical = `${SITE_URL}${normalizedCanonicalPath}`

  return {
    title,
    description,
    robots: shouldIndex
      ? { index: true, follow: true }
      : { index: false, follow: true },
    alternates: { canonical },
    openGraph: {
      type: 'website',
      locale: 'vi_VN',
      url: canonical,
      title,
      description,
    },
    twitter: { card: 'summary_large_image', title, description },
  }
}

export default async function LocalSeoVenuePage({
  params,
}: {
  params: Promise<{ district: string; sport: string }>
}) {
  const { district, sport } = await params
  const location = await resolveLocationSegment(district)
  const districtName = location.label
  const sportKey = sport.toUpperCase() as SportType
  if (!SPORT_LABELS[sportKey]) {
    notFound()
  }
  const sportLabel = SPORT_LABELS[sportKey]

  const landing = await fetchSeoLanding(district, sport)
  const venues = landing?.venues ?? []
  const articles = landing?.articles ?? []
  const offPeakVouchers = landing?.offPeakVouchers ?? []
  const lowestPrice = landing?.summary.lowestPricePerHour ?? null

  const mapHref = location.province
    ? `/san?province=${encodeURIComponent(location.province)}${SPORT_LABELS[sportKey] ? `&sportType=${sportKey}` : ''}`
    : `/san?district=${encodeURIComponent(districtName)}${SPORT_LABELS[sportKey] ? `&sportType=${sportKey}` : ''}`

  const canonicalPath =
    landing?.seo.canonicalPath ||
    `/san/khu-vuc/${toVietnameseSlug(districtName)}/${sport.toLowerCase()}`
  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: 'Trang chủ', path: '/' },
    { name: 'Tìm sân', path: '/san' },
    {
      name: `${sportLabel} tại ${districtName}`,
      path: canonicalPath,
    },
  ])

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbLd) }}
      />

      <PageHeaderCard
        headingSize="h1"
        title={`Sân ${sportLabel} tại ${districtName}`}
        description={
          lowestPrice
            ? `Hiện có ${landing?.summary.totalVenues ?? venues.length} cụm sân đang mở đặt lịch từ ${formatVnd(lowestPrice)}/giờ.`
            : `Danh sách cụm sân ${sportLabel} đang mở đặt lịch tại khu vực ${districtName}.`
        }
        badge={<Badge variant="success">{sportLabel}</Badge>}
        actions={
          <Link
            href={mapHref}
            className={getButtonClassName({ variant: 'booking', size: 'cta' })}
          >
            Mở bản đồ tìm sân
          </Link>
        }
      />

      {venues.length === 0 ? (
        <SectionCard>
          <p className="text-center text-micro text-secondary">
            Chưa có cụm sân {sportLabel} nào được ghi nhận tại {districtName}.
          </p>
        </SectionCard>
      ) : (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {venues.map((v) => {
            const cover = v.imageUrls[0] || '/images/venue-football.png'
            return (
              <Link
                key={v.id}
                href={`/san/${v.slug}`}
                className="flex flex-col overflow-hidden rounded-lg bg-surface hover:bg-surface-subtle"
              >
                <div className="relative aspect-[16/10] w-full bg-surface-muted">
                  <Image
                    src={cover}
                    alt={v.name}
                    fill
                    unoptimized={cover.startsWith('http')}
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    className="object-cover"
                  />
                  <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-md bg-surface px-2 py-1 font-mono text-label font-bold tabular-nums text-primary">
                    <Star className="h-4 w-4 text-shop" strokeWidth={1.75} />
                    {Number(v.averageRating || 0).toFixed(1)}
                  </span>
                </div>
                <div className="flex flex-1 flex-col justify-between gap-3 p-5">
                  <div>
                    <h2 className="text-body-bold font-bold text-primary">
                      {v.name}
                    </h2>
                    <p className="mt-1 flex items-start gap-1.5 text-micro text-secondary">
                      <MapPin
                        className="mt-0.5 h-4 w-4 shrink-0 text-booking"
                        strokeWidth={1.75}
                      />
                      <span className="line-clamp-2">{v.fullAddress}</span>
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1 font-mono text-micro font-bold tabular-nums">
                    <span className="text-secondary">{v.courtCount} sân con</span>
                    <span className="text-booking">
                      {v.minPricePerHour
                        ? `Từ ${formatVnd(v.minPricePerHour)}/giờ`
                        : 'Xem lịch trống'}
                    </span>
                  </div>
                </div>
              </Link>
            )
          })}
        </section>
      )}

      {offPeakVouchers.length > 0 ? (
        <SectionCard
          title="Ưu đãi giờ thấp điểm & Mã giảm giá đặt sân"
          description="Sao chép mã và áp dụng trực tiếp khi chọn khung giờ trên trang chi tiết sân."
          actions={
            <Badge
              variant="success"
              icon={<Ticket className="h-3.5 w-3.5" strokeWidth={1.75} />}
            >
              Đang áp dụng
            </Badge>
          }
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {offPeakVouchers.map((voucher) => {
              const discountLabel =
                voucher.discountType === 'PERCENTAGE'
                  ? `Giảm ${voucher.discountValue}%`
                  : `Giảm ${formatVnd(voucher.discountValue)}`
              return (
                <div
                  key={voucher.id}
                  className="flex flex-col justify-between gap-3 rounded-lg bg-surface-subtle p-4"
                >
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Badge
                        variant={
                          voucher.voucherCategory === 'OFF_PEAK'
                            ? 'success'
                            : 'neutral'
                        }
                      >
                        {voucher.voucherCategory === 'OFF_PEAK'
                          ? 'Giờ thấp điểm'
                          : 'Ưu đãi đặt sân'}
                      </Badge>
                      <span className="font-mono text-micro tabular-nums text-secondary">
                        HSD: {formatDateVi(voucher.endDate)}
                      </span>
                    </div>
                    <p className="font-mono text-h2 font-bold tabular-nums text-booking">
                      {discountLabel}
                    </p>
                    <p className="text-micro text-secondary">
                      Đơn tối thiểu {formatVnd(voucher.minOrderValue)}
                      {voucher.applicableStartTime && voucher.applicableEndTime
                        ? ` | Khung giờ ${formatTimeShort(voucher.applicableStartTime)} - ${formatTimeShort(voucher.applicableEndTime)}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-md bg-surface p-2.5">
                    <span className="font-mono text-body-bold font-bold tabular-nums text-primary">
                      {voucher.code}
                    </span>
                    <CopyCodeButton code={voucher.code} />
                  </div>
                </div>
              )
            })}
          </div>
        </SectionCard>
      ) : null}

      {articles.length > 0 ? (
        <SectionCard
          title={`Cẩm nang ${sportLabel} khu vực ${districtName}`}
          description="Kinh nghiệm chọn sân, giờ vàng và dụng cụ thi đấu thực tế."
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {articles.map((art) => {
              const thumb = art.thumbnailUrl || '/images/hero-sports.png'
              return (
                <Link
                  key={art.id}
                  href={`/blog/${art.slug}`}
                  className="flex flex-col justify-between gap-3 rounded-lg bg-surface-subtle p-4 hover:bg-surface-muted"
                >
                  <div className="flex flex-col gap-2">
                    <div className="relative aspect-[16/9] w-full overflow-hidden rounded-md bg-surface-muted">
                      <Image
                        src={thumb}
                        alt={art.title}
                        fill
                        unoptimized={thumb.startsWith('http')}
                        sizes="(max-width: 768px) 100vw, 33vw"
                        className="object-cover"
                      />
                    </div>
                    <h3 className="line-clamp-2 text-body-bold font-bold text-primary">
                      {art.title}
                    </h3>
                  </div>
                  <p className="font-mono text-micro tabular-nums text-secondary">
                    {art.publishedAt ? formatDateVi(art.publishedAt) : ''} |{' '}
                    {art.viewCount} lượt xem
                  </p>
                </Link>
              )
            })}
          </div>
        </SectionCard>
      ) : null}
    </main>
  )
}
