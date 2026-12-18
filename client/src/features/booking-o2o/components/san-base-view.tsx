'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { Clock, List, LocateFixed, Map as MapIcon, MapPin, Phone, Search, Star } from 'lucide-react'
import {
  Badge,
  Button,
  Chip,
  EmptyState,
  Pagination,
  Skeleton,
  getButtonClassName,
} from '@/components/ui'
import { apiFetch, ApiClientError } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatTimeShort } from '@/lib/format'
import { VIETNAM_PROVINCES } from '@/lib/geo'
import { trackEvent } from '@/lib/tracking'
import { useToast } from '@/providers/toast-provider'
import type { VenueSummaryItem } from '@/types/booking'

const SPORT_CHIPS = [
  { value: 'ALL', label: 'Tất cả môn' },
  { value: 'FOOTBALL', label: 'Bóng đá' },
  { value: 'BADMINTON', label: 'Cầu lông' },
  { value: 'PICKLEBALL', label: 'Pickleball' },
  { value: 'TENNIS', label: 'Tennis' },
  { value: 'BASKETBALL', label: 'Bóng rổ' },
  { value: 'VOLLEYBALL', label: 'Bóng chuyền' },
] as const

export function SanBaseView() {
  const searchParams = useSearchParams()
  const { showToast } = useToast()

  const [selectedSport, setSelectedSport] = useState<string>(
    () => searchParams.get('sportType') || 'ALL',
  )
  const [province, setProvince] = useState<string>(
    () => searchParams.get('province') || 'ALL',
  )
  const [keyword, setKeyword] = useState<string>(() => searchParams.get('search') || '')
  const [radiusMeters, setRadiusMeters] = useState<string>('5000')
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [page, setPage] = useState<number>(1)
  const [selectedVenueId, setSelectedVenueId] = useState<number | null>(null)
  const [mobileMode, setMobileMode] = useState<'list' | 'map'>('list')

  const venuesQuery = useQuery({
    queryKey: ['venues', 'search', page, selectedSport, province, keyword, coords, radiusMeters],
    queryFn: async () => {
      const params = new URLSearchParams()
      params.set('page', String(page))
      params.set('limit', '10')
      if (selectedSport !== 'ALL') params.set('sportType', selectedSport)
      if (province !== 'ALL') params.set('province', province)
      if (keyword.trim()) params.set('search', keyword.trim())
      if (coords) {
        params.set('lat', String(coords.lat))
        params.set('lng', String(coords.lng))
        params.set('radiusMeters', radiusMeters)
      }
      return apiFetch<VenueSummaryItem[]>(`/booking-o2o/venues?${params.toString()}`)
    },
  })

  const handleFindNearby = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showToast('Trình duyệt không hỗ trợ định vị GPS', 'error')
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        setCoords(nextCoords)
        setPage(1)
        void trackEvent({
          eventType: 'SEARCH_VENUE',
          pageUrl: '/san',
          userLatitude: nextCoords.lat,
          userLongitude: nextCoords.lng,
        })
        showToast('Đã cập nhật vị trí GPS của bạn', 'success')
      },
      () => {
        showToast('Không thể truy cập GPS, vui lòng cấp quyền vị trí hoặc lọc theo tỉnh', 'neutral')
      },
      { enableHighAccuracy: true, timeout: 8000 },
    )
  }

  const venues = venuesQuery.data?.data ?? []
  const meta = venuesQuery.data?.meta
  const activeVenue = venues.find((v) => v.id === selectedVenueId) ?? venues[0] ?? null

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-secondary"
              strokeWidth={1.75}
            />
            <input
              type="text"
              value={keyword}
              onChange={(e) => {
                setKeyword(e.target.value)
                setPage(1)
              }}
              aria-label="Tìm tên cụm sân hoặc quận, huyện"
              placeholder="Tìm tên cụm sân, quận, huyện..."
              className="h-11 w-full rounded-md border border-outline bg-surface pr-3 pl-9 text-body text-primary placeholder:text-secondary"
            />
          </div>

          <select
            aria-label="Chọn tỉnh, thành phố"
            value={province}
            onChange={(e) => {
              setProvince(e.target.value)
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary md:col-span-3"
          >
            <option value="ALL">Tất cả tỉnh, thành</option>
            {VIETNAM_PROVINCES.map((p) => (
              <option key={p.slug} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Chọn bán kính tìm kiếm"
            value={radiusMeters}
            onChange={(e) => {
              setRadiusMeters(e.target.value)
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary md:col-span-2"
          >
            <option value="2000">Bán kính 2 km</option>
            <option value="5000">Bán kính 5 km</option>
            <option value="10000">Bán kính 10 km</option>
            <option value="30000">Bán kính 30 km</option>
          </select>

          <Button
            variant="booking"
            onClick={handleFindNearby}
            className="md:col-span-2"
            leftIcon={<LocateFixed className="h-4 w-4" strokeWidth={1.75} />}
          >
            Gần tôi
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {SPORT_CHIPS.map((sport) => (
              <Chip
                key={sport.value}
                selected={selectedSport === sport.value}
                onClick={() => {
                  setSelectedSport(sport.value)
                  setPage(1)
                }}
              >
                {sport.label}
              </Chip>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <span className="font-mono text-label font-bold tabular-nums text-secondary">
              {meta?.totalItems ?? venues.length} cụm sân
            </span>
            <div className="flex gap-2 lg:hidden">
              <Button
                variant={mobileMode === 'list' ? 'booking' : 'secondary'}
                onClick={() => setMobileMode('list')}
                leftIcon={<List className="h-4 w-4" strokeWidth={1.75} />}
              >
                Danh sách
              </Button>
              <Button
                variant={mobileMode === 'map' ? 'booking' : 'secondary'}
                onClick={() => setMobileMode('map')}
                leftIcon={<MapIcon className="h-4 w-4" strokeWidth={1.75} />}
              >
                Chi tiết
              </Button>
            </div>
          </div>
        </div>
      </section>

      {venuesQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[5fr_7fr]">
          <div className="flex flex-col gap-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-32 w-full" rounded="lg" />
            ))}
          </div>
          <Skeleton className="h-[520px] w-full" rounded="lg" />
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
      ) : venues.length === 0 ? (
        <EmptyState
          title="Không tìm thấy cụm sân phù hợp"
          description="Thử thay đổi bộ môn, tỉnh/thành hoặc đặt lại bộ lọc tìm kiếm."
          action={
            <Button
              variant="booking"
              onClick={() => {
                setSelectedSport('ALL')
                setProvince('ALL')
                setKeyword('')
                setCoords(null)
                setPage(1)
              }}
            >
              Đặt lại bộ lọc
            </Button>
          }
        />
      ) : (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-[5fr_7fr]">
          <div
            className={cn(
              'flex flex-col gap-3',
              mobileMode === 'map' ? 'hidden lg:flex' : 'flex',
            )}
          >
            {venues.map((venue) => {
              const isSelected = venue.id === activeVenue?.id
              const coverUrl = venue.imageUrls[0] || '/images/venue-football.png'
              return (
                <button
                  key={venue.id}
                  type="button"
                  onClick={() => setSelectedVenueId(venue.id)}
                  className={cn(
                    'flex w-full cursor-pointer gap-4 rounded-lg p-4 text-left',
                    isSelected
                      ? 'bg-booking-soft'
                      : 'bg-surface hover:bg-surface-subtle',
                  )}
                >
                  <div className="relative h-24 w-28 shrink-0 overflow-hidden rounded-md bg-surface-muted">
                    <Image
                      src={coverUrl}
                      alt={venue.name}
                      fill
                      unoptimized={coverUrl.startsWith('http')}
                      sizes="112px"
                      className="object-cover"
                    />
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="success">
                          {venue._count?.courts ?? 0} sân con
                        </Badge>
                        <span className="inline-flex items-center gap-1 font-mono text-micro font-bold tabular-nums text-primary">
                          <Star className="h-4 w-4 text-shop" strokeWidth={1.75} />
                          {Number(venue.averageRating || 0).toFixed(1)}
                        </span>
                      </div>
                      <h2 className="mt-1 truncate text-body-bold font-bold text-primary">
                        {venue.name}
                      </h2>
                      <p className="flex items-center gap-1 text-micro text-secondary">
                        <MapPin className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                        <span className="truncate">
                          {venue.district}, {venue.province}
                          {venue.distanceKm !== undefined ? ` (${venue.distanceKm} km)` : ''}
                        </span>
                      </p>
                    </div>
                  </div>
                </button>
              )
            })}

            {meta ? (
              <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
            ) : null}
          </div>

          {activeVenue ? (
            <div
              className={cn(
                'flex flex-col justify-between gap-6 rounded-lg bg-surface p-6 lg:sticky lg:top-20 lg:h-fit',
                mobileMode === 'list' ? 'hidden lg:flex' : 'flex',
              )}
            >
              <div className="flex flex-col gap-4">
                <div className="relative aspect-[16/9] w-full overflow-hidden rounded-lg bg-surface-muted">
                  <Image
                    src={activeVenue.imageUrls[0] || '/images/venue-football.png'}
                    alt={activeVenue.name}
                    fill
                    unoptimized={(activeVenue.imageUrls[0] || '').startsWith('http')}
                    sizes="(max-width: 1024px) 100vw, 55vw"
                    className="object-cover"
                  />
                </div>

                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-h2 font-bold text-primary">{activeVenue.name}</h2>
                    <p className="mt-1 flex items-center gap-1.5 text-micro text-secondary">
                      <MapPin className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                      <span>{activeVenue.fullAddress}</span>
                    </p>
                  </div>
                  <Badge variant="success">
                    {Number(activeVenue.averageRating || 0).toFixed(1)} ({activeVenue.reviewCount}{' '}
                    đánh giá)
                  </Badge>
                </div>

                <div className="grid grid-cols-1 gap-3 rounded-lg bg-surface-subtle p-4 sm:grid-cols-2">
                  <div className="flex items-center gap-2 text-micro text-primary">
                    <Clock className="h-4 w-4 text-booking" strokeWidth={1.75} />
                    <span>
                      Giờ mở cửa:{' '}
                      <span className="font-mono font-bold tabular-nums">
                        {formatTimeShort(activeVenue.openTime)} -{' '}
                        {formatTimeShort(activeVenue.closeTime)}
                      </span>
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-micro text-primary">
                    <Phone className="h-4 w-4 text-booking" strokeWidth={1.75} />
                    <span className="font-mono font-bold tabular-nums">
                      {activeVenue.phoneNumber}
                    </span>
                  </div>
                </div>

                <p className="text-body text-secondary">{activeVenue.description}</p>

                {activeVenue.amenities.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {activeVenue.amenities.map((item) => (
                      <Badge key={item} variant="neutral">
                        {item}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <span className="font-mono text-micro tabular-nums text-secondary">
                  GPS: {activeVenue.latitude}, {activeVenue.longitude}
                </span>
                <Link
                  href={`/san/${activeVenue.slug}`}
                  className={getButtonClassName({ variant: 'booking', size: 'cta' })}
                >
                  Xem lịch trống & Đặt sân
                </Link>
              </div>
            </div>
          ) : null}
        </section>
      )}
    </main>
  )
}
