'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Clock,
  ExternalLink,
  MapPin,
  Navigation,
  Phone,
  ShoppingBag,
  Star,
  X,
} from 'lucide-react'
import { Badge, Button, Input, Skeleton, Tabs, getButtonClassName } from '@/components/ui'
import { formatVnd, getVietnamTodayIso } from '@/lib/format'
import { ApiClientError, createIdempotencyKey, getApiErrorMessage } from '@/lib/api'
import { getAnalyticsSessionId, getUtmAttribution, trackEvent } from '@/lib/tracking'
import { useMe } from '@/features/identity/hooks/use-auth'
import { useToast } from '@/providers/toast-provider'
import { useVenueAvailability } from '../hooks/use-venue-availability'
import { createBooking } from '../services/booking.service'
import { getMapVenueDetail } from '../services/venue.service'
import { filterValidContiguousSlots, SlotPicker } from './slot-picker'
import type { AvailabilitySlot, CourtAvailabilityItem } from '@/types/booking'

interface MapVenueDrawerProps {
  venueId: number | null
  userCoords: { lat: number; lng: number } | null
  initialDate?: string
  onClose: () => void
}

export function MapVenueDrawer({
  venueId,
  userCoords,
  initialDate,
  onClose,
}: MapVenueDrawerProps) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const { data: me } = useMe()
  const [selectedDate, setSelectedDate] = useState<string>(
    () => initialDate || getVietnamTodayIso(),
  )
  const [activeTab, setActiveTab] = useState<'booking' | 'products'>('booking')
  const [selectedCourt, setSelectedCourt] = useState<CourtAvailabilityItem | null>(null)
  const [selectedSlots, setSelectedSlots] = useState<AvailabilitySlot[]>([])
  const trackedVenueIdRef = useRef<number | null>(null)
  const idempotencyKeyRef = useRef<string | null>(null)
  const getSubmissionKey = () => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createIdempotencyKey()
    }
    return idempotencyKeyRef.current
  }

  useEffect(() => {
    idempotencyKeyRef.current = null
  }, [venueId])

  // Escape để đóng drawer
  useEffect(() => {
    if (venueId === null) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [venueId, onClose])

  const detailQuery = useQuery({
    queryKey: ['venues', 'map-detail', venueId, userCoords?.lat, userCoords?.lng],
    enabled: venueId !== null,
    queryFn: () =>
      getMapVenueDetail(venueId!, {
        lat: userCoords?.lat,
        lng: userCoords?.lng,
      }),
  })

  const availabilityQuery = useVenueAvailability(venueId ?? undefined, {
    date: selectedDate,
    slotDurationMinutes: 60,
  })

  const bookingMutation = useMutation({
    mutationFn: (payload: Parameters<typeof createBooking>[0]) =>
      createBooking(payload, getSubmissionKey()),
    onSuccess: (booking) => {
      idempotencyKeyRef.current = null
      void queryClient.invalidateQueries({ queryKey: ['bookings', 'mine'] })
      showToast('Đã giữ chỗ sân trong 10 phút. Đang chuyển tới thanh toán...', 'success')
      router.push(`/tai-khoan/bookings/${booking.bookingCode}`)
    },
    onError: (err) => {
      if (err instanceof ApiClientError && err.statusCode === 401) {
        const nextPath = detailQuery.data ? `/san/${detailQuery.data.slug}` : '/san'
        router.push(`/login?next=${encodeURIComponent(nextPath)}`)
        return
      }
      showToast(getApiErrorMessage(err, 'Không thể đặt sân lúc này'), 'error')
    },
  })

  const detail = detailQuery.data

  useEffect(() => {
    if (!detail || trackedVenueIdRef.current === detail.id) return
    trackedVenueIdRef.current = detail.id
    void trackEvent({
      eventType: 'VIEW_VENUE',
      pageUrl: `/san/${detail.slug}`,
      targetEntityType: 'Venue',
      targetEntityId: detail.id,
      searchDistrict: detail.district,
    })
  }, [detail])

  if (venueId === null) {
    return null
  }
  const coverUrl = detail?.imageUrls[0] || '/images/hero-sports.png'
  const activeCourtFromQuery = availabilityQuery.data?.courts.find(
    (c) => c.courtId === selectedCourt?.courtId,
  )
  const validSelectedSlots = filterValidContiguousSlots(selectedSlots, activeCourtFromQuery)
  const startTime = validSelectedSlots[0]?.startTime
  const endTime = validSelectedSlots[validSelectedSlots.length - 1]?.endTime
  const totalSelectedPrice = validSelectedSlots.reduce(
    (sum, s) => sum + Number(s.price),
    0,
  )

  const handleConfirmQuickBooking = async () => {
    if (!me) {
      const nextPath = detail ? `/san/${detail.slug}` : '/san'
      router.push(`/login?next=${encodeURIComponent(nextPath)}`)
      return
    }
    if (validSelectedSlots.length !== selectedSlots.length) {
      setSelectedSlots(validSelectedSlots)
      showToast('Một số khung giờ bạn chọn vừa được đặt, vui lòng chọn lại', 'error')
      return
    }
    if (!selectedCourt || !startTime || !endTime) return
    await trackEvent({
      eventType: 'BEGIN_CHECKOUT',
      pageUrl: '/san',
      targetEntityType: 'Court',
      targetEntityId: selectedCourt.courtId,
      searchDistrict: detail?.district,
    })
    const utm = getUtmAttribution()
    bookingMutation.mutate({
      courtId: selectedCourt.courtId,
      bookingDate: selectedDate,
      startTime,
      endTime,
      sessionId: getAnalyticsSessionId(),
      ...utm,
    })
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={detail?.name ?? 'Chi tiết cụm sân'}
      onClick={onClose}
      className="fixed inset-0 z-[1200] flex justify-end bg-primary/40"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-xl flex-col bg-surface shadow-xl"
      >
        <div className="flex items-center justify-between gap-2 bg-surface-subtle px-4 py-3 sm:px-5 sm:py-4">
          <div className="min-w-0">
            <p className="text-micro text-secondary">Chi tiết cụm sân</p>
            <h2 className="truncate text-body-bold font-bold text-primary sm:text-h2">
              {detail?.name ?? 'Đang tải thông tin...'}
            </h2>
          </div>
          <Button
            type="button"
            variant="secondary"
            aria-label="Đóng chi tiết cụm sân"
            className="h-11 w-11 shrink-0 p-0"
            onClick={onClose}
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5">
          {detailQuery.isLoading ? (
            <div className="flex flex-col gap-4">
              <Skeleton className="h-44 w-full" rounded="lg" />
              <Skeleton className="h-24 w-full" rounded="lg" />
              <Skeleton className="h-48 w-full" rounded="lg" />
            </div>
          ) : detailQuery.isError || !detail ? (
            <div className="rounded-lg bg-error-soft p-4 text-micro text-error">
              {detailQuery.error instanceof Error
                ? detailQuery.error.message
                : 'Không thể tải thông tin cụm sân.'}
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              <div className="relative h-44 w-full overflow-hidden rounded-lg bg-surface-muted">
                <Image
                  src={coverUrl}
                  alt={detail.name}
                  fill
                  unoptimized={coverUrl.startsWith('http')}
                  sizes="(max-width: 640px) 100vw, 540px"
                  className="object-cover"
                />
                <div className="absolute top-3 left-3 flex flex-wrap gap-2">
                  <Badge variant={detail.isOpenNow ? 'success' : 'neutral'}>
                    {detail.isOpenNow ? 'Đang mở cửa' : 'Ngoài giờ mở cửa'}
                  </Badge>
                  {detail.distanceKm !== null ? (
                    <Badge variant="neutral">
                      <span className="font-mono">{detail.distanceKm} km</span>
                    </Badge>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="inline-flex items-start gap-2 text-micro text-secondary">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-booking" strokeWidth={1.75} />
                    <span>{detail.fullAddress}</span>
                  </p>
                  <span className="inline-flex shrink-0 items-center gap-1 font-mono text-label font-bold text-primary">
                    <Star className="h-4 w-4 text-shop" strokeWidth={1.75} />
                    {detail.averageRating.toFixed(1)} ({detail.reviewCount})
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-micro text-secondary">
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <Clock className="h-4 w-4 text-booking" strokeWidth={1.75} />
                    {detail.openTime} - {detail.closeTime}
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <Phone className="h-4 w-4 text-booking" strokeWidth={1.75} />
                    {detail.phoneNumber}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap gap-2">
                  <a
                    href={detail.googleMapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={getButtonClassName({
                      variant: 'secondary',
                      className: 'px-3 text-micro',
                    })}
                  >
                    <Navigation className="h-4 w-4" strokeWidth={1.75} />
                    <span>Chỉ đường Google Maps</span>
                  </a>
                  <Link
                    href={`/san/${detail.slug}`}
                    className={getButtonClassName({
                      variant: 'secondary',
                      className: 'px-3 text-micro',
                    })}
                  >
                    <ExternalLink className="h-4 w-4" strokeWidth={1.75} />
                    <span>Trang chi tiết sân</span>
                  </Link>
                </div>
              </div>

              <Tabs
                value={activeTab}
                onChange={(val) => setActiveTab(val as 'booking' | 'products')}
                items={[
                  { value: 'booking', label: `Đặt sân (${detail.courts.length})` },
                  {
                    value: 'products',
                    label: `Quầy đồ & Thuê (${detail.productSummary.total})`,
                  },
                ]}
              />

              {activeTab === 'booking' ? (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-end sm:justify-between sm:gap-3">
                    <div className="w-full sm:w-48">
                      <Input
                        label="Chọn ngày đá"
                        type="date"
                        min={getVietnamTodayIso()}
                        value={selectedDate}
                        onChange={(e) => {
                          idempotencyKeyRef.current = null
                          setSelectedDate(e.target.value)
                          setSelectedCourt(null)
                          setSelectedSlots([])
                        }}
                      />
                    </div>
                    <p className="text-micro text-secondary">
                      Bấm chọn các khung giờ liên tiếp để đặt
                    </p>
                  </div>

                  {availabilityQuery.isLoading ? (
                    <Skeleton className="h-48 w-full" rounded="lg" />
                  ) : availabilityQuery.isError ? (
                    <div className="rounded-lg bg-error-soft p-3 text-micro text-error">
                      Không thể tải lịch trống của sân.
                    </div>
                  ) : (
                    <SlotPicker
                      courts={availabilityQuery.data?.courts ?? []}
                      selectedCourtId={selectedCourt?.courtId ?? null}
                      selectedSlots={validSelectedSlots}
                      compact
                      onSelectRange={(court, slots) => {
                        const hadNoSelection = selectedSlots.length === 0
                        idempotencyKeyRef.current = null
                        setSelectedCourt(court)
                        setSelectedSlots(slots)
                        if (hadNoSelection && slots.length >= 1) {
                          void trackEvent({
                            eventType: 'ADD_TO_CART',
                            pageUrl: '/san',
                            targetEntityType: 'Court',
                            targetEntityId: court.courtId,
                            searchDistrict: detail?.district,
                          })
                        }
                      }}
                    />
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {detail.products.length === 0 ? (
                    <div className="rounded-lg bg-surface-subtle p-6 text-center text-micro text-secondary">
                      Cụm sân chưa cấu hình quầy nước hoặc cho thuê dụng cụ.
                    </div>
                  ) : (
                    detail.products.map((prod) => (
                      <div
                        key={prod.venueProductId}
                        className="flex items-center justify-between gap-3 rounded-lg bg-surface-subtle p-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-body-bold font-bold text-primary">
                            {prod.name}
                          </p>
                          <p className="text-micro text-secondary">
                            {prod.brandName} • {prod.shopName}
                          </p>
                        </div>
                        <div className="shrink-0 text-right font-mono text-label font-bold">
                          {prod.canBuyAtVenue ? (
                            <p className="text-shop">
                              Mua {formatVnd(prod.effectiveSalePrice)}
                            </p>
                          ) : null}
                          {prod.canRentAtVenue && prod.rentalPricePerSlot ? (
                            <p className="text-booking">
                              Thuê {formatVnd(prod.rentalPricePerSlot)}/ca
                            </p>
                          ) : null}
                        </div>
                      </div>
                    ))
                  )}
                  {detail.products.length > 0 ? (
                    <Link
                      href={`/san/${detail.slug}`}
                      className={getButtonClassName({ variant: 'shop' })}
                    >
                      <ShoppingBag className="h-4 w-4" strokeWidth={1.75} />
                      <span>Đặt mua / thuê tại trang chi tiết sân</span>
                    </Link>
                  ) : null}
                </div>
              )}
            </div>
          )}
        </div>

        {activeTab === 'booking' &&
        selectedCourt &&
        validSelectedSlots.length > 0 &&
        startTime &&
        endTime ? (
          <div className="flex items-center justify-between gap-3 bg-surface-subtle px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-4">
            <div className="min-w-0">
              <p className="truncate text-label font-bold text-primary">
                {selectedCourt.name} ({startTime} - {endTime})
              </p>
              <p className="font-mono text-body-bold font-bold tabular-nums text-booking">
                {formatVnd(totalSelectedPrice.toString())}
              </p>
            </div>
            <Button
              type="button"
              variant="booking"
              size="cta"
              className="shrink-0"
              disabled={bookingMutation.isPending}
              onClick={() => void handleConfirmQuickBooking()}
            >
              {bookingMutation.isPending ? 'Đang giữ chỗ...' : 'Đặt sân ngay'}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
