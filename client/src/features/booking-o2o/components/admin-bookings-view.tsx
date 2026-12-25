'use client'

import { useState } from 'react'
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
  SPORT_OPTIONS,
} from '../schemas/booking.schema'
import { completeBooking, getBookingById, listAdminBookings } from '../services/booking.service'
import type { BookingItem, BookingStatus, PaymentStatus, SportType } from '@/types/booking'

export function AdminBookingsView() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<BookingStatus | ''>('')
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | ''>('')
  const [sportType, setSportType] = useState<SportType | ''>('')
  const [date, setDate] = useState('')
  const [page, setPage] = useState(1)
  const [selectedBooking, setSelectedBooking] = useState<BookingItem | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  const bookingsQuery = useQuery({
    queryKey: ['admin', 'bookings', search, status, paymentStatus, sportType, date, page],
    queryFn: () =>
      listAdminBookings({
        page,
        limit: 20,
        search: search.trim() || undefined,
        status: status || undefined,
        paymentStatus: paymentStatus || undefined,
        sportType: sportType || undefined,
        date: date || undefined,
      }),
  })

  const completeMutation = useMutation({
    mutationFn: completeBooking,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'bookings'] })
      setSelectedBooking(null)
      showToast('Đã hoàn tất ca sân', 'success')
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Không thể hoàn tất ca sân'), 'error')
    },
  })

  const openDetail = async (booking: BookingItem) => {
    setSelectedBooking(booking)
    setDetailLoading(true)
    try {
      const full = await getBookingById(booking.id)
      setSelectedBooking(full)
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Không thể tải chi tiết lịch đặt sân'), 'error')
    } finally {
      setDetailLoading(false)
    }
  }

  const bookings = bookingsQuery.data?.data ?? []
  const meta = bookingsQuery.data?.meta

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary md:text-h1">Giám sát lịch đặt sân</h1>
          <p className="mt-1 text-micro text-secondary">
            Theo dõi toàn bộ lịch đặt sân trên sàn, doanh thu tiền sân, hoa hồng và trạng thái check-in.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="Mã đơn, khách hàng, SĐT, cụm sân..."
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary placeholder:text-secondary"
          />

          <select
            aria-label="Lọc trạng thái đặt sân"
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

          <select
            aria-label="Lọc trạng thái thanh toán"
            value={paymentStatus}
            onChange={(e) => {
              setPaymentStatus(e.target.value as PaymentStatus | '')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả thanh toán</option>
            {Object.entries(PAYMENT_STATUS_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc bộ môn"
            value={sportType}
            onChange={(e) => {
              setSportType(e.target.value as SportType | '')
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả môn thể thao</option>
            {SPORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Lọc theo ngày đặt"
            value={date}
            onChange={(e) => {
              setDate(e.target.value)
              setPage(1)
            }}
            className="h-11 rounded-md border border-outline bg-surface px-3 font-mono text-body tabular-nums text-primary"
          />
        </div>
      </section>

      {bookingsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : bookingsQuery.isError ? (
        <EmptyState
          title="Không thể tải danh sách lịch đặt sân"
          description={getApiErrorMessage(bookingsQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant="booking" onClick={() => void bookingsQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : bookings.length === 0 ? (
        <EmptyState
          title="Không có lịch đặt sân nào"
          description="Không có lịch đặt sân khớp bộ lọc hiện tại."
        />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Mã đặt</TableHeaderCell>
                <TableHeaderCell>Khách hàng</TableHeaderCell>
                <TableHeaderCell>Cụm sân & Sân con</TableHeaderCell>
                <TableHeaderCell>Ngày & Giờ</TableHeaderCell>
                <TableHeaderCell>Thanh toán</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Thao tác</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {bookings.map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums text-primary">
                    {b.bookingCode}
                  </TableCell>
                  <TableCell>
                    <p className="font-bold text-primary">
                      {b.user?.fullName ?? `Khách #${b.userId}`}
                    </p>
                    <p className="font-mono text-micro tabular-nums text-secondary">
                      {b.user?.phoneNumber ?? 'Chưa cập nhật SĐT'}
                    </p>
                  </TableCell>
                  <TableCell>
                    <p className="font-bold text-primary">
                      {b.court?.venue.name ?? `Sân #${b.courtId}`}
                    </p>
                    <p className="text-micro text-secondary">
                      {b.court?.name ?? `Sân con #${b.courtId}`} ({SPORT_LABELS[b.sportType]})
                    </p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-micro tabular-nums">
                    <p className="font-bold text-primary">{formatDateVi(b.bookingDate)}</p>
                    <p className="text-secondary">{formatTimeRange(b.startTime, b.endTime)}</p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <p className="font-mono font-bold tabular-nums text-booking">
                      {formatVnd(b.finalAmount)}
                    </p>
                    <p className="font-mono text-micro tabular-nums text-secondary">
                      HH: {formatVnd(b.platformCommission)}
                    </p>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      <Badge variant={b.status === 'CANCELLED' ? 'error' : 'success'}>
                        {BOOKING_STATUS_LABELS[b.status]}
                      </Badge>
                      <Badge variant={b.paymentStatus === 'PAID' ? 'success' : 'neutral'}>
                        {PAYMENT_STATUS_LABELS[b.paymentStatus]}
                      </Badge>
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
        open={Boolean(selectedBooking)}
        onClose={() => setSelectedBooking(null)}
        title={selectedBooking ? `Chi tiết lịch đặt ${selectedBooking.bookingCode}` : 'Chi tiết lịch đặt'}
        maxWidthClassName="max-w-2xl"
        footer={
          <Button variant="secondary" onClick={() => setSelectedBooking(null)}>
            Đóng
          </Button>
        }
      >
        {selectedBooking ? (
          <div className="flex flex-col gap-4 text-micro">
            {detailLoading ? <Skeleton className="h-24 w-full" rounded="md" /> : null}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-subtle p-3">
              <div>
                <p className="font-bold text-primary">
                  {selectedBooking.court?.venue.name ?? `Sân #${selectedBooking.courtId}`}
                </p>
                <p className="text-secondary">
                  {selectedBooking.court?.name} ({SPORT_LABELS[selectedBooking.sportType]})
                </p>
                {selectedBooking.court?.venue.fullAddress ? (
                  <p className="text-secondary">{selectedBooking.court.venue.fullAddress}</p>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge variant={selectedBooking.status === 'CANCELLED' ? 'error' : 'success'}>
                  {BOOKING_STATUS_LABELS[selectedBooking.status]}
                </Badge>
                <Badge variant={selectedBooking.paymentStatus === 'PAID' ? 'success' : 'neutral'}>
                  {PAYMENT_STATUS_LABELS[selectedBooking.paymentStatus]}
                </Badge>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg bg-surface-subtle p-3">
                <p className="font-bold text-primary">Khách hàng</p>
                <p className="mt-1 text-primary">
                  {selectedBooking.user?.fullName ?? `Khách #${selectedBooking.userId}`}
                </p>
                <p className="font-mono tabular-nums text-secondary">
                  {selectedBooking.user?.phoneNumber ?? 'Chưa cập nhật SĐT'}
                </p>
              </div>
              <div className="rounded-lg bg-surface-subtle p-3">
                <p className="font-bold text-primary">Thời gian đặt</p>
                <p className="mt-1 font-mono tabular-nums text-primary">
                  {formatDateVi(selectedBooking.bookingDate)} |{' '}
                  {formatTimeRange(selectedBooking.startTime, selectedBooking.endTime)}
                </p>
                <p className="text-secondary">
                  Chế độ: {selectedBooking.paymentMode === 'SPLIT_MATCH' ? 'Chia tiền ghép đội' : 'Thanh toán đủ'}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-1.5 rounded-lg bg-surface-subtle p-3">
              <div className="flex justify-between">
                <span className="text-secondary">Giá sân gốc</span>
                <span className="font-mono tabular-nums text-primary">
                  {formatVnd(selectedBooking.courtPrice)}
                </span>
              </div>
              {BigInt(selectedBooking.voucherDiscount || '0') > BigInt(0) ? (
                <div className="flex justify-between text-shop">
                  <span>Giảm giá voucher ({selectedBooking.voucherCode ?? 'N/A'})</span>
                  <span className="font-mono tabular-nums">
                    -{formatVnd(selectedBooking.voucherDiscount)}
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between">
                <span className="text-secondary">Hoa hồng sàn</span>
                <span className="font-mono tabular-nums text-secondary">
                  {formatVnd(selectedBooking.platformCommission)}
                </span>
              </div>
              <div className="flex justify-between border-t border-surface-muted pt-1.5">
                <span className="text-body-bold font-bold text-primary">Tổng thanh toán</span>
                <span className="font-mono text-body-bold font-bold tabular-nums text-booking">
                  {formatVnd(selectedBooking.finalAmount)}
                </span>
              </div>
              <p className="mt-1 font-mono text-micro tabular-nums text-secondary">
                Tạo lúc: {formatDateTimeVi(selectedBooking.createdAt)}
              </p>
            </div>

            {selectedBooking.customerNote ? (
              <div className="rounded-lg bg-surface-subtle p-3">
                <p className="font-bold text-primary">Ghi chú khách hàng</p>
                <p className="mt-1 text-secondary">{selectedBooking.customerNote}</p>
              </div>
            ) : null}

            {selectedBooking.cancelReason ? (
              <div className="rounded-lg bg-error-soft p-3 text-error">
                <p className="font-bold">Lý do hủy</p>
                <p className="mt-1">{selectedBooking.cancelReason}</p>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
