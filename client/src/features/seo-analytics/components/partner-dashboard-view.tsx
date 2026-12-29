'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { CalendarDays, ShoppingBag, TrendingUp, Wallet } from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  Pagination,
  Select,
  Skeleton,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  getButtonClassName,
} from '@/components/ui'
import { apiFetch, getApiErrorMessage } from '@/lib/api'
import { formatDateTimeVi, formatVnd, getVietnamTodayIso } from '@/lib/format'
import { SPORT_OPTIONS } from '@/features/booking-o2o/schemas/booking.schema'
import {
  getMyWallet,
  listMyTransactions,
} from '@/features/match-payment/services/payment.service'
import {
  getAnalyticsOverview,
  getBookingHeatmap,
  getRevenueBreakdown,
} from '../services/analytics.service'
import {
  createPresetDateRange,
  DashboardDateRangePicker,
  resolveApiDateRange,
  type DashboardDateRangeValue,
} from './dashboard-date-range-picker'
import { getSportLabelSafe } from './admin-bi-charts'
import { Chapter3KpiGrid } from './chapter3-kpi-grid'
import type { AnalyticsGranularity } from '@/types/analytics'
import type { SportType, VenueSummaryItem } from '@/types/booking'
import type { OrderDetailItem } from '@/types/shop'

const RevenueBreakdownEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.RevenueBreakdownEChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" rounded="lg" /> },
)
const BookingHeatmapEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.BookingHeatmapEChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" rounded="lg" /> },
)

