'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CalendarDays, Clock, MapPin, ShoppingBag, Star } from 'lucide-react'
import { Badge, Button, ConfirmDialog, EmptyState, Skeleton } from '@/components/ui'
import { ApiClientError, getApiErrorMessage } from '@/lib/api'
import { formatDateVi, formatSlotCategory, formatTimeRange, formatVnd } from '@/lib/format'
import { ReviewFormModal } from '@/features/engage-promo/components/review-form-modal'
import { useMe } from '@/features/identity/hooks/use-auth'
import { SignedDocumentCard } from '@/features/match-payment/components/signed-document-card'
import { VietQrPaymentModal } from '@/features/match-payment/components/viet-qr-payment-modal'
import { useToast } from '@/providers/toast-provider'
import { useSlotHoldCountdown } from '../hooks/use-slot-hold-countdown'
import {
  BOOKING_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  SPORT_LABELS,
} from '../schemas/booking.schema'
import {
  cancelBooking,
  downloadBookingTicketPdf,
  getBookingById,
  listMyBookings,
} from '../services/booking.service'
import { QrTicket } from './qr-ticket'

async function resolveBookingByCodeOrId(codeOrId: string) {
  if (/^\d+$/.test(codeOrId)) {
    return getBookingById(Number(codeOrId))
  }
  const listRes = await listMyBookings({ page: 1, limit: 20, search: codeOrId })
  const matched = listRes.data.find(
    (b) => b.bookingCode.toUpperCase() === codeOrId.toUpperCase(),
  )
  if (!matched) {
    throw new Error('Không tìm thấy lịch đặt sân với mã này')
  }
  return getBookingById(matched.id)
}

