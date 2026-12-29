'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CalendarDays, Clock, MapPin, Phone, Star } from 'lucide-react'
import { Badge, Button, EmptyState, Skeleton } from '@/components/ui'
import { createIdempotencyKey, getApiErrorMessage } from '@/lib/api'
import { formatDateVi, formatTimeShort, formatVnd, getVietnamTodayIso } from '@/lib/format'
import { getAnalyticsSessionId, getUtmAttribution, trackEvent } from '@/lib/tracking'
import { useMe } from '@/features/identity/hooks/use-auth'
import { validateVoucher } from '@/features/engage-promo/services/voucher.service'
import { VoucherPickerInput } from '@/features/engage-promo/components/voucher-picker-input'
import { ReviewSection } from '@/features/engage-promo/components/review-section'
import { SupportChatButton } from '@/features/engage-promo/components/support-chat-button'
import { ShareButton } from '@/features/engage-promo/components/share-button'
import { VenueProductTab } from '@/features/marketplace/components/venue-product-tab'
import { VietQrPaymentModal } from '@/features/match-payment/components/viet-qr-payment-modal'
import { useToast } from '@/providers/toast-provider'
import { useVenueAvailability } from '../hooks/use-venue-availability'
import { SPORT_OPTIONS } from '../schemas/booking.schema'
import { createBooking } from '../services/booking.service'
import { getVenueBySlug } from '../services/venue.service'
import { filterValidContiguousSlots, SlotPicker } from './slot-picker'
import type {
  AvailabilitySlot,
  BookingItem,
  CourtAvailabilityItem,
  SportType,
} from '@/types/booking'
import type { VoucherValidationData } from '@/types/promo'

