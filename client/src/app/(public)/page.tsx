import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, ShieldCheck, Users } from 'lucide-react'
import { Badge, getButtonClassName } from '@/components/ui'
import {
  HomeLiveSections,
  HomeQuickSearchBar,
} from '@/features/booking-o2o/components/home-live-sections'
import { SPORT_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import { getServerApiBaseUrl } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { SITE_URL, toVietnameseSlug } from '@/lib/seo'
import type { SitemapFullResponse } from '@/types/analytics'
import type { CategoryItem } from '@/types/shop'

const API_BASE = getServerApiBaseUrl()

export const metadata: Metadata = {
  alternates: { canonical: SITE_URL },
}

async function fetchSeoHubLinks(): Promise<{
  landingPages: SitemapFullResponse['landingPages']
  categories: CategoryItem[]
}> {
  try {
    const [sitemapRes, catRes] = await Promise.all([
      fetch(`${API_BASE}/seo-analytics/articles/sitemap/full`, { next: { revalidate: 600 } }),
      fetch(`${API_BASE}/marketplace/categories?tree=true`, { next: { revalidate: 600 } }),
    ])
    const sitemapJson = sitemapRes.ok
      ? ((await sitemapRes.json()) as { data?: SitemapFullResponse })
      : null
    const catJson = catRes.ok ? ((await catRes.json()) as { data?: CategoryItem[] }) : null
    const landingPages = (sitemapJson?.data?.landingPages ?? [])
      .filter((lp) => lp.venueCount >= 2 || Boolean(lp.hasArticle))
      .sort((a, b) => b.venueCount - a.venueCount)
      .slice(0, 12)
    const categories = (catJson?.data ?? []).filter((c) => c.isVisible).slice(0, 10)
    return { landingPages, categories }
  } catch {
    return { landingPages: [], categories: [] }
  }
}

const SPORT_QUICK_LINKS = [
  { value: 'FOOTBALL', label: 'Bóng đá', note: 'Sân 5, 7, 11 người' },
  { value: 'BADMINTON', label: 'Cầu lông', note: 'Thảm PVC tiêu chuẩn' },
  { value: 'PICKLEBALL', label: 'Pickleball', note: 'Trong nhà & ngoài trời' },
  { value: 'TENNIS', label: 'Tennis', note: 'Sân cứng & mái che' },
  { value: 'BASKETBALL', label: 'Bóng rổ', note: 'Sàn gỗ & acrylic' },
  { value: 'VOLLEYBALL', label: 'Bóng chuyền', note: 'Trong nhà & bãi cát' },
] as const

export default async function HomePage() {
  const { landingPages, categories } = await fetchSeoHubLinks()
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-10 px-4 py-6 lg:py-8">
      <section className="overflow-hidden rounded-lg bg-primary text-on-brand">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="flex flex-col justify-between gap-6 p-6 lg:col-span-7 lg:p-8">
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-booking px-2.5 py-1 text-label font-bold text-on-brand">
                  Đặt sân O2O toàn quốc
                </span>
                <span className="rounded-md bg-shop px-2.5 py-1 text-label font-bold text-on-brand">
                  Sàn dụng cụ & Thuê đồ
                </span>
              </div>

              <h1 className="text-h2 font-bold leading-tight tracking-tight text-on-brand md:text-h1">
                Đặt sân thể thao theo bản đồ GPS và thuê dụng cụ ngay trong 1 chạm
              </h1>

              <p className="max-w-2xl text-body text-surface-muted">
                Tìm cụm sân gần bạn trong 34 tỉnh, thành, ghép kèo chia tiền tự động qua VietQR
                và chuẩn bị sẵn vợt, bóng, nước uống cho ca chơi.
              </p>
            </div>

            <HomeQuickSearchBar />

            <div className="grid grid-cols-3 gap-4 pt-2">
              <div>
                <p className="font-mono text-h2 font-bold tabular-nums text-on-brand">34</p>
                <p className="text-micro text-surface-muted">Tỉnh, thành phủ sóng</p>
              </div>
              <div>
                <p className="font-mono text-h2 font-bold tabular-nums text-on-brand">6 môn</p>
                <p className="text-micro text-surface-muted">Đặt sân & ghép kèo</p>
              </div>
              <div>
                <p className="font-mono text-h2 font-bold tabular-nums text-on-brand">24/7</p>
                <p className="text-micro text-surface-muted">Thanh toán VietQR</p>
              </div>
            </div>
          </div>

          <div className="relative min-h-[280px] lg:col-span-5 lg:min-h-full">
            <Image
              src="/images/hero-sports.png"
              alt="Cụm sân thể thao hiện đại trên DatSanVN"
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 42vw"
              className="object-cover"
            />
            <div className="absolute right-4 bottom-4 left-4 rounded-lg bg-surface p-4 text-primary shadow-lg">
              <div className="flex items-center justify-between gap-2">
                <Badge variant="success">Đặt lịch trực tuyến</Badge>
                <span className="font-mono text-label font-bold tabular-nums text-booking">
                  Từ {formatVnd('90000')}/h
                </span>
              </div>
              <p className="mt-2 text-body-bold font-bold text-primary">
                Giữ chỗ nhanh trong 10 phút
              </p>
              <p className="text-micro text-secondary">
                Nhận vé QR check-in ngay sau khi thanh toán thành công
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-h2 font-bold text-primary">Khám phá theo bộ môn</h2>
          <Link
            href="/san"
            className="inline-flex h-11 items-center gap-1 text-label font-bold text-booking hover:underline"
          >
            <span>Mở bản đồ sân</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {SPORT_QUICK_LINKS.map((sport) => (
            <Link
              key={sport.value}
              href={`/san?sportType=${sport.value}`}
              className="flex flex-col justify-between gap-2 rounded-lg bg-surface p-4 hover:bg-surface-subtle"
            >
              <p className="text-body-bold font-bold text-primary">{sport.label}</p>
              <p className="text-micro text-secondary">{sport.note}</p>
              <p className="text-label font-bold text-booking">Tìm sân</p>
            </Link>
          ))}
        </div>
      </section>

      <HomeLiveSections />

      {landingPages.length > 0 || categories.length > 0 ? (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {landingPages.length > 0 ? (
            <div className="flex flex-col gap-3 rounded-lg bg-surface p-6 lg:col-span-7">
              <div>
                <h2 className="text-h2 font-bold text-primary">Đặt sân phổ biến theo khu vực</h2>
                <p className="mt-1 text-micro text-secondary">
                  Truy cập nhanh bảng giá, lịch trống và ưu đãi giờ thấp điểm tại từng quận, huyện.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {landingPages.map((lp) => {
                  const href =
                    lp.canonicalPath ||
                    `/san/khu-vuc/${toVietnameseSlug(lp.district)}/${lp.sportType.toLowerCase()}`
                  return (
                    <Link
                      key={`${lp.province}-${lp.district}-${lp.sportType}`}
                      href={href}
                      className="inline-flex h-11 items-center gap-1.5 rounded-md bg-surface-subtle px-3 text-micro font-bold text-primary hover:bg-booking-soft hover:text-booking"
                    >
                      <span>
                        {SPORT_LABELS[lp.sportType] ?? lp.sportType} {lp.district}
                      </span>
                      <span className="font-mono text-secondary tabular-nums">({lp.venueCount})</span>
                    </Link>
                  )
                })}
              </div>
            </div>
          ) : null}

          {categories.length > 0 ? (
            <div className="flex flex-col gap-3 rounded-lg bg-surface p-6 lg:col-span-5">
              <div>
                <h2 className="text-h2 font-bold text-primary">Danh mục dụng cụ thể thao</h2>
                <p className="mt-1 text-micro text-secondary">
                  Khám phá sản phẩm chính hãng theo từng nhóm môn thi đấu.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {categories.map((cat) => (
                  <Link
                    key={cat.id}
                    href={`/shop/${cat.slug}`}
                    className="inline-flex h-11 items-center rounded-md bg-surface-subtle px-3 text-micro font-bold text-primary hover:bg-shop-soft hover:text-shop"
                  >
                    {cat.name}
                  </Link>
                ))}
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="grid grid-cols-1 items-center gap-6 rounded-lg bg-surface p-6 md:grid-cols-12 lg:p-8">
        <div className="flex flex-col gap-2 md:col-span-8">
          <div className="flex items-center gap-2 text-booking">
            <ShieldCheck className="h-5 w-5" strokeWidth={1.75} />
            <span className="text-label font-bold">Dành cho Chủ sân & Cửa hàng thể thao</span>
          </div>
          <h2 className="text-h2 font-bold text-primary">
            Quản lý lịch sân chống trùng ca, check-in QR và bán đồ phụ trợ ngay trên DatSanVN
          </h2>
          <p className="text-body text-secondary">
            Đồng bộ lịch đặt sân theo thời gian thực, nhận thanh toán VietQR tự động và theo dõi
            doanh thu minh bạch.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 md:col-span-4 md:justify-end">
          <Link href="/partner/dashboard" className={getButtonClassName({ variant: 'booking' })}>
            <Users className="h-4 w-4" strokeWidth={1.75} />
            <span>Mở cổng Đối tác</span>
          </Link>
        </div>
      </section>
    </main>
  )
}
