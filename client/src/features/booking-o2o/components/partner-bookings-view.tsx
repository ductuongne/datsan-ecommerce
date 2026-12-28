'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Badge,
  Button,
  EmptyState,
  Pagination,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatDateVi, formatTimeRange, formatVnd } from '@/lib/format'
import { useDebounce } from '@/hooks/use-debounce'
import { useToast } from '@/providers/toast-provider'
import { BOOKING_STATUS_LABELS, PAYMENT_STATUS_LABELS } from '../schemas/booking.schema'
import { completeBooking, listVenueBookings } from '../services/booking.service'
import { listMyVenues } from '../services/venue.service'
import { ForceCancelBookingModal } from './force-cancel-booking-modal'
import type { BookingItem, BookingStatus } from '@/types/booking'

export function PartnerBookingsView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [selectedVenueId, setSelectedVenueId] = useState<number>(0)
  const [date, setDate] = useState('')
  const [status, setStatus] = useState<BookingStatus | ''>('')
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search.trim(), 300)
  const [page, setPage] = useState(1)
  const [forceCancelTarget, setForceCancelTarget] = useState<BookingItem | null>(null)

  const venuesQuery = useQuery({
    queryKey: ['partner', 'venues', 'mine', 'all'],
    queryFn: () => listMyVenues({ page: 1, limit: 50 }),
  })

  const venues = venuesQuery.data?.data ?? []
  const activeVenueId = selectedVenueId || venues[0]?.id || 0

  const bookingsQuery = useQuery({
    queryKey: ['partner', 'bookings', activeVenueId, date, status, debouncedSearch, page],
    queryFn: () =>
      listVenueBookings(activeVenueId, {
        page,
        limit: 15,
        date: date || undefined,
        status: status || undefined,
        search: debouncedSearch || undefined,
      }),
    enabled: Boolean(activeVenueId),
  })

  const completeMutation = useMutation({
    mutationFn: completeBooking,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'bookings'] })
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
      void queryClient.invalidateQueries({ queryKey: ['wallet'] })
      void queryClient.invalidateQueries({ queryKey: ['partner', 'wallet'] })
      void queryClient.invalidateQueries({ queryKey: ['partner', 'payouts'] })
      void queryClient.invalidateQueries({ queryKey: ['partner', 'analytics'] })
      showToast('Đã hoàn tất ca sân', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể hoàn tất ca sân')
      showToast(msg, 'error')
    },
  })

  const bookings = bookingsQuery.data?.data ?? []
  const meta = bookingsQuery.data?.meta

  if (venuesQuery.isLoading) {
    return <Skeleton className="h-64 w-full" rounded="lg" />
  }

  if (venues.length === 0) {
    return (
      <EmptyState
        title="Bạn chưa có cụm sân nào"
        description="Hãy tạo cụm sân trước khi theo dõi lịch đặt sân từ khách hàng."
        action={
          <Link href="/partner/venues">
            <Button variant="booking">Tạo cụm sân</Button>
          </Link>
        }
      />
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Lịch đặt sân theo cụm sân</h1>
          <p className="mt-1 text-micro text-secondary">
            Theo dõi khách đặt sân, trạng thái thanh toán và xác nhận hoàn tất ca.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input
            type="text"
            aria-label="Tìm theo mã đặt sân, tên hoặc SĐT khách"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Tìm mã BK-, tên hoặc SĐT khách..."
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary"
          />

          <select
            aria-label="Chọn cụm sân"
            value={activeVenueId}
            onChange={(e) => {
              setSelectedVenueId(Number(e.target.value))
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            {venues.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Lọc theo ngày"
            value={date}
            onChange={(e) => {
              setDate(e.target.value)
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 font-mono text-body tabular-nums text-primary"
          />

          <select
            aria-label="Lọc theo trạng thái"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as BookingStatus | '')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả trạng thái</option>
            {Object.entries(BOOKING_STATUS_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {bookingsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : bookingsQuery.isError ? (
        <EmptyState
          title="Không thể tải lịch đặt sân"
          description={
            getApiErrorMessage(bookingsQuery.error, 'Vui lòng thử lại sau.')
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
          description="Không có lịch đặt nào khớp bộ lọc hiện tại."
        />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Mã đặt</TableHeaderCell>
                <TableHeaderCell>Khách hàng</TableHeaderCell>
                <TableHeaderCell>Sân & Khung giờ</TableHeaderCell>
                <TableHeaderCell>Số tiền</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {bookings.map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="font-mono font-bold tabular-nums">
                    {b.bookingCode}
                  </TableCell>
                  <TableCell>{b.user?.fullName ?? `Khách #${b.userId}`}</TableCell>
                  <TableCell>
                    <p className="font-bold">{b.court?.name ?? `Sân #${b.courtId}`}</p>
                    <p className="font-mono text-micro tabular-nums text-secondary">
                      {formatDateVi(b.bookingDate)} | {formatTimeRange(b.startTime, b.endTime)}
                    </p>
                  </TableCell>
                  <TableCell className="font-mono font-bold tabular-nums text-booking">
                    {formatVnd(b.finalAmount)}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      <Badge variant={b.status === 'CANCELLED' ? 'error' : 'success'}>
                        {BOOKING_STATUS_LABELS[b.status]}
                      </Badge>
                      <Badge variant="neutral">{PAYMENT_STATUS_LABELS[b.paymentStatus]}</Badge>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      {b.status === 'CHECKED_IN' ? (
                        <Button
                          variant="booking"
                          disabled={completeMutation.isPending}
                          onClick={() => completeMutation.mutate(b.id)}
                        >
                          Hoàn tất ca
                        </Button>
                      ) : null}
                      {b.status === 'PENDING_HOLD' || b.status === 'CONFIRMED' ? (
                        <Button
                          variant="danger"
                          onClick={() => setForceCancelTarget(b)}
                        >
                          Hủy & Hoàn ví
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
          ) : null}
        </section>
      )}

      <ForceCancelBookingModal
        booking={forceCancelTarget}
        onClose={() => setForceCancelTarget(null)}
      />
    </div>
  )
}