export function PartnerDashboardView() {
  const [dateRange, setDateRange] = useState<DashboardDateRangeValue>(() =>
    createPresetDateRange(90),
  )
  const [venueId, setVenueId] = useState<string>('')
  const [sportType, setSportType] = useState<SportType | ''>('')
  const [payoutPage, setPayoutPage] = useState(1)

  const { from, to, cacheKey, label } = resolveApiDateRange(dateRange)
  const diffDays =
    (new Date(dateRange.toDate).getTime() - new Date(dateRange.fromDate).getTime()) /
    (24 * 60 * 60 * 1000)
  const granularity: 'day' | 'month' = diffDays > 35 ? 'month' : 'day'

  const filterParams = {
    from,
    to,
    ...(venueId ? { venueId: Number(venueId) } : {}),
    ...(sportType ? { sportType } : {}),
  }
  const filterKey = `${cacheKey}:${venueId}:${sportType}`

  const overviewQuery = useQuery({
    queryKey: ['partner', 'analytics', 'overview', filterKey],
    queryFn: () => getAnalyticsOverview(filterParams),
  })
  const revenueQuery = useQuery({
    queryKey: ['partner', 'analytics', 'revenue', filterKey, granularity],
    queryFn: () => getRevenueBreakdown(filterParams, granularity),
  })
  const heatmapQuery = useQuery({
    queryKey: ['partner', 'analytics', 'heatmap', filterKey],
    queryFn: () => getBookingHeatmap(filterParams),
  })
  const venuesQuery = useQuery({
    queryKey: ['partner', 'venues', 'mine', 'dashboard'],
    queryFn: async () => {
      const res = await apiFetch<VenueSummaryItem[]>(
        '/booking-o2o/venues/mine?page=1&limit=50',
      )
      return res.data
    },
  })
  const ordersQuery = useQuery({
    queryKey: ['partner', 'orders', 'recent'],
    queryFn: async () => {
      const res = await apiFetch<OrderDetailItem[]>(
        '/marketplace/orders?scope=shop&page=1&limit=5',
      )
      return res.data
    },
  })
  const walletQuery = useQuery({
    queryKey: ['partner', 'wallet', 'me'],
    queryFn: getMyWallet,
  })
  const payoutsQuery = useQuery({
    queryKey: ['partner', 'payouts', payoutPage],
    queryFn: () =>
      listMyTransactions({ page: payoutPage, limit: 8, onlyPayouts: true }),
  })

  const kpis = overviewQuery.data?.kpis
  const venues = venuesQuery.data ?? []

  const handleDrillDownPeriod = (
    periodIso: string,
    activeGranularity: AnalyticsGranularity,
  ) => {
    if (activeGranularity === 'month' && /^\d{4}-\d{2}/.test(periodIso)) {
      const year = Number(periodIso.slice(0, 4))
      const month = Number(periodIso.slice(5, 7))
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
      const mm = String(month).padStart(2, '0')
      const todayIso = getVietnamTodayIso()
      const monthEnd = `${year}-${mm}-${String(lastDay).padStart(2, '0')}`
      const toDate = monthEnd > todayIso ? todayIso : monthEnd
      setDateRange({
        preset: 'custom',
        fromDate: `${year}-${mm}-01`,
        toDate,
      })
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-h2 font-bold text-primary">
              Tổng quan vận hành Đối tác
            </h1>
            <p className="mt-1 text-micro text-secondary">
              Theo dõi doanh thu sân, đơn phụ trợ tại sân và khung giờ cao điểm theo từng cụm sân.
            </p>
          </div>
          <DashboardDateRangePicker value={dateRange} onChange={setDateRange} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
          <Select
            label="Lọc cụm sân"
            value={venueId}
            onChange={(e) => setVenueId(e.target.value)}
            options={[
              { value: '', label: 'Tất cả cụm sân của tôi' },
              ...venues.map((v) => ({ value: String(v.id), label: v.name })),
            ]}
          />
          <Select
            label="Lọc bộ môn"
            value={sportType}
            onChange={(e) => setSportType(e.target.value as SportType | '')}
            options={[
              { value: '', label: 'Tất cả bộ môn' },
              ...SPORT_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
            ]}
          />
        </div>
      </section>

      {overviewQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-32 w-full" rounded="lg" />
          ))}
        </div>
      ) : overviewQuery.isError ? (
        <EmptyState
          title="Không thể tải số liệu tổng quan"
          description={getApiErrorMessage(overviewQuery.error, 'Vui lòng thử lại sau.')}
          action={
            <Button variant="booking" onClick={() => void overviewQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-lg bg-surface p-6">
              <div className="flex items-center justify-between">
                <p className="text-label font-bold text-secondary">Doanh thu đặt sân</p>
                <Wallet className="h-5 w-5 text-booking" strokeWidth={1.75} />
              </div>
              <p className="mt-2 font-mono text-h1 font-bold tabular-nums text-booking">
                {formatVnd(kpis?.courtRevenue ?? '0')}
              </p>
              <p className="mt-1 text-micro text-secondary">{label}</p>
            </div>
            <div className="rounded-lg bg-surface p-6">
              <div className="flex items-center justify-between">
                <p className="text-label font-bold text-secondary">
                  Doanh thu Shop & Thuê đồ
                </p>
                <ShoppingBag className="h-5 w-5 text-shop" strokeWidth={1.75} />
              </div>
              <p className="mt-2 font-mono text-h1 font-bold tabular-nums text-shop">
                {formatVnd(kpis?.orderRevenue ?? '0')}
              </p>
              <p className="mt-1 text-micro text-secondary">
                Gồm đơn online và đơn tại sân
              </p>
            </div>
            <Link
              href="/partner/bookings"
              className="rounded-lg bg-surface p-6 hover:bg-surface-subtle"
            >
              <div className="flex items-center justify-between">
                <p className="text-label font-bold text-secondary">Tổng lượt đặt sân</p>
                <CalendarDays className="h-5 w-5 text-booking" strokeWidth={1.75} />
              </div>
              <p className="mt-2 font-mono text-h1 font-bold tabular-nums text-primary">
                {kpis?.totalBookings ?? 0}
              </p>
              <p className="mt-1 text-micro text-booking">Đã thanh toán thành công</p>
            </Link>
            <Link
              href="/partner/orders"
              className="rounded-lg bg-surface p-6 hover:bg-surface-subtle"
            >
              <div className="flex items-center justify-between">
                <p className="text-label font-bold text-secondary">Tổng đơn hàng</p>
                <TrendingUp className="h-5 w-5 text-primary" strokeWidth={1.75} />
              </div>
              <p className="mt-2 font-mono text-h1 font-bold tabular-nums text-primary">
                {kpis?.totalOrders ?? 0}
              </p>
              <p className="mt-1 text-micro text-secondary">
                Tổng doanh thu:{' '}
                <span className="font-mono tabular-nums">
                  {formatVnd(kpis?.totalRevenue ?? '0')}
                </span>
              </p>
            </Link>
          </section>
          <Chapter3KpiGrid kpis={kpis} showCartAbandonment={false} />
        </>
      )}

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
          <div>
            <h2 className="text-h2 font-bold text-primary">
              Doanh thu Sân vs Phụ trợ
            </h2>
            <p className="mt-1 text-micro text-secondary">
              {granularity === 'month'
                ? 'Bấm cột tháng để xem chi tiết từng ngày.'
                : 'Số liệu doanh thu theo từng ngày trong kỳ lọc.'}
            </p>
          </div>
          {revenueQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : revenueQuery.isError ? (
            <EmptyState
              title="Không thể tải biểu đồ doanh thu"
              description={getApiErrorMessage(revenueQuery.error, 'Vui lòng thử lại sau.')}
              action={
                <Button variant="booking" onClick={() => void revenueQuery.refetch()}>
                  Thử lại
                </Button>
              }
            />
          ) : (
            <RevenueBreakdownEChart
              series={revenueQuery.data?.series ?? []}
              granularity={revenueQuery.data?.granularity ?? granularity}
              onSelectPeriod={
                granularity === 'month' ? handleDrillDownPeriod : undefined
              }
            />
          )}
        </div>
        <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
          <h2 className="text-h2 font-bold text-primary">
            Heatmap khung giờ lấp đầy
          </h2>
          {heatmapQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : heatmapQuery.isError ? (
            <EmptyState
              title="Không thể tải heatmap khung giờ"
              description={getApiErrorMessage(heatmapQuery.error, 'Vui lòng thử lại sau.')}
              action={
                <Button variant="booking" onClick={() => void heatmapQuery.refetch()}>
                  Thử lại
                </Button>
              }
            />
          ) : (
            <BookingHeatmapEChart
              cells={heatmapQuery.data?.cells ?? []}
              sportLabel={getSportLabelSafe(sportType)}
              totalAvailableCourts={heatmapQuery.data?.totalAvailableCourts}
              periodDays={Math.max(1, Math.round(diffDays) + 1)}
            />
          )}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <h2 className="text-h2 font-bold text-primary">Cụm sân của tôi</h2>
          {venuesQuery.isLoading ? (
            <Skeleton className="h-40 w-full" rounded="lg" />
          ) : venuesQuery.isError ? (
            <EmptyState
              title="Không thể tải danh sách cụm sân"
              description={getApiErrorMessage(venuesQuery.error, 'Vui lòng thử lại sau.')}
              action={
                <Button variant="booking" onClick={() => void venuesQuery.refetch()}>
                  Thử lại
                </Button>
              }
            />
          ) : venues.length === 0 ? (
            <p className="text-micro text-secondary">Bạn chưa tạo cụm sân nào.</p>
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Tên cụm sân</TableHeaderCell>
                  <TableHeaderCell>Khu vực</TableHeaderCell>
                  <TableHeaderCell>Sân con</TableHeaderCell>
                  <TableHeaderCell>Trạng thái</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {venues.slice(0, 5).map((venue) => (
                  <TableRow key={venue.id}>
                    <TableCell className="font-bold">{venue.name}</TableCell>
                    <TableCell>{venue.district}</TableCell>
                    <TableCell className="font-mono tabular-nums">
                      {venue._count?.courts ?? 0}
                    </TableCell>
                    <TableCell>
                      <StatusBadge domain="venue" status={venue.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
        <div className="flex flex-col gap-4 rounded-lg bg-surface p-6">
          <h2 className="text-h2 font-bold text-primary">Đơn hàng gần đây</h2>
          {ordersQuery.isLoading ? (
            <Skeleton className="h-40 w-full" rounded="lg" />
          ) : ordersQuery.isError ? (
            <EmptyState
              title="Không thể tải đơn hàng gần đây"
              description={getApiErrorMessage(ordersQuery.error, 'Vui lòng thử lại sau.')}
              action={
                <Button variant="booking" onClick={() => void ordersQuery.refetch()}>
                  Thử lại
                </Button>
              }
            />
          ) : (ordersQuery.data ?? []).length === 0 ? (
            <p className="text-micro text-secondary">Chưa có đơn hàng nào.</p>
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Mã đơn</TableHeaderCell>
                  <TableHeaderCell>Tổng tiền</TableHeaderCell>
                  <TableHeaderCell>Trạng thái</TableHeaderCell>
                  <TableHeaderCell>Thời gian</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(ordersQuery.data ?? []).map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="font-mono font-bold tabular-nums">
                      {order.orderCode}
                    </TableCell>
                    <TableCell className="font-mono font-bold tabular-nums">
                      {formatVnd(order.finalTotal)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge domain="order" status={order.status} />
                    </TableCell>
                    <TableCell className="font-mono tabular-nums text-secondary">
                      {formatDateTimeVi(order.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-h2 font-bold text-primary">
              Ví đối tác &amp; Lịch sử giải ngân
            </h2>
            <p className="mt-1 text-micro text-secondary">
              Tiền thực nhận sau trừ hoa hồng sàn được cộng tự động khi ca sân hoặc đơn hàng hoàn tất.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-lg bg-booking-soft px-4 py-2 text-right">
              <p className="text-micro font-bold text-booking">Số dư ví hiện tại</p>
              <p className="font-mono text-h2 font-bold tabular-nums text-booking">
                {walletQuery.isLoading
                  ? '...'
                  : walletQuery.isError
                    ? 'Không tải được'
                    : formatVnd(walletQuery.data?.walletBalance ?? '0')}
              </p>
            </div>
            <Link
              href="/tai-khoan"
              className={getButtonClassName({ variant: 'secondary' })}
            >
              Xem toàn bộ giao dịch
            </Link>
          </div>
        </div>
        {payoutsQuery.isLoading ? (
          <Skeleton className="h-44 w-full" rounded="lg" />
        ) : payoutsQuery.isError ? (
          <EmptyState
            title="Không thể tải lịch sử giải ngân"
            description={getApiErrorMessage(payoutsQuery.error, 'Vui lòng thử lại sau.')}
            action={
              <Button variant="booking" onClick={() => void payoutsQuery.refetch()}>
                Thử lại
              </Button>
            }
          />
        ) : (payoutsQuery.data?.data ?? []).length === 0 ? (
          <p className="text-micro text-secondary">
            Chưa có giao dịch giải ngân nào. Hoàn tất ca sân hoặc đơn hàng đã thanh toán để nhận tiền về ví.
          </p>
        ) : (
          <>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Mã giải ngân</TableHeaderCell>
                  <TableHeaderCell>Nguồn</TableHeaderCell>
                  <TableHeaderCell>Mã liên kết</TableHeaderCell>
                  <TableHeaderCell>Số tiền thực nhận</TableHeaderCell>
                  <TableHeaderCell>Thời gian</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(payoutsQuery.data?.data ?? []).map((tx) => {
                  const isBooking = tx.providerTransId.startsWith('PAYOUT-BK-')
                  return (
                    <TableRow key={tx.id}>
                      <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums">
                        {tx.providerTransId}
                      </TableCell>
                      <TableCell>
                        <Badge variant={isBooking ? 'success' : 'shop'}>
                          {isBooking ? 'Đặt sân' : 'Đơn hàng'}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-micro tabular-nums">
                        {tx.booking?.bookingCode ?? tx.order?.orderCode ?? '-'}
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums text-booking">
                        +{formatVnd(tx.amount)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono tabular-nums text-secondary">
                        {formatDateTimeVi(tx.createdAt)}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
            {payoutsQuery.data?.meta ? (
              <Pagination
                page={payoutsQuery.data.meta.page}
                totalPages={payoutsQuery.data.meta.totalPages}
                onPageChange={setPayoutPage}
              />
            ) : null}
          </>
        )}
      </section>
    </div>
  )
}
