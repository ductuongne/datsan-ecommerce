'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { useQuery } from '@tanstack/react-query'
import { Activity, ShieldCheck, ShoppingBag, Wallet } from 'lucide-react'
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
import type {
  AnalyticsOverviewData,
  BookingHeatmapData,
  ConversionFunnelData,
  DistrictDensityData,
  OperationalSafetyData,
  RevenueBreakdownData,
  UtmAttributionData,
} from '@/types/analytics'
import type { SecurityAuditLogItem } from '@/types/auth'

const RevenueBreakdownEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.RevenueBreakdownEChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" rounded="lg" /> },
)
const BookingHeatmapEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.BookingHeatmapEChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" rounded="lg" /> },
)
const DistrictRankingEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.DistrictRankingEChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" rounded="lg" /> },
)
const ConversionFunnelEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.ConversionFunnelEChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" rounded="lg" /> },
)
const UtmAttributionEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.UtmAttributionEChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" rounded="lg" /> },
)
const OperationalSafetyEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.OperationalSafetyEChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" rounded="lg" /> },
)
const VietnamDensityEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.VietnamDensityEChart),
  { ssr: false, loading: () => <Skeleton className="h-72 w-full" rounded="lg" /> },
)

export function AdminDashboardView() {
  const [dateRange, setDateRange] = useState<DashboardDateRangeValue>(() =>
    createPresetDateRange(30),
  )
  const { from, to, cacheKey } = resolveApiDateRange(dateRange)

  const overviewQuery = useQuery({
    queryKey: ['admin', 'analytics', 'overview', cacheKey],
    queryFn: async () => {
      const res = await apiFetch<AnalyticsOverviewData>(
        `/seo-analytics/analytics/overview?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      )
      return res.data
    },
  })

  const revenueQuery = useQuery({
    queryKey: ['admin', 'analytics', 'revenue', cacheKey],
    queryFn: async () => {
      const res = await apiFetch<RevenueBreakdownData>(
        `/seo-analytics/analytics/revenue-breakdown?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&granularity=day`,
      )
      return res.data
    },
  })

  const districtsQuery = useQuery({
    queryKey: ['admin', 'analytics', 'districts', cacheKey],
    queryFn: async () => {
      const res = await apiFetch<DistrictDensityData>(
        `/seo-analytics/analytics/districts?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      )
      return res.data
    },
  })

  const heatmapQuery = useQuery({
    queryKey: ['admin', 'analytics', 'heatmap', cacheKey],
    queryFn: async () => {
      const res = await apiFetch<BookingHeatmapData>(
        `/seo-analytics/analytics/heatmap?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      )
      return res.data
    },
  })

  const funnelQuery = useQuery({
    queryKey: ['admin', 'analytics', 'funnel', cacheKey],
    queryFn: async () => {
      const res = await apiFetch<ConversionFunnelData>(
        `/seo-analytics/analytics/funnel?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      )
      return res.data
    },
  })

  const safetyQuery = useQuery({
    queryKey: ['admin', 'analytics', 'safety', cacheKey],
    queryFn: async () => {
      const res = await apiFetch<OperationalSafetyData>(
        `/seo-analytics/analytics/operational-safety?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      )
      return res.data
    },
  })

  const utmQuery = useQuery({
    queryKey: ['admin', 'analytics', 'utm', cacheKey],
    queryFn: async () => {
      const res = await apiFetch<UtmAttributionData>(
        `/seo-analytics/analytics/utm-attribution?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      )
      return res.data
    },
  })

  const auditLogsQuery = useQuery({
    queryKey: ['admin', 'audit-logs', 'recent'],
    queryFn: async () => {
      const res = await apiFetch<SecurityAuditLogItem[]>('/identity/audit-logs?page=1&limit=8')
      return res.data
    },
  })

  const kpis = overviewQuery.data?.kpis

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary">Dashboard BI & Giám sát toàn sàn</h1>
          <p className="mt-1 text-micro text-secondary">
            Tổng hợp doanh thu 3 nguồn, phễu chuyển đổi, mật độ khu vực và an toàn vận hành.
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
              <p className="text-label font-bold text-secondary">Tổng GMV toàn sàn</p>
              <Wallet className="h-5 w-5 text-booking" strokeWidth={1.75} />
            </div>
            <p className="mt-2 font-mono text-h1 font-bold tabular-nums text-booking">
              {formatVnd(kpis?.totalRevenue ?? '0')}
            </p>
            <p className="mt-1 text-micro text-secondary">Tổng giá trị đặt sân và đơn hàng.</p>
          </div>

          <div className="rounded-lg bg-surface p-6">
            <div className="flex items-center justify-between">
              <p className="text-label font-bold text-secondary">Hoa hồng sàn</p>
              <ShoppingBag className="h-5 w-5 text-shop" strokeWidth={1.75} />
            </div>
            <p className="mt-2 font-mono text-h1 font-bold tabular-nums text-shop">
              {formatVnd(kpis?.totalPlatformCommission ?? '0')}
            </p>
            <p className="mt-1 text-micro text-secondary">Tính từ booking và order đã thanh toán.</p>
          </div>

          <div className="rounded-lg bg-surface p-6">
            <div className="flex items-center justify-between">
              <p className="text-label font-bold text-secondary">Tổng giao dịch</p>
              <Activity className="h-5 w-5 text-primary" strokeWidth={1.75} />
            </div>
            <p className="mt-2 font-mono text-h1 font-bold tabular-nums text-primary">
              {(kpis?.totalBookings ?? 0) + (kpis?.totalOrders ?? 0)}
            </p>
            <p className="mt-1 text-micro text-secondary">
              {kpis?.totalBookings ?? 0} booking sân và {kpis?.totalOrders ?? 0} đơn hàng.
            </p>
          </div>

          <div className="rounded-lg bg-surface p-6">
            <div className="flex items-center justify-between">
              <p className="text-label font-bold text-secondary">Tỷ lệ chuyển đổi</p>
              <ShieldCheck className="h-5 w-5 text-booking" strokeWidth={1.75} />
            </div>
            <p className="mt-2 font-mono text-h1 font-bold tabular-nums text-primary">
              {kpis?.conversionRatePercent ?? 0}%
            </p>
            <p className="mt-1 text-micro text-secondary">
              {kpis?.suspiciousClicks ?? 0} sự kiện click nghi ngờ đã gắn cờ.
            </p>
          </div>
        </section>
      )}

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
          <h2 className="text-h2 font-bold text-primary">Sức khỏe thanh toán & An toàn vận hành</h2>
          {safetyQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : (
            <OperationalSafetyEChart safety={safetyQuery.data} />
          )}
        </div>

        <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
          <h2 className="text-h2 font-bold text-primary">Bản đồ mật độ doanh thu Việt Nam</h2>
          {districtsQuery.isLoading ? (
            <Skeleton className="h-72 w-full" rounded="lg" />
          ) : (
            <VietnamDensityEChart districts={districtsQuery.data?.districts ?? []} />
          )}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
          <h2 className="text-h2 font-bold text-primary">Doanh thu 3 nguồn</h2>
          {revenueQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : (
            <RevenueBreakdownEChart series={revenueQuery.data?.series ?? []} />
          )}
        </div>

        <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
          <h2 className="text-h2 font-bold text-primary">Xếp hạng doanh thu theo khu vực</h2>
          {districtsQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : (
            <DistrictRankingEChart districts={districtsQuery.data?.districts ?? []} />
          )}
        </div>

        <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
          <h2 className="text-h2 font-bold text-primary">Heatmap khung giờ đặt sân</h2>
          {heatmapQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : (
            <BookingHeatmapEChart cells={heatmapQuery.data?.cells ?? []} />
          )}
        </div>

        <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
          <h2 className="text-h2 font-bold text-primary">Phễu chuyển đổi 5 bước</h2>
          {funnelQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : (
            <ConversionFunnelEChart stages={funnelQuery.data?.stages ?? []} />
          )}
        </div>

        <div className="flex flex-col gap-3 rounded-lg bg-surface p-6 lg:col-span-2">
          <h2 className="text-h2 font-bold text-primary">Hiệu quả nguồn chiến dịch UTM</h2>
          {utmQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : (
            <UtmAttributionEChart sources={utmQuery.data?.sources ?? []} />
          )}
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div>
          <h2 className="text-h2 font-bold text-primary">Nhật ký bảo mật gần đây</h2>
          <p className="mt-1 text-micro text-secondary">
            Dữ liệu SecurityAuditLog trực tiếp từ hệ thống.
          </p>
        </div>

        {auditLogsQuery.isLoading ? (
          <Skeleton className="h-48 w-full" rounded="lg" />
        ) : auditLogsQuery.isError ? (
          <EmptyState
            title="Không thể tải nhật ký bảo mật"
            description={
              auditLogsQuery.error instanceof ApiClientError
                ? auditLogsQuery.error.message
                : 'Vui lòng thử lại sau.'
            }
            action={
              <Button variant="booking" onClick={() => void auditLogsQuery.refetch()}>
                Thử lại
              </Button>
            }
          />
        ) : (auditLogsQuery.data ?? []).length === 0 ? (
          <p className="text-micro text-secondary">Chưa có sự kiện bảo mật nào được ghi nhận.</p>
        ) : (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>ID</TableHeaderCell>
                <TableHeaderCell>Hành động</TableHeaderCell>
                <TableHeaderCell>Tác nhân</TableHeaderCell>
                <TableHeaderCell>Đối tượng</TableHeaderCell>
                <TableHeaderCell>Mức độ</TableHeaderCell>
                <TableHeaderCell>IP</TableHeaderCell>
                <TableHeaderCell>Thời gian</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {(auditLogsQuery.data ?? []).map((log) => (
                <TableRow key={log.id}>
                  <TableCell className="font-mono font-bold tabular-nums">#{log.id}</TableCell>
                  <TableCell className="font-mono">{log.actionType}</TableCell>
                  <TableCell>{log.user?.email ?? 'system'}</TableCell>
                  <TableCell>
                    {log.targetEntity}
                    {log.targetId ? ` #${log.targetId}` : ''}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        log.severity === 'CRITICAL'
                          ? 'error'
                          : log.severity === 'WARNING'
                            ? 'shop'
                            : 'success'
                      }
                    >
                      {log.severity}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono tabular-nums text-primary">
                    {log.ipAddress === '::1'
                      ? '127.0.0.1 (::1)'
                      : log.ipAddress?.startsWith('::ffff:')
                        ? log.ipAddress.slice(7)
                        : log.ipAddress || 'Không xác định'}
                  </TableCell>
                  <TableCell className="font-mono tabular-nums text-secondary">
                    {formatDateTimeVi(log.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  )
}
