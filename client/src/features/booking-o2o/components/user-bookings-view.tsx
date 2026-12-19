'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, MapPin } from 'lucide-react'
import { Badge, Button, EmptyState, Pagination, Skeleton } from '@/components/ui'
import { ApiClientError } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatDateVi, formatTimeRange, formatVnd } from '@/lib/format'
import { VietQrPaymentModal } from '@/features/match-payment/components/viet-qr-payment-modal'
import { BOOKING_STATUS_LABELS, PAYMENT_STATUS_LABELS, SPORT_LABELS } from '../schemas/booking.schema'
import { listMyBookings } from '../services/booking.service'
import type { BookingItem, BookingStatus } from '@/types/booking'

const STATUS_TABS: ReadonlyArray<{ value: BookingStatus | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'PENDING_HOLD', label: 'Đang giữ chỗ' },
  { value: 'CONFIRMED', label: 'Đã xác nhận' },
  { value: 'CHECKED_IN', label: 'Đã check-in' },
  { value: 'COMPLETED', label: 'Hoàn thành' },
  { value: 'CANCELLED', label: 'Đã hủy' },
]

function getStatusBadgeVariant(status: BookingStatus): 'success' | 'error' | 'neutral' {
  if (status === 'CONFIRMED' || status === 'COMPLETED' || status === 'CHECKED_IN') {
    return 'success'
  }
  if (status === 'CANCELLED') return 'error'
  return 'neutral'
}

export function UserBookingsView({ embedded = false }: { embedded?: boolean } = {}) {
  const queryClient = useQueryClient()
  const [statusFilter, setStatusFilter] = useState<BookingStatus | 'ALL'>('ALL')
  const [page, setPage] = useState(1)
  const [payingBooking, setPayingBooking] = useState<BookingItem | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const bookingsQuery = useQuery({
    queryKey: ['bookings', 'mine', statusFilter, page],
    queryFn: () =>
      listMyBookings({
        page,
        limit: 10,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
      }),
  })

  const bookings = bookingsQuery.data?.data ?? []
  const meta = bookingsQuery.data?.meta
  const hasPendingHold = bookings.some((b) => b.status === 'PENDING_HOLD')

  useEffect(() => {
    if (!hasPendingHold) return
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 15_000)
    return () => window.clearInterval(timer)
  }, [hasPendingHold])

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        {!embedded ? (
          <div>
            <h1 className="text-h2 font-bold text-primary">Lịch đặt sân của tôi</h1>
            <p className="mt-1 text-micro text-secondary">
              Theo dõi trạng thái giữ chỗ, lấy vé QR check-in và đặt thêm dịch vụ tại sân.
            </p>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => {
                setStatusFilter(tab.value)
                setPage(1)
              }}
              className={cn(
                'h-11 cursor-pointer rounded-md px-3.5 text-label font-bold',
                statusFilter === tab.value
                  ? 'bg-booking text-on-brand'
                  : 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      {bookingsQuery.isLoading ? (
        <div className="flex flex-col gap-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-32 w-full" rounded="lg" />
          ))}
        </div>
      ) : bookingsQuery.isError ? (
        <EmptyState
          title="Không thể tải lịch đặt sân"
          description={
            bookingsQuery.error instanceof ApiClientError
              ? bookingsQuery.error.message
              : 'Vui lòng thử lại sau.'
          }
          action={
            <Button variant="booking" onClick={() => void bookingsQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : bookings.length === 0 ? (
        <EmptyState
          title="Chưa có lịch đặt sân nào"
          description="Hãy tìm cụm sân phù hợp và giữ chỗ khung giờ bạn muốn."
          action={
            <Link href="/san">
              <Button variant="booking">Tìm sân ngay</Button>
            </Link>
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          {bookings.map((booking) => {
            const canPay =
              booking.status === 'PENDING_HOLD' &&
              booking.paymentMode === 'FULL_PAYMENT' &&
              (!booking.holdExpiresAt || new Date(booking.holdExpiresAt).getTime() > nowMs)

            return (
              <div
                key={booking.id}
                className="flex flex-col justify-between gap-4 rounded-lg bg-surface p-5 sm:flex-row sm:items-center"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-body-bold font-bold tabular-nums text-primary">
                      {booking.bookingCode}
                    </span>
                    <Badge variant={getStatusBadgeVariant(booking.status)}>
                      {BOOKING_STATUS_LABELS[booking.status]}
                    </Badge>
                    <Badge
                      variant={
                        booking.paymentStatus === 'PAID'
                          ? 'success'
                          : booking.paymentStatus === 'REFUNDED'
                            ? 'neutral'
                            : 'neutral'
                      }
                    >
                      {PAYMENT_STATUS_LABELS[booking.paymentStatus]}
                    </Badge>
                    <Badge variant="neutral">{SPORT_LABELS[booking.sportType]}</Badge>
                  </div>

                  <p className="text-body-bold font-bold text-primary">
                    {booking.court?.venue.name ?? 'Cụm sân'} - {booking.court?.name ?? `Sân #${booking.courtId}`}
                  </p>

                  {booking.status === 'CANCELLED' && booking.cancelReason ? (
                    <p className="text-micro text-error">Lý do hủy: {booking.cancelReason}</p>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-4 text-micro text-secondary">
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <CalendarDays className="h-4 w-4 text-booking" strokeWidth={1.75} />
                      {formatDateVi(booking.bookingDate)} |{' '}
                      {formatTimeRange(booking.startTime, booking.endTime)}
                    </span>
                    {booking.court?.venue.district ? (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-4 w-4 text-booking" strokeWidth={1.75} />
                        {booking.court.venue.district}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-col items-start gap-2 sm:items-end">
                  <p className="font-mono text-h2 font-bold tabular-nums text-booking">
                    {formatVnd(booking.finalAmount)}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {canPay ? (
                      <Button variant="booking" onClick={() => setPayingBooking(booking)}>
                        Thanh toán
                      </Button>
                    ) : null}
                    <Link href={`/tai-khoan/bookings/${booking.bookingCode}`}>
                      <Button variant="secondary">Chi tiết</Button>
                    </Link>
                  </div>
                </div>
              </div>
            )
          })}

          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
          ) : null}
        </div>
      )}

      {payingBooking ? (
        <VietQrPaymentModal
          open={Boolean(payingBooking)}
          onClose={() => setPayingBooking(null)}
          title={`Thanh toán ${payingBooking.bookingCode}`}
          target={{ bookingId: payingBooking.id }}
          amount={payingBooking.finalAmount}
          expiresAt={payingBooking.holdExpiresAt}
          onPaid={() => {
            void queryClient.invalidateQueries({ queryKey: ['bookings', 'mine'] })
          }}
        />
      ) : null}
    </div>
  )
}