export function VenueDetailView({ slug }: { slug: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const { data: me } = useMe()
  const trackedVenueIdRef = useRef<number | null>(null)
  const idempotencyKeyRef = useRef<string | null>(null)
  const getSubmissionKey = () => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createIdempotencyKey()
    }
    return idempotencyKeyRef.current
  }

  const [date, setDate] = useState<string>(() => getVietnamTodayIso())
  const [sportType, setSportType] = useState<SportType | ''>('')
  const [slotDurationMinutes, setSlotDurationMinutes] = useState<30 | 60>(60)
  const [selectedCourt, setSelectedCourt] = useState<CourtAvailabilityItem | null>(null)
  const [selectedSlots, setSelectedSlots] = useState<AvailabilitySlot[]>([])
  const [voucherCode, setVoucherCode] = useState('')
  const [voucherPreview, setVoucherPreview] = useState<VoucherValidationData | null>(null)
  const [customerNote, setCustomerNote] = useState('')
  const [createdBooking, setCreatedBooking] = useState<BookingItem | null>(null)
  const [paymentModalOpen, setPaymentModalOpen] = useState(false)
  const [selectedImgIdx, setSelectedImgIdx] = useState(0)

  const venueQuery = useQuery({
    queryKey: ['venue', 'detail', slug],
    queryFn: () => getVenueBySlug(slug),
  })

  const venue = venueQuery.data

  useEffect(() => {
    if (!venue || trackedVenueIdRef.current === venue.id) return
    trackedVenueIdRef.current = venue.id
    void trackEvent({
      eventType: 'VIEW_VENUE',
      pageUrl: `/san/${slug}`,
      targetEntityType: 'Venue',
      targetEntityId: venue.id,
      searchDistrict: venue.district,
    })
  }, [venue, slug])

  const availabilityQuery = useVenueAvailability(venue?.id, {
    date,
    sportType: sportType || undefined,
    slotDurationMinutes,
  })

  const handleSelectRange = (court: CourtAvailabilityItem, slots: AvailabilitySlot[]) => {
    const hadNoSelection = selectedSlots.length === 0
    idempotencyKeyRef.current = null
    setSelectedCourt(slots.length > 0 ? court : null)
    setSelectedSlots(slots)
    setVoucherPreview(null)
    if (hadNoSelection && slots.length >= 1) {
      void trackEvent({
        eventType: 'ADD_TO_CART',
        pageUrl: `/san/${slug}`,
        targetEntityType: 'Court',
        targetEntityId: court.courtId,
        searchDistrict: venue?.district,
      })
    }
  }

  const activeCourtFromQuery = availabilityQuery.data?.courts.find(
    (c) => c.courtId === selectedCourt?.courtId,
  )
  const validSelectedSlots = filterValidContiguousSlots(selectedSlots, activeCourtFromQuery)

  const slotStartTime = validSelectedSlots[0]?.startTime ?? ''
  const slotEndTime = validSelectedSlots[validSelectedSlots.length - 1]?.endTime ?? ''

  const estimatedSubtotal = validSelectedSlots.reduce(
    (sum, s) => sum + BigInt(Math.round(Number(s.price || 0))),
    BigInt(0),
  )

  const validateVoucherMutation = useMutation({
    mutationFn: (codeOverride?: string) => {
      const codeToCheck = (codeOverride ?? voucherCode).trim().toUpperCase()
      return validateVoucher({
        code: codeToCheck,
        targetType: 'BOOKING',
        orderAmount: estimatedSubtotal.toString(),
        slotStartTime,
        slotEndTime,
      })
    },
    onSuccess: (data) => {
      setVoucherPreview(data)
      showToast(`Áp dụng mã ${data.code} thành công`, 'success')
    },
    onError: (err) => {
      setVoucherPreview(null)
      const msg = getApiErrorMessage(err, 'Mã voucher không hợp lệ')
      showToast(msg, 'error')
    },
  })

  const createBookingMutation = useMutation({
    mutationFn: () => {
      const utm = getUtmAttribution()
      return createBooking(
        {
          courtId: selectedCourt!.courtId,
          bookingDate: date,
          startTime: slotStartTime,
          endTime: slotEndTime,
          voucherCode: voucherPreview?.code || undefined,
          customerNote: customerNote.trim() || undefined,
          sessionId: getAnalyticsSessionId(),
          ...utm,
        },
        getSubmissionKey(),
      )
    },
    onSuccess: (booking) => {
      idempotencyKeyRef.current = null
      void queryClient.invalidateQueries({ queryKey: ['bookings', 'mine'] })
      setCreatedBooking(booking)
      setPaymentModalOpen(true)
      setSelectedCourt(null)
      setSelectedSlots([])
      void availabilityQuery.refetch()
      showToast('Đã giữ chỗ ca sân trong 10 phút', 'success')
    },
    onError: (err) => {
      const msg =
        getApiErrorMessage(err, 'Không thể giữ chỗ ca sân lúc này')
      showToast(msg, 'error')
    },
  })

  const handleHoldBooking = async () => {
    if (!me) {
      router.push(`/login?next=${encodeURIComponent(`/san/${slug}`)}`)
      return
    }
    if (validSelectedSlots.length !== selectedSlots.length) {
      setSelectedSlots(validSelectedSlots)
      setVoucherPreview(null)
      showToast('Một số khung giờ bạn chọn vừa được đặt, vui lòng chọn lại', 'error')
      return
    }
    if (!selectedCourt || validSelectedSlots.length === 0) return
    await trackEvent({
      eventType: 'BEGIN_CHECKOUT',
      pageUrl: `/san/${slug}`,
      targetEntityType: 'Court',
      targetEntityId: selectedCourt.courtId,
      searchDistrict: venue?.district,
    })
    createBookingMutation.mutate()
  }

  if (venueQuery.isLoading) {
    return (
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
        <Skeleton className="h-64 w-full" rounded="lg" />
        <Skeleton className="h-96 w-full" rounded="lg" />
      </main>
    )
  }

  if (venueQuery.isError || !venue) {
    return (
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
        <EmptyState
          title="Không tìm thấy cụm sân"
          description={
            getApiErrorMessage(venueQuery.error, 'Cụm sân không tồn tại hoặc đã ngừng hoạt động.')
          }
          action={
            <Link href="/san">
              <Button variant="booking">Quay lại tìm sân</Button>
            </Link>
          }
        />
      </main>
    )
  }

  const galleryImages =
    venue.imageUrls.length > 0 ? venue.imageUrls : ['/images/venue-football.png']
  const activeImgIdx =
    selectedImgIdx < galleryImages.length ? selectedImgIdx : 0
  const coverUrl = galleryImages[activeImgIdx]

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
      <div>
        <Link
          href="/san"
          className="inline-flex items-center gap-1.5 text-label font-bold text-secondary hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          <span>Quay lại danh sách sân</span>
        </Link>
      </div>

      <section className="grid grid-cols-1 gap-6 rounded-lg bg-surface p-4 sm:p-6 lg:grid-cols-12">
        <div className="flex flex-col gap-3 lg:col-span-5">
          <div className="relative aspect-[16/9] overflow-hidden rounded-lg bg-surface-muted">
            <Image
              src={coverUrl}
              alt={venue.name}
              fill
              unoptimized={coverUrl.startsWith('http')}
              sizes="(max-width: 1024px) 100vw, 40vw"
              className="object-cover"
            />
          </div>
          {galleryImages.length > 1 ? (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {galleryImages.map((url, idx) => (
                <button
                  key={`${url}-${idx}`}
                  type="button"
                  aria-label={`Xem ảnh sân ${idx + 1}`}
                  aria-pressed={idx === activeImgIdx}
                  onClick={() => setSelectedImgIdx(idx)}
                  className={`relative h-14 w-20 shrink-0 cursor-pointer overflow-hidden rounded-md bg-surface-muted ${
                    idx === activeImgIdx
                      ? 'ring-2 ring-booking'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  <Image
                    src={url}
                    alt={`${venue.name} ${idx + 1}`}
                    fill
                    unoptimized={url.startsWith('http')}
                    sizes="80px"
                    className="object-cover"
                  />
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex flex-col justify-between gap-4 lg:col-span-7">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="success">{venue.district}, {venue.province}</Badge>
              <span className="inline-flex items-center gap-1 font-mono text-label font-bold tabular-nums text-primary">
                <Star className="h-4 w-4 text-shop" strokeWidth={1.75} />
                {Number(venue.averageRating || 0).toFixed(1)} ({venue.reviewCount} đánh giá)
              </span>
            </div>

            <h1 className="text-h2 font-bold text-primary md:text-h1">{venue.name}</h1>
            <p className="text-body text-secondary">{venue.description}</p>

            <div className="grid grid-cols-1 gap-3 rounded-lg bg-surface-subtle p-4 sm:grid-cols-3">
              <div className="flex items-center gap-2 text-micro text-primary">
                <MapPin className="h-4 w-4 shrink-0 text-booking" strokeWidth={1.75} />
                <span>{venue.fullAddress}</span>
              </div>
              <div className="flex items-center gap-2 text-micro text-primary">
                <Clock className="h-4 w-4 shrink-0 text-booking" strokeWidth={1.75} />
                <span className="font-mono font-bold tabular-nums">
                  {formatTimeShort(venue.openTime)} - {formatTimeShort(venue.closeTime)}
                </span>
              </div>
              <div className="flex items-center gap-2 text-micro text-primary">
                <Phone className="h-4 w-4 shrink-0 text-booking" strokeWidth={1.75} />
                <span className="font-mono font-bold tabular-nums">{venue.phoneNumber}</span>
              </div>
            </div>
          </div>

          {venue.amenities.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {venue.amenities.map((item) => (
                  <Badge key={item} variant="neutral">
                    {item}
                  </Badge>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ShareButton
                  path={`/san/${venue.slug}`}
                  campaign={`share_san_${venue.slug}`}
                  content="venue_detail"
                />
                <SupportChatButton
                  chatType="VENUE_SUPPORT"
                  venueId={venue.id}
                  label="Chat với chủ sân"
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <ShareButton
                path={`/san/${venue.slug}`}
                campaign={`share_san_${venue.slug}`}
                content="venue_detail"
              />
              <SupportChatButton
                chatType="VENUE_SUPPORT"
                venueId={venue.id}
                label="Chat với chủ sân"
              />
            </div>
          )}
        </div>
      </section>

      {createdBooking && !paymentModalOpen ? (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-booking-soft p-4">
          <div>
            <p className="text-body-bold font-bold text-booking">
              Đang giữ chỗ mã <span className="font-mono">{createdBooking.bookingCode}</span>
            </p>
            <p className="text-micro text-primary">
              Vui lòng hoàn tất thanh toán trong thời gian giữ chỗ để nhận vé QR check-in.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="booking" onClick={() => setPaymentModalOpen(true)}>
              Thanh toán ngay
            </Button>
            <Link href={`/tai-khoan/bookings/${createdBooking.bookingCode}`}>
              <Button variant="secondary">Xem chi tiết</Button>
            </Link>
          </div>
        </section>
      ) : null}

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-[8fr_4fr]">
        <div className="flex flex-col gap-4 rounded-lg bg-surface p-4 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-h2 font-bold text-primary">Chọn khung giờ trống</h2>
              <p className="mt-1 text-micro text-secondary">
                Giá hiển thị trực tiếp theo từng khung giờ. Có thể chọn nhiều ô liên tiếp trên cùng 1 sân.
              </p>
            </div>

            <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap">
              <label className="flex flex-col gap-1">
                <span className="text-micro font-bold text-secondary">Ngày đặt</span>
                <input
                  type="date"
                  value={date}
                  min={getVietnamTodayIso()}
                  onChange={(e) => {
                    idempotencyKeyRef.current = null
                    setDate(e.target.value)
                    setSelectedCourt(null)
                    setSelectedSlots([])
                  }}
                  className="h-11 w-full rounded-md border border-outline bg-surface px-3 font-mono text-body tabular-nums text-primary sm:w-auto"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-micro font-bold text-secondary">Bộ môn</span>
                <select
                  value={sportType}
                  onChange={(e) => {
                    idempotencyKeyRef.current = null
                    setSportType(e.target.value as SportType | '')
                    setSelectedCourt(null)
                    setSelectedSlots([])
                  }}
                  className="h-11 w-full rounded-md border border-outline bg-surface px-3 text-body text-primary sm:w-auto"
                >
                  <option value="">Tất cả môn</option>
                  {SPORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-micro font-bold text-secondary">Thời lượng</span>
                <select
                  value={slotDurationMinutes}
                  onChange={(e) => {
                    idempotencyKeyRef.current = null
                    setSlotDurationMinutes(Number(e.target.value) as 30 | 60)
                    setSelectedCourt(null)
                    setSelectedSlots([])
                  }}
                  className="h-11 w-full rounded-md border border-outline bg-surface px-3 text-body text-primary sm:w-auto"
                >
                  <option value={60}>60 phút / ô</option>
                  <option value={30}>30 phút / ô</option>
                </select>
              </label>
            </div>
          </div>

          {availabilityQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : availabilityQuery.isError ? (
            <EmptyState
              title="Không thể tải lịch trống"
              description={
                getApiErrorMessage(availabilityQuery.error, 'Vui lòng thử lại sau.')
              }
              action={
                <Button variant="booking" onClick={() => void availabilityQuery.refetch()}>
                  Thử lại
                </Button>
              }
            />
          ) : (
            <SlotPicker
              courts={availabilityQuery.data?.courts ?? []}
              selectedCourtId={selectedCourt?.courtId ?? null}
              selectedSlots={validSelectedSlots}
              onSelectRange={handleSelectRange}
            />
          )}
        </div>

        <aside className="flex h-fit flex-col gap-4 rounded-lg bg-surface p-4 sm:p-6 lg:sticky lg:top-20">
          <h2 className="text-h2 font-bold text-primary">Tóm tắt giữ chỗ</h2>

          {selectedCourt && validSelectedSlots.length > 0 ? (
            <div className="flex flex-col gap-3 rounded-lg bg-surface-subtle p-4 text-micro">
              <div className="flex items-center justify-between">
                <span className="text-secondary">Sân con</span>
                <span className="font-bold text-primary">{selectedCourt.name}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-secondary">Ngày</span>
                <span className="font-mono font-bold tabular-nums text-primary">{formatDateVi(date)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-secondary">Khung giờ</span>
                <span className="font-mono font-bold tabular-nums text-booking">
                  {slotStartTime} - {slotEndTime}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-secondary">Tạm tính</span>
                <span className="font-mono text-body-bold font-bold tabular-nums text-primary">
                  {formatVnd(estimatedSubtotal)}
                </span>
              </div>
              {voucherPreview ? (
                <>
                  <div className="flex items-center justify-between text-booking">
                    <span>Giảm giá ({voucherPreview.code})</span>
                    <span className="font-mono font-bold tabular-nums">
                      -{formatVnd(voucherPreview.discountAmount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-primary">Thanh toán dự kiến</span>
                    <span className="font-mono text-h2 font-bold tabular-nums text-booking">
                      {formatVnd(voucherPreview.finalAmount)}
                    </span>
                  </div>
                </>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-lg bg-surface-subtle p-6 text-center text-micro text-secondary">
              <CalendarDays className="h-6 w-6 text-secondary" strokeWidth={1.75} />
              <p>Chọn một hoặc nhiều ô giờ liên tiếp ở bên trái để giữ chỗ.</p>
            </div>
          )}

          <VoucherPickerInput
            id="booking-voucher"
            label="Mã giảm giá (tùy chọn)"
            placeholder="Chọn hoặc nhập mã (VD: GIAMSAN20)"
            value={voucherCode}
            onChange={(next) => {
              idempotencyKeyRef.current = null
              setVoucherCode(next)
              if (voucherPreview) setVoucherPreview(null)
            }}
            onSelectVoucher={(code) => {
              if (validSelectedSlots.length > 0 && me) {
                validateVoucherMutation.mutate(code)
              }
            }}
            actionLabel="Kiểm tra"
            onAction={() => validateVoucherMutation.mutate(undefined)}
            actionDisabled={!voucherCode.trim() || validSelectedSlots.length === 0}
            isActionPending={validateVoucherMutation.isPending}
            appliedCode={voucherPreview?.code}
            accent="booking"
            targetType="BOOKING"
            orderAmount={estimatedSubtotal.toString()}
            slotStartTime={slotStartTime || undefined}
            slotEndTime={slotEndTime || undefined}
            helperText={
              voucherCode.trim() && !voucherPreview
                ? 'Nhấn "Kiểm tra" để áp dụng mã giảm giá trước khi đặt.'
                : undefined
            }
          />

          <div className="flex flex-col gap-2">
            <label htmlFor="booking-note" className="text-label font-bold text-primary">
              Ghi chú cho chủ sân
            </label>
            <textarea
              id="booking-note"
              rows={2}
              value={customerNote}
              onChange={(e) => {
                idempotencyKeyRef.current = null
                setCustomerNote(e.target.value)
              }}
              placeholder="Ví dụ: Cần mượn thêm áo bib..."
              className="w-full rounded-md border border-outline bg-surface p-3 text-body text-primary placeholder:text-secondary"
            />
          </div>

          <Button
            variant="booking"
            size="cta"
            disabled={validSelectedSlots.length === 0 || createBookingMutation.isPending}
            onClick={() => void handleHoldBooking()}
            className="w-full"
          >
            {createBookingMutation.isPending ? 'Đang giữ chỗ...' : 'Giữ sân 10 phút'}
          </Button>
          <p className="text-micro text-secondary">
            Hệ thống giữ chỗ tối đa 10 phút để bạn thanh toán qua VietQR hoặc Ví nội bộ.
          </p>
        </aside>
      </section>

      <VenueProductTab venueId={venue.id} />

      <ReviewSection venueId={venue.id} />

      {createdBooking ? (
        <VietQrPaymentModal
          open={paymentModalOpen}
          onClose={() => setPaymentModalOpen(false)}
          title={`Thanh toán giữ chỗ ${createdBooking.bookingCode}`}
          subtitle="Chuyển khoản đúng nội dung hoặc thanh toán bằng Ví nội bộ để nhận vé QR ngay."
          target={{ bookingId: createdBooking.id }}
          amount={createdBooking.finalAmount}
          expiresAt={createdBooking.holdExpiresAt}
          onPaid={() => {
            router.push(`/tai-khoan/bookings/${createdBooking.bookingCode}`)
          }}
        />
      ) : null}
    </main>
  )
}
