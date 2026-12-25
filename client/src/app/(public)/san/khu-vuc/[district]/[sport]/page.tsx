import type { Metadata } from 'next'
import Link from 'next/link'
import { Badge, getButtonClassName } from '@/components/ui'
import { getServerApiBaseUrl } from '@/lib/api'
import { findProvinceBySlug } from '@/lib/geo'
import { buildBreadcrumbJsonLd, serializeJsonLd, SITE_URL } from '@/lib/seo'
import { SPORT_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import type { SportType, VenueSummaryItem } from '@/types/booking'

const API_BASE = getServerApiBaseUrl()

const DISTRICT_SLUG_MAP: Readonly<Record<string, string>> = {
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
  'go-vap': 'Quận Gò Vấp',
  'phu-nhuan': 'Quận Phú Nhuận',
  'tan-binh': 'Quận Tân Bình',
  'tan-phu': 'Quận Tân Phú',
  'binh-tan': 'Quận Bình Tân',
  'thu-duc': 'TP. Thủ Đức',
  'tp-thu-duc': 'TP. Thủ Đức',
  'binh-chanh': 'Huyện Bình Chánh',
  'nha-be': 'Huyện Nhà Bè',
  'hoc-mon': 'Huyện Hóc Môn',
  'cu-chi': 'Huyện Củ Chi',
  'ba-dinh': 'Quận Ba Đình',
  'hoan-kiem': 'Quận Hoàn Kiếm',
  'hai-ba-trung': 'Quận Hai Bà Trưng',
  'dong-da': 'Quận Đống Đa',
  'tay-ho': 'Quận Tây Hồ',
  'cau-giay': 'Quận Cầu Giấy',
  'thanh-xuan': 'Quận Thanh Xuân',
  'hoang-mai': 'Quận Hoàng Mai',
  'long-bien': 'Quận Long Biên',
  'nam-tu-liem': 'Quận Nam Từ Liêm',
  'bac-tu-liem': 'Quận Bắc Từ Liêm',
  'ha-dong': 'Quận Hà Đông',
  'gia-lam': 'Huyện Gia Lâm',
  'hai-chau': 'Quận Hải Châu',
  'thanh-khe': 'Quận Thanh Khê',
  'son-tra': 'Quận Sơn Trà',
  'ngu-hanh-son': 'Quận Ngũ Hành Sơn',
  'lien-chieu': 'Quận Liên Chiểu',
  'cam-le': 'Quận Cẩm Lệ',
}

function resolveLocationSegment(rawSlug: string): {
  label: string
  province?: string
  districtSearch?: string
} {
  const normalized = decodeURIComponent(rawSlug).trim().toLowerCase()
  const province = findProvinceBySlug(normalized)
  if (province) {
    return { label: province.name, province: province.name }
  }
  const mappedDistrict = DISTRICT_SLUG_MAP[normalized]
  if (mappedDistrict) {
    return { label: mappedDistrict, districtSearch: mappedDistrict }
  }
  const fallback = decodeURIComponent(rawSlug).replace(/-/g, ' ')
  return { label: fallback, districtSearch: fallback }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ district: string; sport: string }>
}): Promise<Metadata> {
  const { district, sport } = await params
  const location = resolveLocationSegment(district)
  const sportKey = sport.toUpperCase() as SportType
  const sportLabel = SPORT_LABELS[sportKey] || sport
  const title = `Đặt sân ${sportLabel} tại ${location.label}`
  const description = `Tìm và đặt sân ${sportLabel} tại ${location.label}, xem lịch trống realtime và giữ chỗ 10 phút qua VietQR.`
  const canonical = `${SITE_URL}/san/khu-vuc/${district}/${sport}`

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
  const location = resolveLocationSegment(district)
  const districtName = location.label
  const sportKey = sport.toUpperCase() as SportType
  const sportLabel = SPORT_LABELS[sportKey] || sport

  let venues: VenueSummaryItem[] = []
  try {
    const qs = new URLSearchParams({
      ...(location.province ? { province: location.province } : {}),
      ...(location.districtSearch ? { district: location.districtSearch } : {}),
      ...(SPORT_LABELS[sportKey] ? { sportType: sportKey } : {}),
      limit: '12',
    })
    const res = await fetch(`${API_BASE}/booking-o2o/venues?${qs.toString()}`, {
      next: { revalidate: 300 },
    })
    if (res.ok) {
      const json = (await res.json()) as { data?: VenueSummaryItem[] }
      venues = json.data ?? []
    }
  } catch {
    venues = []
  }

  const mapHref = location.province
    ? `/san?province=${encodeURIComponent(location.province)}${SPORT_LABELS[sportKey] ? `&sportType=${sportKey}` : ''}`
    : `/san?search=${encodeURIComponent(districtName)}${SPORT_LABELS[sportKey] ? `&sportType=${sportKey}` : ''}`

  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: 'Trang chủ', path: '/' },
    { name: 'Tìm sân', path: '/san' },
    {
      name: `${sportLabel} tại ${districtName}`,
      path: `/san/khu-vuc/${district}/${sport}`,
    },
  ])

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbLd) }}
      />
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div>
          <Badge variant="success">{sportLabel}</Badge>
          <h1 className="mt-2 text-h1 font-bold text-primary">
            Sân {sportLabel} tại {districtName}
          </h1>
          <p className="mt-1 text-micro text-secondary">
            Danh sách cụm sân {sportLabel} đang mở đặt lịch tại khu vực {districtName}.
          </p>
        </div>

        <Link
          href={mapHref}
          className={getButtonClassName({ variant: 'booking', size: 'cta' })}
        >
          Mở bản đồ tìm sân
        </Link>
      </section>

      {venues.length === 0 ? (
        <section className="rounded-lg bg-surface p-6 text-center text-micro text-secondary">
          Chưa có cụm sân {sportLabel} nào được ghi nhận tại {districtName}.
        </section>
      ) : (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {venues.map((v) => (
            <Link
              key={v.id}
              href={`/san/${v.slug}`}
              className="flex flex-col justify-between gap-3 rounded-lg bg-surface p-5 hover:bg-surface-subtle"
            >
              <div>
                <h2 className="text-body-bold font-bold text-primary">{v.name}</h2>
                <p className="mt-1 text-micro text-secondary">{v.fullAddress}</p>
              </div>
              <span className="font-mono text-micro font-bold tabular-nums text-booking">
                {v._count?.courts ?? 0} sân con | {Number(v.averageRating || 0).toFixed(1)} sao
              </span>
            </Link>
          ))}
        </section>
      )}
    </main>
  )
}
