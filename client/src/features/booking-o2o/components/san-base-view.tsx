'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import {
  CalendarClock,
  Check,
  ExternalLink,
  List,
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
  Modal,
  Select,
  Skeleton,
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatVnd, getVietnamTodayIso } from '@/lib/format'
import {
  findProvinceByName,
  findProvinceBySlug,
  VIETNAM_DEFAULT_CENTER,
} from '@/lib/geo'
import { trackEvent } from '@/lib/tracking'
import { useDebounce } from '@/hooks/use-debounce'
import { useMe } from '@/features/identity/hooks/use-auth'
import { useUpdatePrivacyPreferences } from '@/features/identity/hooks/use-profile'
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
  return <SanBaseViewInner key={searchParams.toString()} />
}

function SanBaseViewInner() {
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
  const [district, setDistrict] = useState<string>(
    () => searchParams.get('district')?.trim() || '',
  )
  const [keyword, setKeyword] = useState<string>(
    () => searchParams.get('search') || '',
  )
  const debouncedKeyword = useDebounce(keyword.trim(), 300)
  const [radiusMeters, setRadiusMeters] = useState<string>('0')
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [locationLabel, setLocationLabel] = useState<string>('')
  const [isGpsExact, setIsGpsExact] = useState<boolean>(false)
  const [isLocating, setIsLocating] = useState<boolean>(false)
  const { data: me } = useMe()
  const updatePrivacyMutation = useUpdatePrivacyPreferences()
  const [gpsConsentOpen, setGpsConsentOpen] = useState<boolean>(false)
  const [guestGpsConsentAccepted, setGuestGpsConsentAccepted] = useState<boolean>(false)
  const pendingGpsRadiusRef = useRef<string | undefined>(undefined)
  const gpsFallbackUsedRef = useRef(false)

  const effectiveGpsConsent = me
    ? Boolean(me.privacyPreferences?.gpsLocation)
    : guestGpsConsentAccepted

  useEffect(() => {
    if (me && !me.privacyPreferences?.gpsLocation && isGpsExact) {
      queueMicrotask(() => {
        setCoords(null)
        setIsGpsExact(false)
        setLocationLabel('')
        setRadiusMeters('0')
      })
    }
  }, [me, isGpsExact])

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
  const [onlyWithProducts, setOnlyWithProducts] = useState<boolean>(false)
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

  const [listPanelPref, setListPanelPref] = useState<boolean | null>(null)
  const [sportsPanelPref, setSportsPanelPref] = useState<boolean | null>(null)
  const [activeVenueId, setActiveVenueId] = useState<number | null>(null)

  const loadMoreRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    getIpLocation()
      .then((loc) => {
        if (cancelled || loc.isFallback) return
        setCoords((prev) => prev ?? { lat: loc.lat, lng: loc.lng })
        setLocationLabel((prev) => prev || `Theo IP: ${loc.city}`)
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
      district,
      selectedSport,
      debouncedKeyword,
      coords?.lat,
      coords?.lng,
      effectiveRadius,
      onlyOpenNow,
      onlyWithProducts,
      activeSlotFilter,
    ],
    queryFn: () =>
      getMapClusters({
        zoom: mapZoom,
        ...(viewportBounds ?? {}),
        province: province !== 'ALL' ? province : undefined,
        district: district || undefined,
        sportType: selectedSport !== 'ALL' ? selectedSport : undefined,
        search: debouncedKeyword || undefined,
        ...(effectiveRadius !== undefined && coords
          ? { lat: coords.lat, lng: coords.lng, radiusMeters: effectiveRadius }
          : {}),
        isOpenNow: onlyOpenNow ? true : undefined,
        hasProducts: onlyWithProducts ? true : undefined,
        ...activeSlotFilter,
      }),
  })

  const pinsInfiniteQuery = useInfiniteQuery({
    queryKey: [
      'venues',
      'map-pins-infinite',
      viewportBounds,
      province,
      district,
      selectedSport,
      debouncedKeyword,
      coords?.lat,
      coords?.lng,
      effectiveRadius,
      onlyOpenNow,
      onlyWithProducts,
      sortBy,
      activeSlotFilter,
    ],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      getMapPins({
        ...(viewportBounds ?? {}),
        province: province !== 'ALL' ? province : undefined,
        district: district || undefined,
        sportType: selectedSport !== 'ALL' ? selectedSport : undefined,
        search: debouncedKeyword || undefined,
        lat: coords?.lat,
        lng: coords?.lng,
        radiusMeters: effectiveRadius,
        isOpenNow: onlyOpenNow ? true : undefined,
        hasProducts: onlyWithProducts ? true : undefined,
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

  const didAutoPanInitialDistrictRef = useRef(false)
  useEffect(() => {
    if (didAutoPanInitialDistrictRef.current) return
    if (!district || province !== 'ALL' || allListItems.length === 0) return
    const first = allListItems[0]
    didAutoPanInitialDistrictRef.current = true
    queueMicrotask(() => {
      setCenterOverride({
        lat: first.latitude,
        lng: first.longitude,
        zoom: 13,
        key: Date.now(),
      })
    })
  }, [district, province, allListItems])

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = pinsInfiniteQuery
  useEffect(() => {
    const el = loadMoreRef.current
    if (!el || listPanelPref === false) return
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
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, listPanelPref])

  const handleLocateGps = useCallback((overrideRadius?: string) => {
    setIsLocating(true)
    const nextRadius = overrideRadius ?? (radiusMeters === '0' ? '10000' : radiusMeters)
    const radiusKm = Math.round(Number(nextRadius) / 1000)

    const fallbackToIp = async () => {
      gpsFallbackUsedRef.current = true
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
        setDistrict('')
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
        gpsFallbackUsedRef.current = false
        setIsGpsExact(true)
        setLocationLabel('GPS chính xác')
        setProvince('ALL')
        setDistrict('')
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

  const handleGpsTriggerClick = (overrideRadius?: string) => {
    if (isLocating) return
    if (effectiveGpsConsent) {
      handleLocateGps(overrideRadius)
      return
    }
    pendingGpsRadiusRef.current = overrideRadius
    setGpsConsentOpen(true)
  }

  const handleAcceptGpsConsent = async () => {
    if (updatePrivacyMutation.isPending) return
    const nextRadius = pendingGpsRadiusRef.current

    if (me && !me.privacyPreferences?.gpsLocation) {
      try {
        await updatePrivacyMutation.mutateAsync({ gpsLocation: true })
      } catch (err) {
        showToast(
          getApiErrorMessage(
            err,
            'Không thể lưu tùy chọn quyền GPS vào tài khoản',
          ),
          'error',
        )
        return
      }
    } else if (!me) {
      setGuestGpsConsentAccepted(true)
    }

    pendingGpsRadiusRef.current = undefined
    setGpsConsentOpen(false)
    handleLocateGps(nextRadius)
  }

  const handleDeclineGpsConsent = () => {
    pendingGpsRadiusRef.current = undefined
    setGpsConsentOpen(false)
    showToast(
      'Bạn đã không đồng ý chia sẻ vị trí GPS. Vui lòng chọn tỉnh/thành hoặc khu vực thủ công.',
      'neutral',
    )
  }

  const handleSelectProvince = (nextProvince: string) => {
    setProvince(nextProvince)
    setDistrict('')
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
    setDistrict('')
    setKeyword('')
    setRadiusMeters('0')
    setFilterAvailableSlot(false)
    setOnlyOpenNow(false)
    setOnlyWithProducts(false)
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

  const isDesktopListOpen = listPanelPref ?? true
  const isMobileListOpen = listPanelPref === true
  const isMobileSportsOpen = sportsPanelPref === true

  return (
    <main className="relative h-[calc(100dvh-64px)] min-h-[520px] w-full overflow-hidden bg-surface-muted">
      {/* Bản đồ toàn màn hình */}
      <div className="absolute inset-0 z-0 isolate">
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

      {/* Overlay bố cục flex để các bảng không bao giờ đè lên thanh tìm kiếm */}
      <div className="pointer-events-none absolute inset-0 z-[1010] flex flex-col">
        {/* Cụm tìm kiếm & chip lọc nổi phía trên giữa */}
        <div className="flex shrink-0 flex-col items-center gap-1.5 px-2.5 pt-2.5 sm:px-3 md:px-4">
          <div className="mx-auto flex w-full max-w-5xl flex-col items-center gap-1.5">
            <div className="pointer-events-auto flex w-full flex-col gap-1.5 rounded-2xl border border-surface-muted/80 bg-surface/95 p-1.5 shadow-lg backdrop-blur-md md:flex-row md:items-center md:gap-1.5">
              <div className="relative min-w-0 flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-secondary"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  aria-label="Tìm cụm sân theo tên, quận hoặc đường phố"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="Tìm theo tên sân, quận, đường phố..."
                  className="h-11 w-full rounded-xl bg-transparent pr-8 pl-9 text-body text-primary outline-none placeholder:text-secondary"
                />
                {keyword ? (
                  <button
                    type="button"
                    aria-label="Xóa từ khóa"
                    onClick={() => setKeyword('')}
                    className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-secondary hover:bg-surface-muted hover:text-primary"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              <div className="flex items-center gap-1.5 md:shrink-0">
                <button
                  type="button"
                  disabled={isLocating}
                  onClick={() => {
                    gpsFallbackUsedRef.current = false
                    handleGpsTriggerClick()
                  }}
                  className={cn(
                    'inline-flex h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-booking px-2.5 text-micro font-bold text-on-brand hover:bg-booking-hover sm:px-3',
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
                    const val = e.target.value
                    if (val !== '0' && !isGpsExact && !gpsFallbackUsedRef.current) {
                      handleGpsTriggerClick(val)
                      return
                    }
                    setRadiusMeters(val)
                    if (val !== '0') {
                      setProvince('ALL')
                      setDistrict('')
                      setViewportBounds(null)
                    }
                  }}
                  className="h-11 min-w-0 flex-1 cursor-pointer rounded-xl border border-surface-muted bg-surface-subtle px-2 text-micro font-bold text-primary outline-none hover:bg-surface-muted md:w-auto md:flex-none md:px-2.5"
                >
                  {RADIUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  aria-label="Lọc sân trống theo giờ"
                  onClick={() => setFilterAvailableSlot((prev) => !prev)}
                  className={cn(
                    'inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-micro font-bold sm:px-3',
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
                  aria-label="Lọc theo bộ môn"
                  onClick={() => setSportsPanelPref((prev) => !prev)}
                  className={cn(
                    'inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-micro font-bold lg:hidden',
                    selectedSport !== 'ALL' || isMobileSportsOpen
                      ? 'bg-booking text-on-brand hover:bg-booking-hover'
                      : 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
                  )}
                >
                  <SlidersHorizontal className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                  <span className="hidden sm:inline">
                    {selectedSport === 'ALL' ? 'Bộ môn' : SPORT_LABELS[selectedSport]}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setListPanelPref((prev) => !(prev ?? true))}
                  className={cn(
                    'hidden h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-micro font-bold md:inline-flex',
                    isDesktopListOpen
                      ? 'bg-booking text-on-brand hover:bg-booking-hover'
                      : 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
                  )}
                >
                  {isDesktopListOpen ? (
                    <PanelLeftClose className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                  ) : (
                    <PanelLeftOpen className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                  )}
                  <span>{isDesktopListOpen ? 'Ẩn danh sách' : 'Hiện danh sách'}</span>
                </button>
              </div>
            </div>

            {/* Hàng chip Tỉnh/Thành nổi trên bản đồ (ẩn thanh cuộn thô) */}
            <div className="pointer-events-auto flex w-full items-center gap-1.5 overflow-x-auto pr-1 [scrollbar-width:none] md:justify-center [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => handleSelectProvince('ALL')}
                className={cn(
                  'inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-micro font-bold shadow-md',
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
                    'inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-micro font-bold shadow-md',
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
                className="h-11 w-auto max-w-[130px] shrink-0 cursor-pointer truncate rounded-full bg-primary px-2.5 text-micro font-bold text-on-brand shadow-md outline-none hover:bg-primary/90"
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
              <div className="pointer-events-auto grid w-full max-w-2xl grid-cols-2 items-end gap-2 rounded-2xl border border-surface-muted/80 bg-surface/95 px-3 py-2.5 shadow-lg backdrop-blur-md sm:flex sm:w-fit sm:flex-wrap sm:gap-2.5 sm:px-3.5">
                <div className="col-span-2 sm:w-44">
                  <Input
                    label="Ngày muốn đá"
                    type="date"
                    min={getVietnamTodayIso()}
                    value={slotDate}
                    onChange={(e) => setSlotDate(e.target.value)}
                  />
                </div>
                <div className="sm:w-36">
                  <Input
                    label="Từ giờ"
                    type="time"
                    value={slotStartTime}
                    onChange={(e) => setSlotStartTime(e.target.value)}
                  />
                </div>
                <div className="sm:w-36">
                  <Input
                    label="Đến giờ"
                    type="time"
                    value={slotEndTime}
                    onChange={(e) => setSlotEndTime(e.target.value)}
                  />
                </div>
                {slotStartTime >= slotEndTime ? (
                  <p className="col-span-2 text-micro font-bold text-error sm:pb-2.5">
                    Giờ kết thúc phải sau giờ bắt đầu
                  </p>
                ) : isSelectedSlotInPast ? (
                  <p className="col-span-2 text-micro font-bold text-error sm:pb-2.5">
                    Khung giờ đã qua, vui lòng chọn giờ sau hiện tại hoặc ngày khác
                  </p>
                ) : (
                  <p className="col-span-2 text-micro text-booking sm:pb-2.5">
                    Còn trống {slotStartTime} - {slotEndTime}
                  </p>
                )}
              </div>
            ) : null}

            {isMapDirty ? (
              <button
                type="button"
                onClick={() => setCommitRequestId((prev) => prev + 1)}
                className="pointer-events-auto inline-flex h-11 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-surface-muted bg-surface px-3.5 text-micro font-bold text-primary shadow-md hover:bg-surface-subtle"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0 text-booking" strokeWidth={2} />
                <span>Tìm sân trong khu vực này</span>
              </button>
            ) : null}

            {viewportBounds !== null ? (
              <button
                type="button"
                onClick={() => setViewportBounds(null)}
                className="pointer-events-auto inline-flex h-11 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-booking/30 bg-booking-soft px-3.5 text-micro font-bold text-booking shadow-md hover:bg-surface"
              >
                <span>Đang lọc trong khung bản đồ</span>
                <X className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
              </button>
            ) : null}

            {district ? (
              <button
                type="button"
                onClick={() => setDistrict('')}
                className="pointer-events-auto inline-flex h-11 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-booking/30 bg-booking-soft px-3.5 text-micro font-bold text-booking shadow-md hover:bg-surface"
              >
                <span>Khu vực: {district}</span>
                <X className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
              </button>
            ) : null}
          </div>
        </div>

        {/* Không gian bên dưới thanh tìm kiếm: Danh sách bên trái & Bộ môn bên phải */}
        <div className="relative flex min-h-0 flex-1 items-start justify-between gap-3 px-2.5 pt-2 pb-3 sm:px-3 md:px-4">
          {/* Backdrop cho bottom sheet danh sách trên mobile */}
          {isMobileListOpen ? (
            <div
              aria-hidden="true"
              onClick={() => setListPanelPref(false)}
              className="pointer-events-auto fixed inset-0 z-[1170] bg-primary/35 md:hidden"
            />
          ) : null}

          {/* Danh sách cụm sân: bottom sheet trên mobile, floating panel bên trái trên tablet/desktop */}
          <section
            aria-label="Danh sách cụm sân"
            className={cn(
              'pointer-events-auto flex-col overflow-hidden bg-surface shadow-2xl md:static md:z-auto md:h-full md:w-[340px] md:rounded-2xl md:border md:border-surface-muted/80 md:bg-surface/95 md:shadow-xl md:backdrop-blur-md lg:w-[372px]',
              isMobileListOpen
                ? 'fixed inset-x-0 bottom-0 z-[1180] flex h-[68dvh] max-h-[78dvh] rounded-t-2xl'
                : listPanelPref === false
                  ? 'hidden'
                  : 'hidden md:flex',
            )}
          >
            {/* Thanh kéo trang trí trên mobile */}
            <div className="flex justify-center pt-2 pb-1 md:hidden">
              <span className="h-1 w-10 rounded-full bg-surface-muted" />
            </div>

            <div className="flex items-center justify-between gap-2 bg-surface-subtle px-3.5 py-2.5 sm:px-4 sm:py-3">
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

              <div className="flex shrink-0 items-center gap-1.5">
                <Select
                  aria-label="Sắp xếp danh sách sân"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as MapPinSortBy)}
                  className="h-9 w-[7.25rem] shrink-0 text-micro sm:w-32"
                >
                  <option value="most_courts">Nhiều sân</option>
                  <option value="distance" disabled={!coords}>
                    Gần nhất
                  </option>
                  <option value="rating">Đánh giá cao</option>
                  <option value="price_asc">Giá thấp nhất</option>
                </Select>
                <button
                  type="button"
                  aria-label="Đóng danh sách sân"
                  onClick={() => setListPanelPref(false)}
                  className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg bg-surface-subtle text-secondary hover:bg-surface-muted hover:text-primary md:hidden"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] [scrollbar-width:thin] sm:p-3">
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
                          if (typeof window !== 'undefined' && window.innerWidth < 768) {
                            setListPanelPref(false)
                          }
                          setCenterOverride({
                            lat: venue.latitude,
                            lng: venue.longitude,
                            zoom: Math.max(mapZoom, 14),
                            key: Date.now(),
                          })
                        }}
                        className={cn(
                          'flex cursor-pointer flex-col gap-2 rounded-xl border p-2.5 hover:border-booking/60 hover:bg-surface-subtle sm:gap-2.5 sm:p-3',
                          activeVenueId === venue.id
                            ? 'border-booking bg-booking-soft/50'
                            : 'border-surface-muted bg-surface',
                        )}
                      >
                        <div className="flex gap-2.5 sm:gap-3">
                          <div className="relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-lg bg-surface-muted sm:h-20 sm:w-20">
                            <Image
                              src={thumbUrl}
                              alt={venue.name}
                              fill
                              unoptimized={thumbUrl.startsWith('http')}
                              sizes="80px"
                              className="object-cover"
                            />
                            <span className="absolute right-1 bottom-1 left-1 truncate rounded bg-primary/85 px-1 py-0.5 text-center font-mono text-[10px] font-bold text-on-brand sm:px-1.5 sm:text-[11px]">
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
                          <div className="flex min-w-0 items-center gap-2">
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${venue.latitude},${venue.longitude}`}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`Mở ${venue.name} trên Google Maps`}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-secondary hover:bg-surface-muted hover:text-primary"
                            >
                              <ExternalLink className="h-4 w-4" strokeWidth={1.75} />
                            </a>
                            <span className="truncate font-mono text-label font-bold text-booking">
                              {venue.minPricePerHour
                                ? `Từ ${formatVnd(venue.minPricePerHour)}/h`
                                : 'Liên hệ'}
                            </span>
                          </div>

                          <Button
                            type="button"
                            variant="booking"
                            className="h-11 shrink-0 rounded-lg px-3.5 text-micro"
                            onClick={(e) => {
                              e.stopPropagation()
                              if (typeof window !== 'undefined' && window.innerWidth < 768) {
                                setListPanelPref(false)
                              }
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
                        className="h-11 px-3 text-micro"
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

          {/* Spacer đẩy bảng bộ môn sang phải khi danh sách đang đóng */}
          <div className="hidden flex-1 md:block" />

          {/* Bảng lọc bộ môn nổi bên phải (desktop >= lg) & bottom sheet (mobile/tablet < lg) */}
          {activeVenueId === null ? (
            <div className="pointer-events-none flex min-h-0 max-h-full flex-col items-end self-stretch lg:pb-0">
              {/* Pill mở lại bảng bộ môn khi bị thu gọn trên desktop >= lg */}
              <div
                className={cn(
                  'pointer-events-auto hidden items-center gap-1 rounded-full shadow-lg',
                  sportsPanelPref === false ? 'lg:inline-flex' : 'lg:hidden',
                  selectedSport !== 'ALL'
                    ? 'bg-booking text-on-brand'
                    : 'border border-surface-muted/80 bg-surface/95 text-primary backdrop-blur-md hover:bg-surface',
                )}
              >
                <button
                  type="button"
                  onClick={() => setSportsPanelPref(true)}
                  className="inline-flex h-11 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-micro font-bold"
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
                    className="mr-1.5 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full hover:bg-surface/20"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>
                ) : null}
              </div>

              {/* Backdrop khi mở bộ lọc môn trên mobile/tablet */}
              {isMobileSportsOpen ? (
                <div
                  aria-hidden="true"
                  onClick={() => setSportsPanelPref(false)}
                  className="pointer-events-auto fixed inset-0 z-[1170] bg-primary/35 lg:hidden"
                />
              ) : null}

              <aside
                aria-label="Lọc theo môn thể thao"
                className={cn(
                  'pointer-events-auto min-h-0 flex-col overflow-hidden bg-surface shadow-2xl lg:static lg:z-auto lg:max-h-full lg:w-[220px] lg:rounded-2xl lg:border lg:border-surface-muted/80 lg:bg-surface/95 lg:shadow-xl lg:backdrop-blur-md',
                  isMobileSportsOpen
                    ? 'fixed inset-x-0 bottom-0 z-[1180] flex max-h-[75dvh] rounded-t-2xl lg:flex'
                    : sportsPanelPref === false
                      ? 'hidden'
                      : 'hidden lg:flex',
                )}
              >
                <div className="flex shrink-0 justify-center pt-2 pb-1 lg:hidden">
                  <span className="h-1 w-10 rounded-full bg-surface-muted" />
                </div>

                <div className="flex shrink-0 items-center justify-between gap-2 bg-surface-subtle px-4 py-2.5 lg:px-3.5">
                  <div className="flex items-center gap-1.5">
                    <SlidersHorizontal
                      className="h-3.5 w-3.5 text-booking"
                      strokeWidth={2}
                    />
                    <h2 className="text-body-bold font-bold text-primary lg:text-micro">
                      Bộ môn
                    </h2>
                  </div>
                  <button
                    type="button"
                    aria-label="Thu gọn bảng bộ môn"
                    onClick={() => setSportsPanelPref(false)}
                    className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-secondary hover:bg-surface-muted hover:text-primary"
                  >
                    <PanelRightClose className="hidden h-4 w-4 lg:block" strokeWidth={1.75} />
                    <X className="h-4 w-4 lg:hidden" strokeWidth={1.75} />
                  </button>
                </div>

                <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain p-3 [scrollbar-width:thin] lg:p-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSport('ALL')
                      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                        setSportsPanelPref(false)
                      }
                    }}
                    className={cn(
                      'flex h-11 w-full shrink-0 cursor-pointer items-center justify-between gap-2 rounded-xl px-3 text-micro font-bold lg:px-2.5',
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
                    <div className="flex shrink-0 flex-col gap-1 py-0.5">
                      <Skeleton className="h-9 w-full lg:h-8" rounded="lg" />
                      <Skeleton className="h-9 w-full lg:h-8" rounded="lg" />
                      <Skeleton className="h-9 w-full lg:h-8" rounded="lg" />
                    </div>
                  ) : (
                    (metaQuery.data?.sports ?? []).map((s) => {
                      const isActive = selectedSport === s.sportType
                      const isEmpty = s.venueCount === 0
                      return (
                        <button
                          key={s.sportType}
                          type="button"
                          onClick={() => {
                            setSelectedSport(s.sportType)
                            if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                              setSportsPanelPref(false)
                            }
                          }}
                          className={cn(
                            'flex h-11 w-full shrink-0 cursor-pointer items-center justify-between gap-2 rounded-xl px-3 text-micro font-bold lg:px-2.5',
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

                <div className="shrink-0 bg-surface-subtle p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:p-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={onlyOpenNow}
                    onClick={() => setOnlyOpenNow((prev) => !prev)}
                    className={cn(
                      'flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 text-micro font-bold lg:px-2.5',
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
                  <button
                    type="button"
                    role="switch"
                    aria-checked={onlyWithProducts}
                    onClick={() => setOnlyWithProducts((prev) => !prev)}
                    className={cn(
                      'mt-1 flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 text-micro font-bold lg:px-2.5',
                      onlyWithProducts
                        ? 'bg-shop-soft text-shop'
                        : 'text-secondary hover:bg-surface-subtle hover:text-primary',
                    )}
                  >
                    <span className="truncate">Có thuê đồ / nước</span>
                    <span
                      className={cn(
                        'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                        onlyWithProducts
                          ? 'border-shop bg-shop text-on-brand'
                          : 'border-secondary/40 bg-surface',
                      )}
                    >
                      {onlyWithProducts ? <Check className="h-3 w-3" strokeWidth={2.5} /> : null}
                    </span>
                  </button>
                </div>
              </aside>
            </div>
          ) : null}
        </div>
      </div>

      {/* Nút nổi dưới giữa trên mobile để mở danh sách cụm sân bằng một chạm */}
      {!isMobileListOpen && !isMobileSportsOpen && activeVenueId === null ? (
        <button
          type="button"
          onClick={() => setListPanelPref(true)}
          className="fixed bottom-6 left-1/2 z-[1000] inline-flex h-11 -translate-x-1/2 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full bg-primary px-4 text-micro font-bold text-on-brand shadow-xl hover:bg-primary/90 md:hidden"
        >
          <List className="h-4 w-4 shrink-0" strokeWidth={2} />
          <span>
            Xem <span className="font-mono tabular-nums">{totalVenuesFound}</span> cụm sân
          </span>
        </button>
      ) : null}

      <MapVenueDrawer
        key={activeVenueId ?? 'closed'}
        venueId={activeVenueId}
        userCoords={coords}
        initialDate={slotDate}
        onClose={() => setActiveVenueId(null)}
      />

      <Modal
        open={gpsConsentOpen}
        onClose={() => {
          if (!updatePrivacyMutation.isPending) handleDeclineGpsConsent()
        }}
        title="Cho phép truy cập vị trí GPS"
        description="Giải thích quyền riêng tư trước khi sử dụng tính năng Tìm sân gần tôi."
        maxWidthClassName="max-w-[30rem]"
        footer={
          <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              disabled={updatePrivacyMutation.isPending}
              onClick={handleDeclineGpsConsent}
              className="w-full sm:w-auto"
            >
              Không đồng ý
            </Button>
            <Button
              type="button"
              variant="booking"
              isLoading={updatePrivacyMutation.isPending}
              loadingText="Đang lưu quyền..."
              onClick={() => void handleAcceptGpsConsent()}
              leftIcon={<LocateFixed className="h-4 w-4" strokeWidth={1.75} />}
              className="w-full sm:w-auto"
            >
              Đồng ý &amp; Định vị
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3 text-body text-primary">
          <p>
            DatSanVN sử dụng tọa độ GPS từ thiết bị của bạn để xác định vị trí hiện
            tại, tính khoảng cách chính xác đến từng cụm sân và lọc sân theo bán kính
            bạn chọn.
          </p>
          <div className="rounded-lg bg-surface-subtle p-4 text-micro text-secondary">
            <p>
              Nếu chọn <strong className="text-primary">Không đồng ý</strong>, hệ
              thống sẽ không kích hoạt định vị GPS. Bạn vẫn có thể chọn Tỉnh/Thành
              phố, nhập từ khóa khu vực hoặc di chuyển bản đồ thủ công.
            </p>
          </div>
          <p className="text-micro text-secondary">
            Xem chi tiết cách xử lý dữ liệu tại{' '}
            <Link
              href="/chinh-sach-bao-mat"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-booking underline hover:text-booking-hover"
            >
              Chính sách bảo mật (Luật 91/2025/QH15)
            </Link>
            .
          </p>
        </div>
      </Modal>
    </main>
  )
}
