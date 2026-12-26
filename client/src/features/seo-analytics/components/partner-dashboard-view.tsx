'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { useQuery } from '@tanstack/react-query'
import { CalendarDays, ShoppingBag, TrendingUp, Wallet } from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui'
import { apiFetch, getApiErrorMessage } from '@/lib/api'
import { formatDateTimeVi, formatVnd } from '@/lib/format'
import {
  getAnalyticsOverview,
  getBookingHeatmap,
  getRevenueBreakdown,
  getUtmAttribution,
} from '../services/analytics.service'
import {
  createPresetDateRange,
  DashboardDateRangePicker,
  resolveApiDateRange,
  type DashboardDateRangeValue,
} from './dashboard-date-range-picker'
import { BookingHeatmapGrid } from './dashboard-summary-charts'
import type { VenueSummaryItem } from '@/types/booking'
import type { OrderDetailItem } from '@/types/shop'

const RevenueBreakdownEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.RevenueBreakdownEChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" rounded="lg" /> },
)
const UtmAttributionEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.UtmAttributionEChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" rounded="lg" /> },
)

export function PartnerDashboardView() {
  const [dateRange, setDateRange] = useState<DashboardDateRangeValue>(() =>
    createPresetDateRange(30),
  )
  const [selectedVenueId, setSelectedVenueId] = useState<number>(0)
  const { from, to, cacheKey, label } = resolveApiDateRange(dateRange)
  const diffDays =
    (new Date(dateRange.toDate).getTime() - new Date(dateRange.fromDate).getTime()) /
    (24 * 60 * 60 * 1000)
  const granularity: 'day' | 'month' = diffDays > 35 ? 'month' : 'day'
  const rangeParams = {
    from,
    to,
    ...(selectedVenueId ? { venueId: selectedVenueId } : {}),
  }

  const overviewQuery = useQuery({
    queryKey: ['partner', 'analytics', 'overview', cacheKey, selectedVenueId],
    queryFn: () => getAnalyticsOverview(rangeParams),
  })

  const revenueQuery = useQuery({
    queryKey: ['partner', 'analytics', 'revenue', cacheKey, granularity, selectedVenueId],
    queryFn: () => getRevenueBreakdown(rangeParams, granularity),
  })

  const heatmapQuery = useQuery({
    queryKey: ['partner', 'analytics', 'heatmap', cacheKey, selectedVenueId],
    queryFn: () => getBookingHeatmap(rangeParams),
  })

  const utmQuery = useQuery({
    queryKey: ['partner', 'analytics', 'utm', cacheKey, selectedVenueId],
    queryFn: () => getUtmAttribution(rangeParams),
  })

  const venuesQuery = useQuery({
    queryKey: ['partner', 'venues', 'mine', 'dashboard'],
    queryFn: async () => {
      const res = await apiFetch<VenueSummaryItem[]>('/booking-o2o/venues/mine?page=1&limit=50')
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

  const kpis = overviewQuery.data?.kpis

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-h2 font-bold text-primary md:text-h1">
              Tổng quan vận hành Đối tác
            </h1>
            <p className="mt-1 text-micro text-secondary">
              Theo dõi doanh thu sân, đơn hàng phụ trợ tại sân và hiệu quả nguồn khách.
            </p>
          </div>
          <DashboardDateRangePicker value={dateRange} onChange={setDateRange} />
        </div>

        {(venuesQuery.data ?? []).length > 0 ? (
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Lọc theo cụm sân"
              value={selectedVenueId}
              onChange={(e) => setSelectedVenueId(Number(e.target.value))}
              className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
            >
              <option value={0}>Tất cả cụm sân</option>
              {(venuesQuery.data ?? []).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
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
          description={
            getApiErrorMessage(overviewQuery.error, 'Vui lòng thử lại sau.')
          }
          action={
            <Button variant="booking" onClick={() => void overviewQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-lg bg-surface p-4 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <p className="text-label font-bold text-secondary">Doanh thu đặt sân</p>
              <Wallet className="h-5 w-5 shrink-0 text-booking" strokeWidth={1.75} />
            </div>
            <p className="mt-2 break-words font-mono text-h2 font-bold tabular-nums text-booking 2xl:text-h1">
              {formatVnd(kpis?.courtRevenue ?? '0')}
            </p>
            <p className="mt-1 text-micro text-secondary">{label}</p>
          </div>

          <div className="rounded-lg bg-surface p-4 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <p className="text-label font-bold text-secondary">Doanh thu Shop & Thuê đồ</p>
              <ShoppingBag className="h-5 w-5 shrink-0 text-shop" strokeWidth={1.75} />
            </div>
            <p className="mt-2 break-words font-mono text-h2 font-bold tabular-nums text-shop 2xl:text-h1">
              {formatVnd(kpis?.orderRevenue ?? '0')}
            </p>
            <p className="mt-1 text-micro text-secondary">Gồm đơn online và đơn tại sân</p>
          </div>

          <div className="rounded-lg bg-surface p-4 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <p className="text-label font-bold text-secondary">Tổng lượt đặt sân</p>
              <CalendarDays className="h-5 w-5 shrink-0 text-booking" strokeWidth={1.75} />
            </div>
            <p className="mt-2 break-words font-mono text-h2 font-bold tabular-nums text-primary 2xl:text-h1">
              {kpis?.totalBookings ?? 0}
            </p>
            <p className="mt-1 text-micro text-secondary">Đã thanh toán thành công</p>
          </div>

          <div className="rounded-lg bg-surface p-4 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <p className="text-label font-bold text-secondary">Tổng đơn hàng</p>
              <TrendingUp className="h-5 w-5 shrink-0 text-primary" strokeWidth={1.75} />
            </div>
            <p className="mt-2 break-words font-mono text-h2 font-bold tabular-nums text-primary 2xl:text-h1">
              {kpis?.totalOrders ?? 0}
            </p>
            <p className="mt-1 text-micro text-secondary">
              Tổng doanh thu: {formatVnd(kpis?.totalRevenue ?? '0')}
            </p>
          </div>
        </section>
      )}

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-lg bg-surface p-4 sm:p-6">
          <h2 className="text-h2 font-bold text-primary">Doanh thu Sân vs Phụ trợ</h2>
          {revenueQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : (
            <RevenueBreakdownEChart
              series={revenueQuery.data?.series ?? []}
              granularity={revenueQuery.data?.granularity ?? granularity}
            />
          )}
        </div>

        <div className="flex flex-col gap-3 rounded-lg bg-surface p-4 sm:p-6">
          <h2 className="text-h2 font-bold text-primary">Mật độ lấp đầy khung giờ</h2>
          {heatmapQuery.isLoading ? (
            <Skeleton className="h-56 w-full" rounded="lg" />
          ) : (
            <BookingHeatmapGrid cells={heatmapQuery.data?.cells ?? []} />
          )}
        </div>

        <div className="flex flex-col gap-3 rounded-lg bg-surface p-6 lg:col-span-2">
          <h2 className="text-h2 font-bold text-primary">Nguồn khách hàng & Chiến dịch UTM</h2>
          {utmQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : (
            <UtmAttributionEChart sources={utmQuery.data?.sources ?? []} />
          )}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="flex flex-col gap-4 rounded-lg bg-surface p-4 sm:p-6">
          <h2 className="text-h2 font-bold text-primary">Cụm sân của tôi</h2>
          {venuesQuery.isLoading ? (
            <Skeleton className="h-40 w-full" rounded="lg" />
          ) : (venuesQuery.data ?? []).length === 0 ? (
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
                {(venuesQuery.data ?? []).map((venue) => (
                  <TableRow key={venue.id}>
                    <TableCell className="font-bold">{venue.name}</TableCell>
                    <TableCell>{venue.district}</TableCell>
                    <TableCell className="font-mono tabular-nums">
                      {venue._count?.courts ?? 0}
                    </TableCell>
                    <TableCell>
                      <Badge variant={venue.status === 'ACTIVE' ? 'success' : 'neutral'}>
                        {venue.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>

        <div className="flex flex-col gap-4 rounded-lg bg-surface p-4 sm:p-6">
          <h2 className="text-h2 font-bold text-primary">Đơn hàng gần đây</h2>
          {ordersQuery.isLoading ? (
            <Skeleton className="h-40 w-full" rounded="lg" />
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
                      <Badge variant={order.status === 'COMPLETED' ? 'success' : 'shop'}>
                        {order.status}
                      </Badge>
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
    </div>
  )
}
