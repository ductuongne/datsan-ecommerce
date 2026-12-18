'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { List, LocateFixed, Map as MapIcon, MapPin, Search, Star, X } from 'lucide-react'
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
import { findProvinceByName, VIETNAM_DEFAULT_CENTER, VIETNAM_PROVINCES } from '@/lib/geo'
import { trackEvent } from '@/lib/tracking'
import { useToast } from '@/providers/toast-provider'
import type { VenueSummaryItem } from '@/types/booking'

const VenueMap = dynamic(
  () => import('./venue-map').then((m) => m.VenueMap),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[520px] w-full" rounded="lg" />,
  },
)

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
    const applyCoords = (nextCoords: { lat: number; lng: number }, message: string) => {
      setCoords(nextCoords)
      setPage(1)
      void trackEvent({
        eventType: 'SEARCH_VENUE',
        pageUrl: '/san',
        userLatitude: nextCoords.lat,
        userLongitude: nextCoords.lng,
      })
      showToast(message, 'success')
    }

    const fallbackToProvince = () => {
      const matchedProvince = province !== 'ALL' ? findProvinceByName(province) : undefined
      const fallbackCoords = matchedProvince
        ? { lat: matchedProvince.lat, lng: matchedProvince.lng }
        : { lat: VIETNAM_DEFAULT_CENTER.lat, lng: VIETNAM_DEFAULT_CENTER.lng }
      setCoords(fallbackCoords)
      setPage(1)
      showToast(
        matchedProvince
          ? `Không truy cập được GPS, chuyển về tâm ${matchedProvince.name}`
          : 'Không truy cập được GPS, vui lòng chọn tỉnh hoặc kéo bản đồ',
        'neutral',
      )
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      fallbackToProvince()
      return
    }

    let settled = false
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (settled) return
        if (pos.coords.accuracy <= 150) {
          settled = true
          navigator.geolocation.clearWatch(watchId)
          applyCoords(
            { lat: pos.coords.latitude, lng: pos.coords.longitude },
            'Đã định vị GPS chính xác của bạn',
          )
        }
      },
      () => {
        // Ignore watch error; timeout fallback handles it
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 4000 },
    )

    window.setTimeout(() => {
      if (settled) return
      settled = true
      navigator.geolocation.clearWatch(watchId)
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          applyCoords(
            { lat: pos.coords.latitude, lng: pos.coords.longitude },
            'Đã cập nhật vị trí GPS của bạn',
          )
        },
        fallbackToProvince,
        { enableHighAccuracy: false, timeout: 5000 },
      )
    }, 3500)
  }

  const handleSearchArea = (center: { lat: number; lng: number }) => {
    setCoords(center)
    setPage(1)
    void trackEvent({
      eventType: 'SEARCH_VENUE',
      pageUrl: '/san',
      userLatitude: center.lat,
      userLongitude: center.lng,
    })
  }

  const selectedProvinceObj = province !== 'ALL' ? findProvinceByName(province) : undefined
  const centerOverride = selectedProvinceObj
    ? { lat: selectedProvinceObj.lat, lng: selectedProvinceObj.lng, zoom: 12 }
    : null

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
            {coords ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setCoords(null)
                  setPage(1)
                }}
                leftIcon={<X className="h-4 w-4" strokeWidth={1.75} />}
              >
                Bỏ lọc GPS
              </Button>
            ) : null}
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
                Bản đồ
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

          <div
            className={cn(
              'flex flex-col gap-4 lg:sticky lg:top-20 lg:h-fit',
              mobileMode === 'list' ? 'hidden lg:flex' : 'flex',
            )}
          >
            <VenueMap
              venues={venues}
              selectedVenueId={activeVenue?.id ?? null}
              onSelectVenue={(id) => setSelectedVenueId(id)}
              userCoords={coords}
              radiusMeters={Number(radiusMeters)}
              centerOverride={centerOverride}
              onSearchArea={handleSearchArea}
            />

            {activeVenue ? (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body-bold font-bold text-primary">
                    {activeVenue.name}
                  </p>
                  <p className="mt-0.5 truncate text-micro text-secondary">
                    {activeVenue.fullAddress}
                  </p>
                </div>
                <Link
                  href={`/san/${activeVenue.slug}`}
                  className={getButtonClassName({ variant: 'booking' })}
                >
                  Xem lịch trống & Đặt sân
                </Link>
              </div>
            ) : null}
          </div>
        </section>
      )}
    </main>
  )
}