export function UserBookingDetailView({ code }: { code: string }) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const { data: me } = useMe()
  const [payOpen, setPayOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)

  const bookingQuery = useQuery({
    queryKey: ['booking', 'detail', code],
    queryFn: () => resolveBookingByCodeOrId(code),
  })

  const booking = bookingQuery.data
  const countdown = useSlotHoldCountdown(
    booking?.status === 'PENDING_HOLD' ? booking.holdExpiresAt : null,
    () => {
      void queryClient.invalidateQueries({ queryKey: ['booking', 'detail', code] })
    },
    booking?.id ? { bookingId: booking.id } : undefined,
  )
  const cancelWindowCountdown = useSlotHoldCountdown(
    booking?.paymentMode === 'FULL_PAYMENT' &&
      booking.status === 'CONFIRMED' &&
      booking.paymentStatus === 'PAID'
      ? (booking.cancelWindowExpiresAt ?? null)
      : null,
    undefined,
    { listenSocket: false },
  )

  const cancelMutation = useMutation({
    mutationFn: () => cancelBooking(booking!.id, { reason: 'Người dùng hủy trên web' }),
    onSuccess: () => {
      setCancelOpen(false)
      showToast(
        booking?.paymentStatus === 'PAID'
          ? 'Đã hủy lịch đặt sân và hoàn tiền về ví'
          : 'Đã hủy lịch đặt sân',
        'success',
      )
      void queryClient.invalidateQueries({ queryKey: ['booking', 'detail', code] })
      void queryClient.invalidateQueries({ queryKey: ['bookings', 'mine'] })
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
      void queryClient.invalidateQueries({ queryKey: ['wallet'] })
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể hủy lịch đặt')
      showToast(msg, 'error')
    },
  })

  if (bookingQuery.isLoading) {
    return <Skeleton className="h-96 w-full" rounded="lg" />
  }

  if (bookingQuery.isError || !booking) {
    return (
      <EmptyState
        title="Không thể tải chi tiết lịch đặt sân"
        description={
          bookingQuery.error instanceof ApiClientError
            ? bookingQuery.error.message
            : bookingQuery.error instanceof Error
              ? bookingQuery.error.message
              : 'Vui lòng thử lại sau.'
        }
        action={
          <Link href="/tai-khoan/bookings">
            <Button variant="booking">Quay lại danh sách</Button>
          </Link>
        }
      />
    )
  }

  const isBookingOwner = Boolean(me && booking.userId === me.id)
  const canPay =
    booking.status === 'PENDING_HOLD' &&
    booking.paymentMode === 'FULL_PAYMENT' &&
    !countdown.isExpired
  const canCancelPending =
    booking.paymentMode === 'FULL_PAYMENT' &&
    booking.status === 'PENDING_HOLD' &&
    booking.paymentStatus === 'PENDING'
  const canCancelPaid =
    booking.paymentMode === 'FULL_PAYMENT' &&
    booking.status === 'CONFIRMED' &&
    booking.paymentStatus === 'PAID' &&
    Boolean(booking.cancelWindowExpiresAt) &&
    !cancelWindowCountdown.isExpired
  const canCancel = canCancelPending || canCancelPaid
  const paidCancelWindowExpired =
    booking.paymentMode === 'FULL_PAYMENT' &&
    booking.status === 'CONFIRMED' &&
    booking.paymentStatus === 'PAID' &&
    Boolean(booking.cancelWindowExpiresAt) &&
    cancelWindowCountdown.isExpired
  const showQrTicket =
    (booking.status === 'CONFIRMED' || booking.status === 'CHECKED_IN') &&
    Boolean(booking.ticketInfo?.qrToken)
  const canDownloadTicketPdf =
    booking.status !== 'CANCELLED' && Boolean(booking.ticketInfo?.qrToken)

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/tai-khoan/bookings"
          className="inline-flex items-center gap-1.5 text-label font-bold text-secondary hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          <span>Quay lại lịch đặt sân</span>
        </Link>
      </div>

      <section className="flex flex-col gap-5 rounded-lg bg-surface p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-h2 font-bold tabular-nums text-primary">
              {booking.bookingCode}
            </p>
            <h1 className="mt-1 text-h2 font-bold text-primary md:text-h1">
              {booking.court?.venue.name ?? 'Cụm sân'}
            </h1>
            <p className="text-body text-secondary">
              {booking.court?.name ?? `Sân #${booking.courtId}`} ({SPORT_LABELS[booking.sportType]})
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Badge variant={booking.status === 'CANCELLED' ? 'error' : 'success'}>
              {BOOKING_STATUS_LABELS[booking.status]}
            </Badge>
            <Badge variant={booking.paymentStatus === 'PAID' ? 'success' : 'neutral'}>
              {PAYMENT_STATUS_LABELS[booking.paymentStatus]}
            </Badge>
          </div>
        </div>

        {booking.status === 'PENDING_HOLD' ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-booking-soft p-4">
            <span className="inline-flex items-center gap-2 text-label font-bold text-booking">
              <Clock className="h-4 w-4" strokeWidth={1.75} />
              <span>
                {countdown.isExpired
                  ? 'Đã hết thời gian giữ chỗ'
                  : 'Thời gian giữ chỗ còn lại'}
              </span>
            </span>
            <span className="font-mono text-h2 font-bold tabular-nums text-booking">
              {countdown.formatted}
            </span>
          </div>
        ) : null}

        {canCancelPaid ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-booking-soft p-4">
            <span className="inline-flex items-center gap-2 text-label font-bold text-booking">
              <Clock className="h-4 w-4" strokeWidth={1.75} />
              <span>Có thể tự hủy & hoàn 100% về ví trong</span>
            </span>
            <span className="font-mono text-h2 font-bold tabular-nums text-booking">
              {cancelWindowCountdown.formatted}
            </span>
          </div>
        ) : null}

        {paidCancelWindowExpired ? (
          <div className="flex items-center gap-2 rounded-lg bg-surface-subtle px-4 py-3 text-micro text-secondary">
            <Clock className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>Đã hết thời hạn 60 phút tự hủy lịch sau khi thanh toán.</span>
          </div>
        ) : null}

        {booking.status === 'CANCELLED' && booking.cancelReason ? (
          <div className="rounded-lg bg-surface-subtle px-4 py-3 text-micro text-error">
            Lý do hủy: {booking.cancelReason}
          </div>
        ) : null}

        {booking.paymentMode === 'SPLIT_MATCH' ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-booking-soft p-4 text-micro text-booking">
            <span className="font-bold">
              Đây là lịch đặt sân ghép đội. Vui lòng thanh toán phần chia tiền hoặc quản lý giữ sân tại Phòng ghép kèo.
            </span>
            <Link href={booking.matchInviteCode ? `/keo/${booking.matchInviteCode}` : '/keo'}>
              <Button variant="booking">Đi tới Phòng ghép kèo</Button>
            </Link>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 rounded-lg bg-surface-subtle p-4 md:grid-cols-2">
          <div className="flex items-center gap-2 text-micro text-primary">
            <CalendarDays className="h-4 w-4 shrink-0 text-booking" strokeWidth={1.75} />
            <span className="font-mono font-bold tabular-nums">
              {formatDateVi(booking.bookingDate)} | {formatTimeRange(booking.startTime, booking.endTime)}
            </span>
          </div>
          <div className="flex items-center gap-2 text-micro text-primary">
            <MapPin className="h-4 w-4 shrink-0 text-booking" strokeWidth={1.75} />
            <span>{booking.court?.venue.fullAddress ?? booking.district}</span>
          </div>
        </div>

        <div className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4 text-micro">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-secondary">
              Giá ca sân ({formatSlotCategory(booking.slotCategory)})
            </span>
            <span className="font-mono font-bold tabular-nums text-primary">
              {formatVnd(booking.courtPrice)}
            </span>
          </div>
          {BigInt(booking.voucherDiscount || '0') > BigInt(0) ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-booking">
              <span>
                {booking.voucherCode
                  ? `Giảm giá voucher (${booking.voucherCode})`
                  : 'Giảm giá voucher thành viên'}
              </span>
              <span className="font-mono font-bold tabular-nums">
                -{formatVnd(booking.voucherDiscount)}
              </span>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <span className="text-body-bold font-bold text-primary">Tổng thanh toán</span>
            <span className="font-mono text-h2 font-bold tabular-nums text-booking">
              {formatVnd(booking.finalAmount)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          {canPay ? (
            <Button variant="booking" size="cta" onClick={() => setPayOpen(true)}>
              Thanh toán ngay
            </Button>
          ) : null}

          {isBookingOwner &&
          (booking.status === 'CONFIRMED' ||
            booking.status === 'CHECKED_IN' ||
            (booking.status === 'PENDING_HOLD' &&
              booking.paymentMode === 'FULL_PAYMENT' &&
              !countdown.isExpired)) ? (
            <Link href={`/tai-khoan/bookings/${booking.bookingCode}/dich-vu`}>
              <Button
                variant="shop"
                leftIcon={<ShoppingBag className="h-4 w-4" strokeWidth={1.75} />}
              >
                Thuê đồ & Đặt nước tại sân
              </Button>
            </Link>
          ) : null}

          {canCancel ? (
            <Button
              variant="danger"
              disabled={cancelMutation.isPending}
              onClick={() => setCancelOpen(true)}
            >
              Hủy lịch đặt
            </Button>
          ) : null}

          {isBookingOwner &&
          (booking.status === 'CHECKED_IN' || booking.status === 'COMPLETED') &&
          booking.court?.venueId ? (
            booking.review ? (
              <Badge variant="success">Đã đánh giá ({booking.review.rating}/5)</Badge>
            ) : (
              <Button
                variant="secondary"
                leftIcon={<Star className="h-4 w-4" strokeWidth={1.75} />}
                onClick={() => setReviewOpen(true)}
              >
                Đánh giá cụm sân
              </Button>
            )
          ) : null}
        </div>
      </section>

      {showQrTicket && booking.ticketInfo ? (
        <QrTicket
          bookingCode={booking.bookingCode}
          qrToken={booking.ticketInfo.qrToken}
          venueName={booking.court?.venue.name}
          courtName={booking.court?.name}
          bookingDate={booking.bookingDate}
          startTime={booking.startTime}
          endTime={booking.endTime}
        />
      ) : null}

      {canDownloadTicketPdf ? (
        <SignedDocumentCard
          docType="BOOKING_TICKET"
          code={booking.bookingCode}
          amount={booking.finalAmount}
          paymentStatus={booking.paymentStatus}
          accent="booking"
          title="Vé điện tử PDF có chữ ký số"
          description="Xuất vé đặt sân định dạng A4 kèm mã QR check-in và chữ ký xác thực HMAC-SHA256."
          buttonLabel="Tải vé PDF"
          onDownload={() =>
            downloadBookingTicketPdf(booking.id, booking.bookingCode)
          }
        />
      ) : null}

      <VietQrPaymentModal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title={`Thanh toán ${booking.bookingCode}`}
        target={{ bookingId: booking.id }}
        amount={booking.finalAmount}
        expiresAt={booking.holdExpiresAt}
        onPaid={() => {
          void queryClient.invalidateQueries({ queryKey: ['booking', 'detail', code] })
          void queryClient.invalidateQueries({ queryKey: ['bookings', 'mine'] })
        }}
      />

      {booking.court?.venueId ? (
        <ReviewFormModal
          open={reviewOpen}
          onClose={() => setReviewOpen(false)}
          title={`Đánh giá ${booking.court.venue.name}`}
          venueId={booking.court.venueId}
          bookingId={booking.id}
        />
      ) : null}

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={() => cancelMutation.mutate()}
        title="Xác nhận hủy lịch đặt sân"
        message={
          canCancelPaid
            ? `Bạn có chắc chắn muốn hủy lịch đặt sân này? Số tiền ${formatVnd(booking.finalAmount)} sẽ được hoàn về ví DatSanVN và khung giờ sẽ được mở lại.`
            : 'Bạn có chắc chắn muốn hủy lịch đặt sân này? Khung giờ sẽ được mở lại cho người khác.'
        }
        confirmText="Xác nhận hủy"
        confirmVariant="danger"
        isSubmitting={cancelMutation.isPending}
      />
    </div>
  )
}
