'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import { useSearchParams } from 'next/navigation'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import {
  CalendarClock,
  Check,
  ExternalLink,
  LocateFixed,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Select,
  Skeleton,
} from '@/components/ui'
import { cn } from '@/lib/cn'
import { formatVnd, getVietnamTodayIso } from '@/lib/format'
import {
  findProvinceByName,
  findProvinceBySlug,
  VIETNAM_DEFAULT_CENTER,
} from '@/lib/geo'
import { trackEvent } from '@/lib/tracking'
import { useDebounce } from '@/hooks/use-debounce'
import { useToast } from '@/providers/toast-provider'
import {
  getIpLocation,
  getMapClusters,
  getMapMeta,
  getMapPins,
} from '../services/venue.service'
import { MapVenueDrawer } from './map-venue-drawer'
import type { MapViewportPayload } from './venue-map'
import type { MapPinSortBy, SportType } from '@/types/booking'

const VenueMap = dynamic(
  () => import('./venue-map').then((m) => m.VenueMap),
  {
    ssr: false,
    loading: () => <Skeleton className="h-full w-full" />,
  },
)

const SPORT_LABELS: Record<SportType, string> = {
  FOOTBALL: 'Bóng đá',
  BADMINTON: 'Cầu lông',
  PICKLEBALL: 'Pickleball',
  TENNIS: 'Tennis',
  BASKETBALL: 'Bóng rổ',
  VOLLEYBALL: 'Bóng chuyền',
}

const RADIUS_OPTIONS = [
  { value: '0', label: 'Toàn vùng' },
  { value: '1000', label: '1 km' },
  { value: '3000', label: '3 km' },
  { value: '5000', label: '5 km' },
  { value: '10000', label: '10 km' },
  { value: '20000', label: '20 km' },
  { value: '30000', label: '30 km' },
  { value: '50000', label: '50 km' },
  { value: '100000', label: '100 km' },
] as const

const PAGE_SIZE = 15

