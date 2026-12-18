'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { MapPin, Search, ShoppingBag, Star } from 'lucide-react'
import { Badge, Button, EmptyState, Skeleton, getButtonClassName } from '@/components/ui'
import { apiFetch, ApiClientError } from '@/lib/api'
import { formatDateVi, formatTimeRange, formatVnd } from '@/lib/format'
import { VIETNAM_PROVINCES } from '@/lib/geo'
import type { VenueSummaryItem } from '@/types/booking'
import type { TeamMatchItem } from '@/types/match'
import type { ProductItem } from '@/types/shop'

const SPORT_LABELS: Record<string, string> = {
  FOOTBALL: 'Bóng đá',
  BADMINTON: 'Cầu lông',
  PICKLEBALL: 'Pickleball',
  TENNIS: 'Tennis',
  BASKETBALL: 'Bóng rổ',
  VOLLEYBALL: 'Bóng chuyền',
}

export function HomeQuickSearchBar() {
  const [province, setProvince] = useState('TP. Hồ Chí Minh')
  const [sportType, setSportType] = useState('FOOTBALL')

  const searchHref = `/san?province=${encodeURIComponent(province)}&sportType=${encodeURIComponent(sportType)}`

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-1 items-end gap-3 rounded-lg bg-surface p-3 text-primary md:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="home-province" className="text-label font-bold text-primary">
            Tỉnh / Thành phố
          </label>
          <select
            id="home-province"
            value={province}
            onChange={(e) => setProvince(e.target.value)}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            {VIETNAM_PROVINCES.map((p) => (
              <option key={p.slug} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="home-sport" className="text-label font-bold text-primary">
            Bộ môn
          </label>
          <select
            id="home-sport"
            value={sportType}
            onChange={(e) => setSportType(e.target.value)}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="FOOTBALL">Bóng đá</option>
            <option value="BADMINTON">Cầu lông</option>
            <option value="PICKLEBALL">Pickleball</option>
            <option value="TENNIS">Tennis</option>
            <option value="BASKETBALL">Bóng rổ</option>
            <option value="VOLLEYBALL">Bóng chuyền</option>
          </select>
        </div>

        <Link
          href={searchHref}
          className={getButtonClassName({ variant: 'booking', className: 'w-full' })}
        >
          <Search className="h-4 w-4" strokeWidth={1.75} />
          <span>Tìm sân ngay</span>
        </Link>
      </div>
      <p className="text-micro text-surface-muted">
        Giữ chỗ ca sân 10 phút, xác nhận vé QR tự động qua webhook VietQR.
      </p>
    </div>
  )
}

export function HomeLiveSections() {
  const venuesQuery = useQuery({
    queryKey: ['home', 'venues'],
    queryFn: async () => {
      const res = await apiFetch<VenueSummaryItem[]>('/booking-o2o/venues?page=1&limit=3')
      return res.data
    },
  })

  const matchesQuery = useQuery({
    queryKey: ['home', 'matches'],
    queryFn: async () => {
      const res = await apiFetch<TeamMatchItem[]>('/match-payment/team-matches?page=1&limit=3')
      return res.data
    },
  })

  const productsQuery = useQuery({
    queryKey: ['home', 'products'],
    queryFn: async () => {
      const res = await apiFetch<ProductItem[]>(
        '/marketplace/products?page=1&limit=4&isSellOnline=true',
      )
      return res.data
    },
  })

  return (
    <>
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-h2 font-bold text-primary">Cụm sân nổi bật</h2>
            <p className="text-micro text-secondary">
              Sân đạt chuẩn, giá niêm yết rõ ràng theo từng khung giờ.
            </p>
          </div>
          <Link href="/san" className="text-label font-bold text-booking hover:underline">
            Xem tất cả sân
          </Link>
        </div>

        {venuesQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-72 w-full" rounded="lg" />
            ))}
          </div>
        ) : venuesQuery.isError ? (
          <EmptyState
            title="Không thể tải danh sách cụm sân"
            description={
              venuesQuery.error instanceof ApiClientError
                ? venuesQuery.error.message
                : 'Vui lòng thử lại sau.'
            }
            action={
              <Button variant="booking" onClick={() => void venuesQuery.refetch()}>
                Thử lại
              </Button>
            }
          />
        ) : !venuesQuery.data || venuesQuery.data.length === 0 ? (
          <EmptyState
            title="Chưa có cụm sân đang hoạt động"
            description="Hệ thống đang cập nhật thêm cụm sân mới tại khu vực của bạn."
            action={
              <Link href="/san" className={getButtonClassName({ variant: 'booking' })}>
                Mở bản đồ sân
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {venuesQuery.data.map((venue) => {
              const coverUrl = venue.imageUrls[0] || '/images/venue-football.png'
              return (
                <Link
                  key={venue.id}
                  href={`/san/${venue.slug}`}
                  className="flex flex-col overflow-hidden rounded-lg bg-surface hover:bg-surface-subtle"
                >
                  <div className="relative aspect-[16/10] w-full bg-surface-muted">
                    <Image
                      src={coverUrl}
                      alt={venue.name}
                      fill
                      unoptimized={coverUrl.startsWith('http')}
                      sizes="(max-width: 768px) 100vw, 33vw"
                      className="object-cover"
                    />
                    <div className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-md bg-surface px-2 py-1 font-mono text-label font-bold tabular-nums text-primary">
                      <Star className="h-4 w-4 text-shop" strokeWidth={1.75} />
                      <span>{Number(venue.averageRating || 0).toFixed(1)}</span>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                    <div className="flex flex-col gap-1.5">
                      <h3 className="text-h2 font-bold text-primary">{venue.name}</h3>
                      <p className="flex items-center gap-1.5 text-micro text-secondary">
                        <MapPin className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                        <span>
                          {venue.district}, {venue.province}
                        </span>
                      </p>
                      {venue.amenities.length > 0 ? (
                        <p className="text-micro text-secondary">
                          {venue.amenities.slice(0, 3).join(' - ')}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2">
                      <span className="text-micro text-secondary">
                        {venue._count?.courts ?? 0} sân con
                      </span>
                      <span className="rounded-md bg-booking-soft px-3 py-1.5 text-label font-bold text-booking">
                        Đặt sân
                      </span>
                    </div>
                  </div>
                </Link>
              )
            })}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-h2 font-bold text-primary">Kèo đang tìm thành viên</h2>
            <p className="text-micro text-secondary">
              Tham gia theo suất, chia tiền sân minh bạch qua ví nội bộ hoặc VietQR.
            </p>
          </div>
          <Link href="/keo" className="text-label font-bold text-booking hover:underline">
            Xem bảng kèo
          </Link>
        </div>

        {matchesQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-48 w-full" rounded="lg" />
            ))}
          </div>
        ) : matchesQuery.isError ? (
          <EmptyState
            title="Không thể tải danh sách kèo"
            description={
              matchesQuery.error instanceof ApiClientError
                ? matchesQuery.error.message
                : 'Vui lòng thử lại sau.'
            }
            action={
              <Button variant="booking" onClick={() => void matchesQuery.refetch()}>
                Thử lại
              </Button>
            }
          />
        ) : !matchesQuery.data || matchesQuery.data.length === 0 ? (
          <EmptyState
            title="Chưa có kèo công khai nào"
            description="Bạn có thể tạo phòng ghép đội mới và gửi link mời bạn bè."
            action={
              <Link href="/keo" className={getButtonClassName({ variant: 'booking' })}>
                Tạo kèo mới
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {matchesQuery.data.map((match) => {
              const fillPercent = Math.min(
                100,
                Math.round((match.currentSlots / Math.max(1, match.targetSlots)) * 100),
              )
              return (
                <Link
                  key={match.id}
                  href={`/keo/${match.inviteCode}`}
                  className="flex flex-col justify-between gap-4 rounded-lg bg-surface p-6 hover:bg-surface-subtle"
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="success">
                        {SPORT_LABELS[match.sportType] ?? match.sportType}
                      </Badge>
                      <span className="font-mono text-label font-bold tabular-nums text-secondary">
                        {match.inviteCode}
                      </span>
                    </div>
                    <h3 className="text-h2 font-bold text-primary">{match.hostTeamName}</h3>
                    <p className="text-micro text-secondary">
                      {match.district}, {match.province}
                    </p>
                    <p className="font-mono text-label font-bold tabular-nums text-primary">
                      {formatDateVi(match.matchDate)} |{' '}
                      {formatTimeRange(match.preferredStartTime, match.preferredEndTime)}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2">
                    <span className="font-mono text-micro font-bold tabular-nums text-primary">
                      {match.currentSlots}/{match.targetSlots} suất đã tham gia
                    </span>
                    <div className="h-2 w-full overflow-hidden rounded-md bg-surface-muted">
                      <div className="h-full bg-booking" style={{ width: `${fillPercent}%` }} />
                    </div>
                  </div>
                </Link>
              )
            })}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-shop-soft text-shop">
              <ShoppingBag className="h-5 w-5" strokeWidth={1.75} />
            </span>
            <div>
              <h2 className="text-h2 font-bold text-primary">Sàn dụng cụ & Thuê đồ tại sân</h2>
              <p className="text-micro text-secondary">
                Mua giao tận nơi hoặc thuê theo ca chơi đi kèm lịch đặt sân.
              </p>
            </div>
          </div>
          <Link href="/shop" className="text-label font-bold text-shop hover:underline">
            Vào cửa hàng
          </Link>
        </div>

        {productsQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-80 w-full" rounded="lg" />
            ))}
          </div>
        ) : productsQuery.isError ? (
          <EmptyState
            title="Không thể tải sản phẩm"
            description={
              productsQuery.error instanceof ApiClientError
                ? productsQuery.error.message
                : 'Vui lòng thử lại sau.'
            }
            action={
              <Button variant="shop" onClick={() => void productsQuery.refetch()}>
                Thử lại
              </Button>
            }
          />
        ) : !productsQuery.data || productsQuery.data.length === 0 ? (
          <EmptyState
            title="Chưa có sản phẩm nổi bật"
            description="Các gian hàng đang cập nhật thêm dụng cụ thể thao."
            action={
              <Link href="/shop" className={getButtonClassName({ variant: 'shop' })}>
                Xem cửa hàng
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {productsQuery.data.map((product) => {
              const thumb = product.thumbnailUrl || '/images/product-racket.png'
              return (
                <Link
                  key={product.id}
                  href={`/shop/product/${product.slug}`}
                  className="flex flex-col overflow-hidden rounded-lg bg-surface hover:bg-surface-subtle"
                >
                  <div className="relative aspect-[4/3] w-full bg-surface-subtle">
                    <Image
                      src={thumb}
                      alt={product.name}
                      fill
                      unoptimized={thumb.startsWith('http')}
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                      className="object-cover"
                    />
                    <div className="absolute top-3 left-3">
                      <Badge variant="shop">
                        {product.businessType === 'RENTAL_ONLY'
                          ? 'Thuê tại sân'
                          : product.businessType === 'BOTH'
                            ? 'Mua & Thuê'
                            : 'Mua lẻ'}
                      </Badge>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-3 p-5">
                    <div className="flex flex-col gap-1">
                      <p className="text-micro font-bold text-secondary">{product.brandName}</p>
                      <h3 className="text-body-bold font-bold text-primary">{product.name}</h3>
                      <p className="text-micro text-secondary">{product.shop?.name ?? ''}</p>
                    </div>

                    <div className="flex items-end justify-between gap-2 pt-1">
                      <p className="font-mono text-h2 font-bold tabular-nums text-shop">
                        {formatVnd(product.salePrice)}
                      </p>
                      <span className="font-mono text-micro tabular-nums text-secondary">
                        Còn {product.onlineStockQty}
                      </span>
                    </div>
                  </div>
                </Link>
              )
            })}
          </div>
        )}
      </section>
    </>
  )
}
