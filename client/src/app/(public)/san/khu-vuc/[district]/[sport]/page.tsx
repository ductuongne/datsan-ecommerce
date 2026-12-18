import type { Metadata } from 'next'
import Link from 'next/link'
import { Badge, getButtonClassName } from '@/components/ui'
import { SITE_URL } from '@/lib/seo'
import { SPORT_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import type { SportType, VenueSummaryItem } from '@/types/booking'

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1').replace(
  /\/$/,
  '',
)

function decodeSegment(value: string): string {
  return decodeURIComponent(value).replace(/-/g, ' ')
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ district: string; sport: string }>
}): Promise<Metadata> {
  const { district, sport } = await params
  const districtName = decodeSegment(district)
  const sportKey = sport.toUpperCase() as SportType
  const sportLabel = SPORT_LABELS[sportKey] || sport

  return {
    title: `Đặt sân ${sportLabel} tại ${districtName} | DatSanVN`,
    description: `Tìm và đặt sân ${sportLabel} tại ${districtName}, xem lịch trống realtime và giữ chỗ 10 phút qua VietQR.`,
    alternates: {
      canonical: `${SITE_URL}/san/khu-vuc/${district}/${sport}`,
    },
  }
}

export default async function LocalSeoVenuePage({
  params,
}: {
  params: Promise<{ district: string; sport: string }>
}) {
  const { district, sport } = await params
  const districtName = decodeSegment(district)
  const sportKey = sport.toUpperCase() as SportType
  const sportLabel = SPORT_LABELS[sportKey] || sport

  let venues: VenueSummaryItem[] = []
  try {
    const qs = new URLSearchParams({
      search: districtName,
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

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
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
          href={`/san?search=${encodeURIComponent(districtName)}`}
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