export function SanBaseView() {
  const searchParams = useSearchParams()
  const { showToast } = useToast()

  const [selectedSport, setSelectedSport] = useState<SportType | 'ALL'>(
    () => (searchParams.get('sportType') as SportType | null) || 'ALL',
  )
  const [province, setProvince] = useState<string>(() => {
    const raw = searchParams.get('province')?.trim()
    if (!raw || raw === 'ALL') return 'ALL'
    return findProvinceBySlug(raw)?.name ?? findProvinceByName(raw)?.name ?? raw
  })
  const [keyword, setKeyword] = useState<string>(
    () => searchParams.get('search') || '',
  )
  const debouncedKeyword = useDebounce(keyword.trim(), 300)
  const [radiusMeters, setRadiusMeters] = useState<string>('0')
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [locationLabel, setLocationLabel] = useState<string>('')
  const [isGpsExact, setIsGpsExact] = useState<boolean>(false)
  const [isLocating, setIsLocating] = useState<boolean>(false)

  const [filterAvailableSlot, setFilterAvailableSlot] = useState<boolean>(false)
  const [defaultSlot] = useState(() => {
    const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000)
    const currentHour = vnNow.getUTCHours()
    if (currentHour >= 21) {
      const tomorrow = new Date(vnNow.getTime() + 24 * 60 * 60 * 1000)
      return { date: tomorrow.toISOString().slice(0, 10), start: '18:00', end: '19:00' }
    }
    const nextHour = Math.max(18, currentHour + 1)
    return {
      date: vnNow.toISOString().slice(0, 10),
      start: `${String(nextHour).padStart(2, '0')}:00`,
      end: `${String(nextHour + 1).padStart(2, '0')}:00`,
    }
  })
  const [slotDate, setSlotDate] = useState<string>(defaultSlot.date)
  const [slotStartTime, setSlotStartTime] = useState<string>(defaultSlot.start)
  const [slotEndTime, setSlotEndTime] = useState<string>(defaultSlot.end)
  const [onlyOpenNow, setOnlyOpenNow] = useState<boolean>(false)
  const [sortBy, setSortBy] = useState<MapPinSortBy>('most_courts')

  const [mapZoom, setMapZoom] = useState<number>(VIETNAM_DEFAULT_CENTER.zoom)
  const [viewportBounds, setViewportBounds] =
    useState<MapViewportPayload['bounds'] | null>(null)
  const [isMapDirty, setIsMapDirty] = useState<boolean>(false)
  const [commitRequestId, setCommitRequestId] = useState<number>(0)
  const [centerOverride, setCenterOverride] = useState<{
    lat: number
    lng: number
    zoom?: number
    key?: number
  } | null>(null)

  const [isListOpen, setIsListOpen] = useState<boolean>(true)
  const [sportsPanelPref, setSportsPanelPref] = useState<boolean | null>(null)
  const [activeVenueId, setActiveVenueId] = useState<number | null>(null)

  const loadMoreRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    getIpLocation()
      .then((loc) => {
        if (cancelled) return
        setCoords((prev) => prev ?? { lat: loc.lat, lng: loc.lng })
        setLocationLabel(
          (prev) =>
            prev ||
            (loc.isFallback
              ? `Ước lượng: ${loc.province}`
              : `Theo IP: ${loc.city}`),
        )
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const metaQuery = useQuery({
    queryKey: ['venues', 'map-meta', province, selectedSport],
    queryFn: () =>
      getMapMeta({
        province: province !== 'ALL' ? province : undefined,
        sportType: selectedSport !== 'ALL' ? selectedSport : undefined,
      }),
  })

  const didAutoPanInitialProvinceRef = useRef(false)
  useEffect(() => {
    if (didAutoPanInitialProvinceRef.current) return
    if (province === 'ALL' || !metaQuery.data) return
    const found = metaQuery.data.provinces.find((p) => p.name === province)
    if (found) {
      didAutoPanInitialProvinceRef.current = true
      queueMicrotask(() => {
        setCenterOverride({
          lat: found.lat,
          lng: found.lng,
          zoom: 12,
          key: Date.now(),
        })
      })
    }
  }, [province, metaQuery.data])

  const [nowMs, setNowMs] = useState<number>(() => Date.now())

  useEffect(() => {
    if (!filterAvailableSlot) return
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [filterAvailableSlot])

  const isSelectedSlotInPast = (() => {
    if (!filterAvailableSlot || !slotDate || !slotStartTime) return false
    const startUtcMs = new Date(`${slotDate}T${slotStartTime}:00+07:00`).getTime()
    return Number.isFinite(startUtcMs) && startUtcMs <= nowMs
  })()

  const activeSlotFilter =
    filterAvailableSlot && slotStartTime < slotEndTime && !isSelectedSlotInPast
      ? { date: slotDate, startTime: slotStartTime, endTime: slotEndTime }
      : {}

  const effectiveRadius =
    coords && Number(radiusMeters) > 0 ? Number(radiusMeters) : undefined

  const clustersQuery = useQuery({
    queryKey: [
      'venues',
      'map-clusters',
      mapZoom,
      viewportBounds,
      province,
      selectedSport,
      debouncedKeyword,
      coords?.lat,
      coords?.lng,
      effectiveRadius,
      onlyOpenNow,
      activeSlotFilter,
    ],
    queryFn: () =>
      getMapClusters({
        zoom: mapZoom,
        ...(viewportBounds ?? {}),
        province: province !== 'ALL' ? province : undefined,
        sportType: selectedSport !== 'ALL' ? selectedSport : undefined,
        search: debouncedKeyword || undefined,
        ...(effectiveRadius !== undefined && coords
          ? { lat: coords.lat, lng: coords.lng, radiusMeters: effectiveRadius }
          : {}),
        isOpenNow: onlyOpenNow ? true : undefined,
        ...activeSlotFilter,
      }),
  })

  const pinsInfiniteQuery = useInfiniteQuery({
    queryKey: [
      'venues',
      'map-pins-infinite',
      viewportBounds,
      province,
      selectedSport,
      debouncedKeyword,
      coords?.lat,
      coords?.lng,
      effectiveRadius,
      onlyOpenNow,
      sortBy,
      activeSlotFilter,
    ],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      getMapPins({
        ...(viewportBounds ?? {}),
        province: province !== 'ALL' ? province : undefined,
        sportType: selectedSport !== 'ALL' ? selectedSport : undefined,
        search: debouncedKeyword || undefined,
        lat: coords?.lat,
        lng: coords?.lng,
        radiusMeters: effectiveRadius,
        isOpenNow: onlyOpenNow ? true : undefined,
        sortBy: sortBy === 'distance' && !coords ? 'most_courts' : sortBy,
        ...activeSlotFilter,
        page: pageParam,
        limit: PAGE_SIZE,
      }),
    getNextPageParam: (lastPage) =>
      lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
  })

  const allListItems = useMemo(
    () => pinsInfiniteQuery.data?.pages.flatMap((p) => p.items) ?? [],
    [pinsInfiniteQuery.data],
  )
  const totalVenuesFound = pinsInfiniteQuery.data?.pages[0]?.total ?? 0

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = pinsInfiniteQuery
  useEffect(() => {
    const el = loadMoreRef.current
    if (!el || !isListOpen) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
          void fetchNextPage()
        }
      },
      { rootMargin: '120px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, isListOpen])

  const handleLocateGps = useCallback(() => {
    setIsLocating(true)
    const nextRadius = radiusMeters === '0' ? '10000' : radiusMeters
    const radiusKm = Math.round(Number(nextRadius) / 1000)

    const fallbackToIp = async () => {
      try {
        const ipLoc = await getIpLocation()
        setCoords({ lat: ipLoc.lat, lng: ipLoc.lng })
        setIsGpsExact(false)
        setLocationLabel(
          ipLoc.isFallback
            ? `Mặc định: ${ipLoc.province}`
            : `Theo IP: ${ipLoc.city}`,
        )
        setProvince('ALL')
        setRadiusMeters(nextRadius)
        setSortBy('distance')
        setViewportBounds(null)
        setCenterOverride({
          lat: ipLoc.lat,
          lng: ipLoc.lng,
          zoom: 12,
          key: Date.now(),
        })
        showToast(
          ipLoc.isFallback
            ? 'Chưa thể truy cập GPS, đang lọc theo IP\nHãy bật GPS để tìm sân chính xác hơn'
            : `Hiện đang xác định vị trí qua IP (${ipLoc.city}) trong bán kính ${radiusKm} km.\nHãy bật GPS để tìm sân chính xác hơn.`,
          'neutral',
        )
      } catch {
        showToast(
          'Không thể xác định vị trí của bạn. Vui lòng bật GPS hoặc chọn tỉnh/thành thủ công.',
          'error',
        )
      } finally {
        setIsLocating(false)
      }
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      void fallbackToIp()
      return
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextCoords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        }
        setCoords(nextCoords)
        setIsGpsExact(true)
        setLocationLabel('GPS chính xác')
        setProvince('ALL')
        setRadiusMeters(nextRadius)
        setSortBy('distance')
        setViewportBounds(null)
        setCenterOverride({ ...nextCoords, zoom: 13, key: Date.now() })
        setIsLocating(false)
        void trackEvent({
          eventType: 'SEARCH_VENUE',
          pageUrl: '/san',
          userLatitude: nextCoords.lat,
          userLongitude: nextCoords.lng,
        })
        showToast(
          `Đã định vị GPS và lọc sân trong bán kính ${radiusKm} km quanh bạn.`,
          'success',
        )
      },
      () => {
        void fallbackToIp()
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 60_000 },
    )
  }, [radiusMeters, showToast])

  const handleSelectProvince = (nextProvince: string) => {
    setProvince(nextProvince)
    setRadiusMeters('0')
    setViewportBounds(null)
    setIsMapDirty(false)
    if (nextProvince === 'ALL') {
      setCenterOverride({
        lat: VIETNAM_DEFAULT_CENTER.lat,
        lng: VIETNAM_DEFAULT_CENTER.lng,
        zoom: VIETNAM_DEFAULT_CENTER.zoom,
        key: Date.now(),
      })
      return
    }
    const found = metaQuery.data?.provinces.find((p) => p.name === nextProvince)
    if (found) {
      setCenterOverride({
        lat: found.lat,
        lng: found.lng,
        zoom: 12,
        key: Date.now(),
      })
    }
  }

  const handleResetFilters = () => {
    setSelectedSport('ALL')
    setProvince('ALL')
    setKeyword('')
    setRadiusMeters('0')
    setFilterAvailableSlot(false)
    setOnlyOpenNow(false)
    setViewportBounds(null)
    setIsMapDirty(false)
    setCenterOverride({
      lat: VIETNAM_DEFAULT_CENTER.lat,
      lng: VIETNAM_DEFAULT_CENTER.lng,
      zoom: VIETNAM_DEFAULT_CENTER.zoom,
      key: Date.now(),
    })
  }

  const topProvinces = useMemo(
    () => (metaQuery.data?.provinces ?? []).filter((p) => p.venueCount > 0).slice(0, 4),
    [metaQuery.data],
  )

  return (
    <main className="relative h-[calc(100dvh-64px)] min-h-[580px] w-full overflow-hidden bg-surface-muted">
      {/* Bản đồ toàn màn hình */}
      <div className="absolute inset-0">
        <VenueMap
          nodes={clustersQuery.data?.nodes ?? []}
          selectedVenueId={activeVenueId}
          onSelectVenue={(id) => setActiveVenueId(id)}
          onZoomChange={(z) => setMapZoom(z)}
          onDirtyChange={(dirty) => setIsMapDirty(dirty)}
          commitRequestId={commitRequestId}
          onViewportCommit={({ zoom, bounds }) => {
            setMapZoom(zoom)
            setViewportBounds(bounds)
          }}
          userCoords={coords}
          radiusMeters={effectiveRadius}
          centerOverride={centerOverride}
        />
      </div>

      {/* Cụm tìm kiếm & chip lọc nổi phía trên giữa */}
      <div className="pointer-events-none absolute top-2.5 right-3 left-3 z-[1000] flex flex-col items-center gap-1.5">
        <div className="mx-auto flex w-full max-w-5xl shrink-0 flex-col items-center gap-1.5">
          <div className="pointer-events-auto flex w-full flex-wrap items-center gap-1.5 rounded-2xl border border-surface-muted/80 bg-surface/95 p-1.5 shadow-lg backdrop-blur-md">
            <div className="relative min-w-[200px] flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-secondary"
                strokeWidth={1.75}
              />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Tìm theo tên sân, quận, đường phố..."
                className="h-9 w-full rounded-xl bg-transparent pr-8 pl-10 text-micro text-primary outline-none placeholder:text-secondary"
              />
              {keyword ? (
                <button
                  type="button"
                  aria-label="Xóa từ khóa"
                  onClick={() => setKeyword('')}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded-full p-1 text-secondary hover:bg-surface-muted hover:text-primary"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            <span className="hidden h-6 w-px bg-surface-muted md:block" />

            <button
              type="button"
              disabled={isLocating}
              onClick={handleLocateGps}
              className={cn(
                'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-booking px-3 text-micro font-bold text-on-brand hover:bg-booking-hover',
                isLocating ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
              )}
            >
              <LocateFixed className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>{isLocating ? 'Đang định vị...' : 'Gần tôi'}</span>
            </button>

            <select
              aria-label="Bán kính tìm kiếm"
              value={radiusMeters}
              onChange={(e) => {
                setRadiusMeters(e.target.value)
                if (e.target.value !== '0') {
                  setProvince('ALL')
                  setViewportBounds(null)
                }
              }}
              className="h-9 shrink-0 cursor-pointer rounded-xl border border-surface-muted bg-surface-subtle px-2.5 text-micro font-bold text-primary outline-none hover:bg-surface-muted"
            >
              {RADIUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setFilterAvailableSlot((prev) => !prev)}
              className={cn(
                'inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-micro font-bold',
                filterAvailableSlot
                  ? 'bg-booking text-on-brand hover:bg-booking-hover'
                  : 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
              )}
            >
              <CalendarClock className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span className="hidden sm:inline">Sân trống</span>
            </button>

            <button
              type="button"
              onClick={() => setIsListOpen((prev) => !prev)}
              className={cn(
                'inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-micro font-bold',
                isListOpen
                  ? 'bg-booking text-on-brand hover:bg-booking-hover'
                  : 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
              )}
            >
              {isListOpen ? (
                <PanelLeftClose className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              ) : (
                <PanelLeftOpen className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              )}
              <span>{isListOpen ? 'Ẩn danh sách' : 'Hiện danh sách'}</span>
            </button>
          </div>

          {/* Hàng chip Tỉnh/Thành nổi trên bản đồ (ẩn thanh cuộn thô) */}
          <div className="pointer-events-auto flex w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] md:justify-center [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => handleSelectProvince('ALL')}
              className={cn(
                'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-micro font-bold shadow-md',
                province === 'ALL'
                  ? 'bg-booking text-on-brand'
                  : 'bg-primary text-on-brand hover:bg-primary/90',
              )}
            >
              <span>Toàn quốc</span>
              <span className="rounded-full bg-surface/20 px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums">
                {metaQuery.data?.totalNationwide ?? '...'}
              </span>
            </button>

            {topProvinces.map((p) => (
              <button
                key={p.slug}
                type="button"
                onClick={() => handleSelectProvince(p.name)}
                className={cn(
                  'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-micro font-bold shadow-md',
                  province === p.name
                    ? 'bg-booking text-on-brand'
                    : 'bg-primary text-on-brand hover:bg-primary/90',
                )}
              >
                <span>{p.name.replace(/^TP\.\s*/, '')}</span>
                <span className="rounded-full bg-surface/20 px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums">
                  {p.venueCount}
                </span>
              </button>
            ))}

            <select
              aria-label="Chọn tỉnh thành"
              value={province}
              onChange={(e) => handleSelectProvince(e.target.value)}
              className="h-8 w-28 shrink-0 cursor-pointer truncate rounded-full bg-primary px-2.5 text-micro font-bold text-on-brand shadow-md outline-none hover:bg-primary/90"
            >
              <option value="ALL">Tỉnh khác</option>
              {(metaQuery.data?.provinces ?? []).map((p) => (
                <option key={p.slug} value={p.name}>
                  {p.name} ({p.venueCount})
                </option>
              ))}
            </select>
          </div>

          {filterAvailableSlot ? (
            <div className="pointer-events-auto flex w-fit max-w-full flex-wrap items-end gap-2.5 rounded-2xl border border-surface-muted/80 bg-surface/95 px-3.5 py-2.5 shadow-lg backdrop-blur-md">
              <div className="w-44">
                <Input
                  label="Ngày muốn đá"
                  type="date"
                  min={getVietnamTodayIso()}
                  value={slotDate}
                  onChange={(e) => setSlotDate(e.target.value)}
                />
              </div>
              <div className="w-40">
                <Input
                  label="Từ giờ"
                  type="time"
                  value={slotStartTime}
                  onChange={(e) => setSlotStartTime(e.target.value)}
                />
              </div>
              <div className="w-40">
                <Input
                  label="Đến giờ"
                  type="time"
                  value={slotEndTime}
                  onChange={(e) => setSlotEndTime(e.target.value)}
                />
              </div>
              {slotStartTime >= slotEndTime ? (
                <p className="pb-2.5 text-micro font-bold text-error">
                  Giờ kết thúc phải sau giờ bắt đầu
                </p>
              ) : isSelectedSlotInPast ? (
                <p className="pb-2.5 text-micro font-bold text-error">
                  Khung giờ đã qua, vui lòng chọn giờ sau hiện tại hoặc ngày khác
                </p>
              ) : (
                <p className="pb-2.5 text-micro text-booking">
                  Còn trống {slotStartTime} - {slotEndTime}
                </p>
              )}
            </div>
          ) : null}

          {isMapDirty ? (
            <button
              type="button"
              onClick={() => setCommitRequestId((prev) => prev + 1)}
              className="pointer-events-auto inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-surface-muted bg-surface px-3.5 text-micro font-bold text-primary shadow-md hover:bg-surface-subtle"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0 text-booking" strokeWidth={2} />
              <span>Tìm sân trong khu vực này</span>
            </button>
          ) : null}

          {viewportBounds !== null ? (
            <button
              type="button"
              onClick={() => setViewportBounds(null)}
              className="pointer-events-auto inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-booking/30 bg-booking-soft px-3.5 text-micro font-bold text-booking shadow-md hover:bg-surface"
            >
              <span>Đang lọc trong khung bản đồ</span>
              <X className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
            </button>
          ) : null}
        </div>
      </div>

      {/* Thẻ danh sách cụm sân nổi bên trái bản đồ (đặt sát dưới hàng chip) */}
      {isListOpen ? (
        <section
          aria-label="Danh sách cụm sân"
          className="pointer-events-auto absolute top-[102px] bottom-3 left-3 z-[950] flex w-[372px] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-2xl border border-surface-muted/80 bg-surface/95 shadow-xl backdrop-blur-md md:left-4"
        >
              <div className="flex items-center justify-between gap-2 border-b border-surface-muted/80 px-4 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-body-bold font-bold text-primary">
                      <span className="font-mono tabular-nums">{totalVenuesFound}</span>{' '}
                      cụm sân
                    </p>
                    {locationLabel ? (
                      <Badge variant={isGpsExact ? 'success' : 'neutral'}>
                        {isGpsExact ? 'GPS' : 'IP'}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="truncate text-micro text-secondary">
                    {locationLabel
                      ? isGpsExact
                        ? `${locationLabel} • Bấm sân để đặt lịch`
                        : `${locationLabel} • Bật GPS để chính xác hơn`
                      : 'Bấm sân để xem lịch trống'}
                  </p>
                </div>

                <Select
                  aria-label="Sắp xếp danh sách sân"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as MapPinSortBy)}
                  className="h-9 w-32 shrink-0 text-micro"
                >
                  <option value="most_courts">Nhiều sân</option>
                  <option value="distance" disabled={!coords}>
                    Gần nhất
                  </option>
                  <option value="rating">Đánh giá cao</option>
                  <option value="price_asc">Giá thấp nhất</option>
                </Select>
              </div>

              <div className="flex-1 overflow-y-auto p-3 [scrollbar-width:thin]">
                {pinsInfiniteQuery.isLoading ? (
                  <div className="flex flex-col gap-3">
                    <Skeleton className="h-28 w-full" rounded="lg" />
                    <Skeleton className="h-28 w-full" rounded="lg" />
                    <Skeleton className="h-28 w-full" rounded="lg" />
                    <Skeleton className="h-28 w-full" rounded="lg" />
                  </div>
                ) : pinsInfiniteQuery.isError ? (
                  <EmptyState
                    title="Không thể tải danh sách sân"
                    description={
                      pinsInfiniteQuery.error instanceof Error
                        ? pinsInfiniteQuery.error.message
                        : 'Vui lòng thử lại sau.'
                    }
                    action={
                      <Button
                        type="button"
                        variant="booking"
                        onClick={() => void pinsInfiniteQuery.refetch()}
                      >
                        Thử lại
                      </Button>
                    }
                  />
                ) : allListItems.length === 0 ? (
                  <EmptyState
                    title="Không tìm thấy cụm sân phù hợp"
                    description="Thử mở rộng bán kính hoặc đặt lại bộ lọc để xem toàn quốc."
                    action={
                      <Button type="button" variant="booking" onClick={handleResetFilters}>
                        Xem toàn quốc
                      </Button>
                    }
                  />
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {allListItems.map((venue) => {
                      const thumbUrl = venue.thumbnailUrl || '/images/hero-sports.png'
                      return (
                        <article
                          key={venue.id}
                          onClick={() => {
                            setActiveVenueId(venue.id)
                            setCenterOverride({
                              lat: venue.latitude,
                              lng: venue.longitude,
                              zoom: Math.max(mapZoom, 14),
                              key: Date.now(),
                            })
                          }}
                          className={cn(
                            'flex cursor-pointer flex-col gap-2.5 rounded-xl border p-3 hover:border-booking/60 hover:bg-surface-subtle',
                            activeVenueId === venue.id
                              ? 'border-booking bg-booking-soft/50'
                              : 'border-surface-muted bg-surface',
                          )}
                        >
                          <div className="flex gap-3">
                            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-surface-muted">
                              <Image
                                src={thumbUrl}
                                alt={venue.name}
                                fill
                                unoptimized={thumbUrl.startsWith('http')}
                                sizes="80px"
                                className="object-cover"
                              />
                              <span className="absolute right-1 bottom-1 left-1 truncate rounded bg-primary/85 px-1.5 py-0.5 text-center font-mono text-[11px] font-bold text-on-brand">
                                {venue.courtCount} sân con
                              </span>
                            </div>

                            <div className="flex min-w-0 flex-1 flex-col justify-between gap-1">
                              <div className="flex items-start justify-between gap-2">
                                <h3 className="truncate text-body-bold font-bold text-primary">
                                  {venue.name}
                                </h3>
                                <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-micro font-bold text-primary">
                                  <Star
                                    className="h-3.5 w-3.5 text-shop"
                                    strokeWidth={1.75}
                                  />
                                  {venue.averageRating.toFixed(1)}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {venue.distanceKm !== null ? (
                                  <span className="rounded-md bg-booking-soft px-1.5 py-0.5 font-mono text-xs font-bold text-booking">
                                    {venue.distanceKm} km
                                  </span>
                                ) : (
                                  <span className="rounded-md bg-shop-soft px-1.5 py-0.5 text-xs font-bold text-shop">
                                    Chờ GPS
                                  </span>
                                )}
                                <span className="truncate text-micro text-secondary">
                                  {venue.district}, {venue.province.replace(/^TP\.\s*/, '')}
                                </span>
                              </div>

                              <p className="flex items-center gap-1 truncate text-micro text-secondary">
                                <MapPin className="h-3.5 w-3.5 shrink-0 text-booking" />
                                <span className="truncate">{venue.fullAddress}</span>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <div className="flex items-center gap-2">
                              <a
                                href={`https://www.google.com/maps/search/?api=1&query=${venue.latitude},${venue.longitude}`}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`Mở ${venue.name} trên Google Maps`}
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-surface-subtle text-secondary hover:bg-surface-muted hover:text-primary"
                              >
                                <ExternalLink className="h-4 w-4" strokeWidth={1.75} />
                              </a>
                              <span className="font-mono text-label font-bold text-booking">
                                {venue.minPricePerHour
                                  ? `Từ ${formatVnd(venue.minPricePerHour)}/h`
                                  : 'Liên hệ'}
                              </span>
                            </div>

                            <Button
                              type="button"
                              variant="booking"
                              className="h-9 rounded-lg px-3.5 text-micro"
                              onClick={(e) => {
                                e.stopPropagation()
                                setActiveVenueId(venue.id)
                              }}
                            >
                              Đặt sân
                            </Button>
                          </div>
                        </article>
                      )
                    })}

                    <div ref={loadMoreRef} className="py-2 text-center">
                      {pinsInfiniteQuery.isFetchingNextPage ? (
                        <Skeleton className="h-16 w-full" rounded="lg" />
                      ) : pinsInfiniteQuery.hasNextPage ? (
                        <Button
                          type="button"
                          variant="secondary"
                          className="h-9 px-3 text-micro"
                          onClick={() => void pinsInfiniteQuery.fetchNextPage()}
                        >
                          Tải thêm sân
                        </Button>
                      ) : (
                        <p className="text-micro text-secondary">
                          Đã hiển thị toàn bộ {totalVenuesFound} cụm sân
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>
          ) : null}

      {/* Bảng lọc bộ môn nổi bên phải bản đồ (thu gọn được, không đè zoom & AI) */}
      {activeVenueId === null ? (
        <div className="pointer-events-none absolute top-[102px] right-3 z-[950] flex flex-col items-end md:right-4">
          <div
            className={cn(
              'pointer-events-auto items-center gap-1 rounded-full shadow-lg',
              sportsPanelPref === true
                ? 'hidden'
                : sportsPanelPref === false
                  ? 'inline-flex'
                  : 'inline-flex lg:hidden',
              selectedSport !== 'ALL'
                ? 'bg-booking text-on-brand'
                : 'border border-surface-muted/80 bg-surface/95 text-primary backdrop-blur-md hover:bg-surface',
            )}
          >
            <button
              type="button"
              onClick={() => setSportsPanelPref(true)}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-micro font-bold"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>
                {selectedSport === 'ALL' ? 'Bộ môn' : SPORT_LABELS[selectedSport]}
              </span>
            </button>
            {selectedSport !== 'ALL' ? (
              <button
                type="button"
                aria-label="Bỏ lọc môn thể thao"
                onClick={() => setSelectedSport('ALL')}
                className="mr-1.5 inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full hover:bg-surface/20"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            ) : null}
          </div>

          <aside
            aria-label="Lọc theo môn thể thao"
            className={cn(
              'pointer-events-auto w-[220px] flex-col overflow-hidden rounded-2xl border border-surface-muted/80 bg-surface/95 shadow-xl backdrop-blur-md',
              sportsPanelPref === true
                ? 'flex'
                : sportsPanelPref === false
                  ? 'hidden'
                  : 'hidden lg:flex',
            )}
          >
            <div className="flex items-center justify-between gap-2 border-b border-surface-muted/80 px-3.5 py-2.5">
              <div className="flex items-center gap-1.5">
                <SlidersHorizontal
                  className="h-3.5 w-3.5 text-booking"
                  strokeWidth={2}
                />
                <h2 className="text-micro font-bold text-primary">Bộ môn</h2>
              </div>
              <button
                type="button"
                aria-label="Thu gọn bảng bộ môn"
                onClick={() => setSportsPanelPref(false)}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-secondary hover:bg-surface-muted hover:text-primary"
              >
                <PanelRightClose className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="flex flex-col gap-1 p-2">
              <button
                type="button"
                onClick={() => setSelectedSport('ALL')}
                className={cn(
                  'flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 text-micro font-bold',
                  selectedSport === 'ALL'
                    ? 'bg-booking text-on-brand'
                    : 'text-primary hover:bg-surface-subtle',
                )}
              >
                <span className="truncate">Tất cả môn</span>
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums',
                    selectedSport === 'ALL'
                      ? 'bg-surface/20 text-on-brand'
                      : 'bg-surface-muted text-secondary',
                  )}
                >
                  {metaQuery.data?.totalInSelectedProvince ??
                    metaQuery.data?.totalNationwide ??
                    '...'}
                </span>
              </button>

              {metaQuery.isLoading ? (
                <div className="flex flex-col gap-1 py-0.5">
                  <Skeleton className="h-8 w-full" rounded="lg" />
                  <Skeleton className="h-8 w-full" rounded="lg" />
                  <Skeleton className="h-8 w-full" rounded="lg" />
                </div>
              ) : (
                (metaQuery.data?.sports ?? []).map((s) => {
                  const isActive = selectedSport === s.sportType
                  const isEmpty = s.venueCount === 0
                  return (
                    <button
                      key={s.sportType}
                      type="button"
                      onClick={() => setSelectedSport(s.sportType)}
                      className={cn(
                        'flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 text-micro font-bold',
                        isActive
                          ? 'bg-booking text-on-brand'
                          : 'text-primary hover:bg-surface-subtle',
                        !isActive && isEmpty ? 'opacity-55' : '',
                      )}
                    >
                      <span className="truncate">{SPORT_LABELS[s.sportType]}</span>
                      <span
                        className={cn(
                          'rounded-full px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums',
                          isActive
                            ? 'bg-surface/20 text-on-brand'
                            : 'bg-surface-muted text-secondary',
                        )}
                      >
                        {s.venueCount}
                      </span>
                    </button>
                  )
                })
              )}
            </div>

            <div className="border-t border-surface-muted/80 p-2">
              <button
                type="button"
                role="switch"
                aria-checked={onlyOpenNow}
                onClick={() => setOnlyOpenNow((prev) => !prev)}
                className={cn(
                  'flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 text-micro font-bold',
                  onlyOpenNow
                    ? 'bg-booking-soft text-booking'
                    : 'text-secondary hover:bg-surface-subtle hover:text-primary',
                )}
              >
                <span className="truncate">Đang mở cửa</span>
                <span
                  className={cn(
                    'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                    onlyOpenNow
                      ? 'border-booking bg-booking text-on-brand'
                      : 'border-secondary/40 bg-surface',
                  )}
                >
                  {onlyOpenNow ? <Check className="h-3 w-3" strokeWidth={2.5} /> : null}
                </span>
              </button>
            </div>
          </aside>
        </div>
      ) : null}

      <MapVenueDrawer
        key={activeVenueId ?? 'closed'}
        venueId={activeVenueId}
        userCoords={coords}
        initialDate={slotDate}
        onClose={() => setActiveVenueId(null)}
      />
    </main>
  )
}
