'use client'

import { useState } from 'react'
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
import { apiFetch, ApiClientError } from '@/lib/api'
import { formatDateTimeVi, formatVnd } from '@/lib/format'
import {
  createPresetDateRange,
  DashboardDateRangePicker,
  resolveApiDateRange,
  type DashboardDateRangeValue,
} from './dashboard-date-range-picker'
import {
  BookingHeatmapGrid,
  RevenueBreakdownBars,
} from './dashboard-summary-charts'
import type {
  AnalyticsOverviewData,
  BookingHeatmapData,
  RevenueBreakdownData,
} from '@/types/analytics'
import type { VenueSummaryItem } from '@/types/booking'
import type { OrderDetailItem } from '@/types/shop'

export function PartnerDashboardView() {
  const [dateRange, setDateRange] = useState<DashboardDateRangeValue>(() =>
    createPresetDateRange(30),
  )
  const { from, to, cacheKey, label } = resolveApiDateRange(dateRange)

  const overviewQuery = useQuery({
    queryKey: ['partner', 'analytics', 'overview', cacheKey],
    queryFn: async () => {
      const res = await apiFetch<AnalyticsOverviewData>(
        `/seo-analytics/analytics/overview?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      )
      return res.data
    },
  })

  const revenueQuery = useQuery({
    queryKey: ['partner', 'analytics', 'revenue', cacheKey],
    queryFn: async () => {
      const res = await apiFetch<RevenueBreakdownData>(
        `/seo-analytics/analytics/revenue-breakdown?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&granularity=day`,
      )
      return res.data
    },
  })

  const heatmapQuery = useQuery({
    queryKey: ['partner', 'analytics', 'heatmap', cacheKey],
    queryFn: async () => {
      const res = await apiFetch<BookingHeatmapData>(
        `/seo-analytics/analytics/heatmap?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      )
      return res.data
    },
  })

  const venuesQuery = useQuery({
    queryKey: ['partner', 'venues', 'mine'],
    queryFn: async () => {
      const res = await apiFetch<VenueSummaryItem[]>('/booking-o2o/venues/mine?page=1&limit=5')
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
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Tổng quan vận hành Đối tác</h1>
          <p className="mt-1 text-micro text-secondary">
            Theo dõi doanh thu sân, đơn hàng phụ trợ tại sân và lịch đặt mới nhất.
          </p>
        </div>
        <DashboardDateRangePicker value={dateRange} onChange={setDateRange} />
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
            overviewQuery.error instanceof ApiClientError
              ? overviewQuery.error.message
              : 'Vui lòng thử lại sau.'
          }
          action={
            <Button variant="booking" onClick={() => void overviewQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : (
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
              <p className="text-label font-bold text-secondary">Doanh thu Shop & Thuê đồ</p>
              <ShoppingBag className="h-5 w-5 text-shop" strokeWidth={1.75} />
            </div>
            <p className="mt-2 font-mono text-h1 font-bold tabular-nums text-shop">
              {formatVnd(kpis?.orderRevenue ?? '0')}
            </p>
            <p className="mt-1 text-micro text-secondary">Gồm đơn online và đơn tại sân</p>
          </div>

          <div className="rounded-lg bg-surface p-6">
            <div className="flex items-center justify-between">
              <p className="text-label font-bold text-secondary">Tổng lượt đặt sân</p>
              <CalendarDays className="h-5 w-5 text-booking" strokeWidth={1.75} />
            </div>
            <p className="mt-2 font-mono text-h1 font-bold tabular-nums text-primary">
              {kpis?.totalBookings ?? 0}
            </p>
            <p className="mt-1 text-micro text-secondary">Đã thanh toán thành công</p>
          </div>

          <div className="rounded-lg bg-surface p-6">
            <div className="flex items-center justify-between">
              <p className="text-label font-bold text-secondary">Tổng đơn hàng</p>
              <TrendingUp className="h-5 w-5 text-primary" strokeWidth={1.75} />
            </div>
            <p className="mt-2 font-mono text-h1 font-bold tabular-nums text-primary">
              {kpis?.totalOrders ?? 0}
            </p>
            <p className="mt-1 text-micro text-secondary">
              Tổng doanh thu: {formatVnd(kpis?.totalRevenue ?? '0')}
            </p>
          </div>
        </section>
      )}

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
          <h2 className="text-h2 font-bold text-primary">Doanh thu Sân vs Phụ trợ</h2>
          {revenueQuery.isLoading ? (
            <Skeleton className="h-56 w-full" rounded="lg" />
          ) : (
            <RevenueBreakdownBars series={revenueQuery.data?.series ?? []} />
          )}
        </div>

        <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
          <h2 className="text-h2 font-bold text-primary">Mật độ lấp đầy khung giờ</h2>
          {heatmapQuery.isLoading ? (
            <Skeleton className="h-56 w-full" rounded="lg" />
          ) : (
            <BookingHeatmapGrid cells={heatmapQuery.data?.cells ?? []} />
          )}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="flex flex-col gap-4 rounded-lg bg-surface p-6">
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

        <div className="flex flex-col gap-4 rounded-lg bg-surface p-6">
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
