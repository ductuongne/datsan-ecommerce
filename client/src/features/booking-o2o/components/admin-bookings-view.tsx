'use client'

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { Eye, RotateCcw } from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Modal,
  Pagination,
  Select,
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
import { useDebounce } from '@/hooks/use-debounce'
import {
  BOOKING_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  SPORT_LABELS,
  SPORT_OPTIONS,
} from '../schemas/booking.schema'
import { listAdminBookings } from '../services/booking.service'
import { ForceCancelBookingModal } from './force-cancel-booking-modal'
import type {
  BookingItem,
  BookingStatus,
  PaymentStatus,
  SportType,
} from '@/types/booking'

export function AdminBookingsView() {
  const searchParams = useSearchParams()
  return <AdminBookingsViewInner key={searchParams.toString()} />
}

function AdminBookingsViewInner() {
  const searchParams = useSearchParams()
  const [status, setStatus] = useState<BookingStatus | ''>(
    () => (searchParams.get('status') as BookingStatus | null) || '',
  )
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | ''>(
    () => (searchParams.get('paymentStatus') as PaymentStatus | null) || '',
  )
  const [sportType, setSportType] = useState<SportType | ''>(
    () => (searchParams.get('sportType') as SportType | null) || '',
  )
  const [district, setDistrict] = useState(() => searchParams.get('district') || '')
  const [utmSource, setUtmSource] = useState(() => searchParams.get('utmSource') || '')
  const [search, setSearch] = useState(() => searchParams.get('search') || '')
  const debouncedDistrict = useDebounce(district.trim(), 300)
  const debouncedUtmSource = useDebounce(utmSource.trim(), 300)
  const debouncedSearch = useDebounce(search.trim(), 300)
  const [from, setFrom] = useState(() => searchParams.get('from') || '')
  const [to, setTo] = useState(() => searchParams.get('to') || '')
  const [page, setPage] = useState(1)
  const [detailBooking, setDetailBooking] = useState<BookingItem | null>(null)
  const [forceCancelTarget, setForceCancelTarget] = useState<BookingItem | null>(null)

  const bookingsQuery = useQuery({
    queryKey: [
      'admin',
      'bookings',
      status,
      paymentStatus,
      sportType,
      debouncedDistrict,
      debouncedUtmSource,
      debouncedSearch,
      from,
      to,
      page,
    ],
    queryFn: () =>
      listAdminBookings({
        page,
        limit: 15,
        status: status || undefined,
        paymentStatus: paymentStatus || undefined,
        sportType: sportType || undefined,
        district: debouncedDistrict || undefined,
        utmSource: debouncedUtmSource || undefined,
        search: debouncedSearch || undefined,
        from: from || undefined,
        to: to || undefined,
      }),
  })

  const bookings = bookingsQuery.data?.data ?? []
  const meta = bookingsQuery.data?.meta

  const handleReset = () => {
    setStatus('')
    setPaymentStatus('')
    setSportType('')
    setDistrict('')
    setUtmSource('')
    setSearch('')
    setFrom('')
    setTo('')
    setPage(1)
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-h2 font-bold text-primary">
              Giám sát lịch đặt sân toàn sàn
            </h1>
            <p className="mt-1 text-micro text-secondary">
              Dữ liệu drill-down chi tiết từ Dashboard BI theo bộ môn, khu vực, UTM và ngày.
            </p>
          </div>
          <Button
            variant="secondary"
            onClick={handleReset}
            leftIcon={<RotateCcw className="h-4 w-4" />}
          >
            Đặt lại bộ lọc
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label="Tìm mã / khách hàng"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder="BK-..., tên hoặc email"
          />
          <Select
            label="Trạng thái lịch"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as BookingStatus | '')
              setPage(1)
            }}
            options={[
              { value: '', label: 'Tất cả' },
              ...Object.entries(BOOKING_STATUS_LABELS).map(([value, label]) => ({
                value,
                label,
              })),
            ]}
          />
          <Select
            label="Thanh toán"
            value={paymentStatus}
            onChange={(e) => {
              setPaymentStatus(e.target.value as PaymentStatus | '')
              setPage(1)
            }}
            options={[
              { value: '', label: 'Tất cả' },
              ...Object.entries(PAYMENT_STATUS_LABELS).map(([value, label]) => ({
                value,
                label,
              })),
            ]}
          />
          <Select
            label="Bộ môn"
            value={sportType}
            onChange={(e) => {
              setSportType(e.target.value as SportType | '')
              setPage(1)
            }}
            options={[
              { value: '', label: 'Tất cả môn' },
              ...SPORT_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
            ]}
          />
          <Input
            label="Quận / Khu vực"
            value={district}
            onChange={(e) => {
              setDistrict(e.target.value)
              setPage(1)
            }}
            placeholder="VD: Quận Bình Thạnh"
          />
          <Input
            label="Nguồn UTM"
            value={utmSource}
            onChange={(e) => {
              setUtmSource(e.target.value)
              setPage(1)
            }}
            placeholder="google / facebook / direct"
          />
          <Input
            label="Từ ngày"
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value)
              setPage(1)
            }}
          />
          <Input
            label="Đến ngày"
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value)
              setPage(1)
            }}
          />
        </div>
      </section>

      {bookingsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" rounded="lg" />
      ) : bookingsQuery.isError ? (
        <EmptyState
          title="Không thể tải lịch đặt sân"
          description={getApiErrorMessage(bookingsQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant="booking" onClick={() => void bookingsQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : bookings.length === 0 ? (
        <EmptyState
          title="Chưa có lịch đặt sân nào"
          description="Không có bản ghi khớp bộ lọc hiện tại."
        />
      ) : (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Mã booking</TableHeaderCell>
                <TableHeaderCell>Khách hàng</TableHeaderCell>
                <TableHeaderCell>Cụm sân / Khu vực</TableHeaderCell>
                <TableHeaderCell>Môn & Giờ chơi</TableHeaderCell>
                <TableHeaderCell>Thanh toán</TableHeaderCell>
                <TableHeaderCell>Trạng thái</TableHeaderCell>
                <TableHeaderCell>Xem</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {bookings.map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums">
                    {b.bookingCode}
                  </TableCell>
                  <TableCell>{b.user?.fullName ?? `#${b.userId}`}</TableCell>
                  <TableCell>
                    <p className="font-bold text-primary">
                      {b.court?.venue.name ?? 'Cụm sân'}
                    </p>
                    <p className="text-micro text-secondary">{b.district}</p>
                  </TableCell>
                  <TableCell>
                    <p>{SPORT_LABELS[b.sportType]}</p>
                    <p className="font-mono text-micro tabular-nums text-secondary">
                      {formatDateVi(b.bookingDate)} |{' '}
                      {formatTimeRange(b.startTime, b.endTime)}
                    </p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums text-booking">
                    {formatVnd(b.finalAmount)}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      <Badge variant={b.status === 'CANCELLED' ? 'error' : 'success'}>
                        {BOOKING_STATUS_LABELS[b.status]}
                      </Badge>
                      <Badge
                        variant={
                          b.paymentStatus === 'PAID'
                            ? 'success'
                            : b.paymentStatus === 'FAILED'
                              ? 'error'
                              : 'neutral'
                        }
                      >
                        {PAYMENT_STATUS_LABELS[b.paymentStatus]}
                      </Badge>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        onClick={() => setDetailBooking(b)}
                        leftIcon={<Eye className="h-4 w-4" />}
                      >
                        Chi tiết
                      </Button>
                      {b.status === 'PENDING_HOLD' || b.status === 'CONFIRMED' ? (
                        <Button
                          variant="danger"
                          onClick={() => setForceCancelTarget(b)}
                        >
                          Hủy
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {meta ? (
            <Pagination
              page={meta.page}
              totalPages={meta.totalPages}
              onPageChange={setPage}
            />
          ) : null}
        </section>
      )}

      <Modal
        open={Boolean(detailBooking)}
        onClose={() => setDetailBooking(null)}
        title={`Chi tiết lịch đặt ${detailBooking?.bookingCode ?? ''}`}
      >
        {detailBooking ? (
          <div className="flex flex-col gap-2 text-micro">
            <p>
              <strong>Khách hàng:</strong> {detailBooking.user?.fullName} (
              {detailBooking.user?.phoneNumber})
            </p>
            <p>
              <strong>Cụm sân:</strong> {detailBooking.court?.venue.name} |{' '}
              {detailBooking.court?.name} ({detailBooking.district})
            </p>
            <p>
              <strong>Giờ sử dụng:</strong> {formatDateVi(detailBooking.bookingDate)} |{' '}
              {formatTimeRange(detailBooking.startTime, detailBooking.endTime)}
            </p>
            <p>
              <strong>Ngày tạo:</strong> {formatDateTimeVi(detailBooking.createdAt)}
            </p>
            <p>
              <strong>Giá gốc / Giảm / Hoa hồng / Thực thu:</strong>{' '}
              {formatVnd(detailBooking.courtPrice)} / -{formatVnd(detailBooking.voucherDiscount)}{' '}
              / {formatVnd(detailBooking.platformCommission)} /{' '}
              <strong className="text-booking">{formatVnd(detailBooking.finalAmount)}</strong>
            </p>
            {detailBooking.cancelReason ? (
              <p className="text-error">
                <strong>Lý do hủy:</strong> {detailBooking.cancelReason}
              </p>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <ForceCancelBookingModal
        booking={forceCancelTarget}
        onClose={() => setForceCancelTarget(null)}
      />
    </div>
  )
}
