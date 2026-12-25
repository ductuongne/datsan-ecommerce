'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Badge,
  Button,
  EmptyState,
  Modal,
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
import { formatDateTimeVi, formatDateVi, formatTimeRange, formatVnd } from '@/lib/format'
import { useToast } from '@/providers/toast-provider'
import {
  BOOKING_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  SPORT_LABELS,
} from '../schemas/booking.schema'
import { completeBooking, getBookingById, listVenueBookings } from '../services/booking.service'
import { listMyVenues } from '../services/venue.service'
import type { BookingItem, BookingStatus } from '@/types/booking'

export function PartnerBookingsView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [selectedVenueId, setSelectedVenueId] = useState<number>(0)
  const [search, setSearch] = useState('')
  const [date, setDate] = useState('')
  const [status, setStatus] = useState<BookingStatus | ''>('')
  const [page, setPage] = useState(1)
  const [detailBooking, setDetailBooking] = useState<BookingItem | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  const venuesQuery = useQuery({
    queryKey: ['partner', 'venues', 'mine', 'all'],
    queryFn: () => listMyVenues({ page: 1, limit: 50 }),
  })

  const venues = venuesQuery.data?.data ?? []
  const activeVenueId = selectedVenueId || venues[0]?.id || 0

  const bookingsQuery = useQuery({
    queryKey: ['partner', 'bookings', activeVenueId, search, date, status, page],
    queryFn: () =>
      listVenueBookings(activeVenueId, {
        page,
        limit: 15,
        search: search.trim() || undefined,
        date: date || undefined,
        status: status || undefined,
      }),
    enabled: Boolean(activeVenueId),
  })

  const openDetail = async (booking: BookingItem) => {
    setDetailBooking(booking)
    setDetailLoading(true)
    try {
      const full = await getBookingById(booking.id)
      setDetailBooking(full)
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Không thể tải chi tiết lịch đặt'), 'error')
    } finally {
      setDetailLoading(false)
    }
  }

  const completeMutation = useMutation({
    mutationFn: completeBooking,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'bookings'] })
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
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
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Mã đặt, tên khách, SĐT..."
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary"
          />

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
                      <Button variant="secondary" onClick={() => void openDetail(b)}>
                        Chi tiết
                      </Button>
                      {b.status === 'CHECKED_IN' ? (
                        <Button
                          variant="booking"
                          disabled={completeMutation.isPending}
                          onClick={() => completeMutation.mutate(b.id)}
                        >
                          Hoàn tất ca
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

      <Modal
        open={Boolean(detailBooking)}
        onClose={() => setDetailBooking(null)}
        title={detailBooking ? `Chi tiết lịch đặt ${detailBooking.bookingCode}` : 'Chi tiết lịch đặt'}
        maxWidthClassName="max-w-2xl"
        footer={
          <Button variant="secondary" onClick={() => setDetailBooking(null)}>
            Đóng
          </Button>
        }
      >
        {detailBooking ? (
          <div className="flex flex-col gap-4 text-micro">
            {detailLoading ? <Skeleton className="h-20 w-full" rounded="md" /> : null}
            <div className="grid grid-cols-1 gap-3 rounded-lg bg-surface-subtle p-3 sm:grid-cols-2">
              <div>
                <p className="font-bold text-primary">Khách hàng</p>
                <p className="mt-1 text-primary">
                  {detailBooking.user?.fullName ?? `Khách #${detailBooking.userId}`}
                </p>
                <p className="font-mono tabular-nums text-secondary">
                  {detailBooking.user?.phoneNumber ?? 'Chưa cập nhật SĐT'}
                </p>
              </div>
              <div>
                <p className="font-bold text-primary">Sân & Khung giờ</p>
                <p className="mt-1 text-primary">
                  {detailBooking.court?.name} ({SPORT_LABELS[detailBooking.sportType]})
                </p>
                <p className="font-mono tabular-nums text-secondary">
                  {formatDateVi(detailBooking.bookingDate)} |{' '}
                  {formatTimeRange(detailBooking.startTime, detailBooking.endTime)}
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-1.5 rounded-lg bg-surface-subtle p-3">
              <div className="flex justify-between">
                <span className="text-secondary">Giá sân gốc</span>
                <span className="font-mono tabular-nums text-primary">
                  {formatVnd(detailBooking.courtPrice)}
                </span>
              </div>
              {BigInt(detailBooking.voucherDiscount || '0') > BigInt(0) ? (
                <div className="flex justify-between text-shop">
                  <span>Voucher ({detailBooking.voucherCode ?? 'N/A'})</span>
                  <span className="font-mono tabular-nums">
                    -{formatVnd(detailBooking.voucherDiscount)}
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between">
                <span className="text-secondary">Hoa hồng sàn</span>
                <span className="font-mono tabular-nums text-secondary">
                  {formatVnd(detailBooking.platformCommission)}
                </span>
              </div>
              <div className="flex justify-between border-t border-surface-muted pt-1.5">
                <span className="text-body-bold font-bold text-primary">Tổng thanh toán</span>
                <span className="font-mono text-body-bold font-bold tabular-nums text-booking">
                  {formatVnd(detailBooking.finalAmount)}
                </span>
              </div>
              <p className="mt-1 font-mono text-micro tabular-nums text-secondary">
                Tạo lúc: {formatDateTimeVi(detailBooking.createdAt)} |{' '}
                {detailBooking.paymentMode === 'SPLIT_MATCH' ? 'Ghép đội chia tiền' : 'Thanh toán đủ'}
              </p>
            </div>
            {detailBooking.customerNote ? (
              <div className="rounded-lg bg-surface-subtle p-3">
                <p className="font-bold text-primary">Ghi chú của khách</p>
                <p className="mt-1 text-secondary">{detailBooking.customerNote}</p>
              </div>
            ) : null}
            {detailBooking.cancelReason ? (
              <div className="rounded-lg bg-error-soft p-3 text-error">
                <p className="font-bold">Lý do hủy</p>
                <p className="mt-1">{detailBooking.cancelReason}</p>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
