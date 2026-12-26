'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  AlertTriangle,
  Download,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Store,
  Wallet,
} from 'lucide-react'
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
import { formatDateTimeVi, formatDisplayIp, formatVnd } from '@/lib/format'
import { SPORT_OPTIONS } from '@/features/booking-o2o/schemas/booking.schema'
import { listVenues } from '@/features/booking-o2o/services/venue.service'
import { listSecurityAuditLogs } from '@/features/identity/services/admin-user.service'
import { listShops } from '@/features/marketplace/services/shop.service'
import {
  getAnalyticsOverview,
  getBookingHeatmap,
  getConversionFunnel,
  getDistrictDensity,
  getOperationalSafety,
  getRevenueBreakdown,
  getUtmAttribution,
} from '../services/analytics.service'
import {
  createPresetDateRange,
  DashboardDateRangePicker,
  resolveApiDateRange,
  type DashboardDateRangeValue,
} from './dashboard-date-range-picker'
import type { SecurityAuditLogItem } from '@/types/auth'
import type { SportType } from '@/types/booking'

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
const OperationalSafetyPanel = dynamic(
  () => import('./admin-bi-charts').then((m) => m.OperationalSafetyPanel),
  { ssr: false, loading: () => <Skeleton className="h-80 w-full" rounded="lg" /> },
)
const VietnamProvinceMapEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.VietnamProvinceMapEChart),
  { ssr: false, loading: () => <Skeleton className="h-80 w-full" rounded="lg" /> },
)

function escapeCsvCell(value: string | number): string {
  const str = String(value)
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function AdminDashboardView() {
  const [dateRange, setDateRange] = useState<DashboardDateRangeValue>(() =>
    createPresetDateRange(30),
  )
  const [sportType, setSportType] = useState<SportType | ''>('')
  const [district, setDistrict] = useState('')
  const [utmSource, setUtmSource] = useState('')
  const [last24hIso] = useState(() => new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())

  const { from, to, cacheKey } = resolveApiDateRange(dateRange)
  const diffDays =
    (new Date(dateRange.toDate).getTime() - new Date(dateRange.fromDate).getTime()) /
    (24 * 60 * 60 * 1000)
  const granularity: 'day' | 'month' = diffDays > 35 ? 'month' : 'day'

  const filterParams = {
    from,
    to,
    ...(sportType ? { sportType } : {}),
    ...(district ? { district } : {}),
    ...(utmSource ? { utmSource } : {}),
  }
  const filterKey = `${cacheKey}|${sportType}|${district}|${utmSource}`

  const pendingVenuesQuery = useQuery({
    queryKey: ['admin', 'pending-count', 'venues'],
    queryFn: () => listVenues({ includeAll: true, status: 'PENDING', limit: 1 }),
  })

  const pendingShopsQuery = useQuery({
    queryKey: ['admin', 'pending-count', 'shops'],
    queryFn: () => listShops({ includeAll: true, status: 'PENDING', limit: 1 }),
  })

  const criticalAuditQuery = useQuery({
    queryKey: ['admin', 'pending-count', 'critical-audit', last24hIso],
    queryFn: () =>
      listSecurityAuditLogs({ severity: 'CRITICAL', from: last24hIso, limit: 1 }),
  })

  const overviewQuery = useQuery({
    queryKey: ['admin', 'analytics', 'overview', filterKey],
    queryFn: () => getAnalyticsOverview(filterParams),
  })

  const revenueQuery = useQuery({
    queryKey: ['admin', 'analytics', 'revenue', filterKey, granularity],
    queryFn: () => getRevenueBreakdown(filterParams, granularity),
  })

  const districtsQuery = useQuery({
    queryKey: ['admin', 'analytics', 'districts', filterKey],
    queryFn: () => getDistrictDensity(filterParams),
  })

  const heatmapQuery = useQuery({
    queryKey: ['admin', 'analytics', 'heatmap', filterKey],
    queryFn: () => getBookingHeatmap(filterParams),
  })

  const funnelQuery = useQuery({
    queryKey: ['admin', 'analytics', 'funnel', cacheKey, utmSource],
    queryFn: () =>
      getConversionFunnel({
        from,
        to,
        ...(utmSource ? { utmSource } : {}),
      }),
  })

  const safetyQuery = useQuery({
    queryKey: ['admin', 'analytics', 'safety', cacheKey],
    queryFn: () => getOperationalSafety({ from, to }),
  })

  const utmQuery = useQuery({
    queryKey: ['admin', 'analytics', 'utm', filterKey],
    queryFn: () => getUtmAttribution(filterParams),
  })

  const auditLogsQuery = useQuery({
    queryKey: ['admin', 'audit-logs', 'recent'],
    queryFn: async () => {
      const res = await apiFetch<SecurityAuditLogItem[]>('/identity/audit-logs?page=1&limit=8')
      return res.data
    },
  })

  const kpis = overviewQuery.data?.kpis
  const pendingVenuesCount = pendingVenuesQuery.data?.meta?.totalItems ?? 0
  const pendingShopsCount = pendingShopsQuery.data?.meta?.totalItems ?? 0
  const criticalAuditCount = criticalAuditQuery.data?.meta?.totalItems ?? 0
  const paymentFailureRate = safetyQuery.data?.paymentHealth.failureRatePercent ?? 0
  const paymentFailedCount = safetyQuery.data?.paymentHealth.failedCount ?? 0

  const districtOptions = Array.from(
    new Set((districtsQuery.data?.districts ?? []).map((d) => d.district).filter(Boolean)),
  )
  const utmOptions = Array.from(
    new Set(['direct', ...(utmQuery.data?.sources ?? []).map((s) => s.source).filter(Boolean)]),
  )

  const handleExportCsv = () => {
    const lines: string[] = []
    lines.push('DatSanVN - Bao cao BI')
    lines.push(`Ky bao cao,${escapeCsvCell(dateRange.fromDate)},${escapeCsvCell(dateRange.toDate)}`)
    lines.push(`Bo loc,${escapeCsvCell(sportType || 'Tat ca mon')},${escapeCsvCell(district || 'Tat ca khu vuc')},${escapeCsvCell(utmSource || 'Tat ca UTM')}`)
    lines.push('')
    lines.push('KPI,Gia tri')
    lines.push(`Tong GMV,${escapeCsvCell(kpis?.totalRevenue ?? '0')}`)
    lines.push(`Doanh thu san,${escapeCsvCell(kpis?.courtRevenue ?? '0')}`)
    lines.push(`Doanh thu don hang,${escapeCsvCell(kpis?.orderRevenue ?? '0')}`)
    lines.push(`Hoa hong san,${escapeCsvCell(kpis?.totalPlatformCommission ?? '0')}`)
    lines.push(`Tong luot dat san,${escapeCsvCell(kpis?.totalBookings ?? 0)}`)
    lines.push(`Tong don hang,${escapeCsvCell(kpis?.totalOrders ?? 0)}`)
    lines.push(`Ty le chuyen doi (%),${escapeCsvCell(kpis?.conversionRatePercent ?? 0)}`)
    lines.push('')
    lines.push('Chuoi doanh thu,Tien san,Phu tro tai san,San TMDT,Tong,So booking,So don')
    for (const row of revenueQuery.data?.series ?? []) {
      lines.push(
        [
          row.period,
          row.courtRevenue,
          row.auxRevenue,
          row.marketplaceRevenue,
          row.totalRevenue,
          row.bookingCount,
          row.orderCount,
        ]
          .map(escapeCsvCell)
          .join(','),
      )
    }
    lines.push('')
    lines.push('Khu vuc (Quan/Huyen),So booking,Tien san,So don,Tien don,Tong doanh thu')
    for (const d of districtsQuery.data?.districts ?? []) {
      lines.push(
        [d.district, d.bookingCount, d.courtRevenue, d.orderCount, d.orderRevenue, d.totalRevenue]
          .map(escapeCsvCell)
          .join(','),
      )
    }
    lines.push('')
    lines.push('Nguon UTM,Phien,Su kien,Click nghi ngo,Bookings,Orders,Tong doanh thu,Ty le chuyen doi (%)')
    for (const s of utmQuery.data?.sources ?? []) {
      lines.push(
        [
          s.source,
          s.sessions,
          s.events,
          s.suspiciousClicks,
          s.bookings,
          s.orders,
          s.totalRevenue,
          s.conversionRatePercent,
        ]
          .map(escapeCsvCell)
          .join(','),
      )
    }

    const blob = new Blob([`\uFEFF${lines.join('\n')}`], {
      type: 'text/csv;charset=utf-8;',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `datsanvn-bi-${dateRange.fromDate}-to-${dateRange.toDate}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-h2 font-bold text-primary md:text-h1">
              Dashboard BI & Giám sát toàn sàn
            </h1>
            <p className="mt-1 text-micro text-secondary">
              Tổng hợp doanh thu 3 nguồn, phễu chuyển đổi, bản đồ khu vực và an toàn vận hành.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <DashboardDateRangePicker value={dateRange} onChange={setDateRange} />
            <Button
              variant="secondary"
              onClick={handleExportCsv}
              leftIcon={<Download className="h-4 w-4" strokeWidth={1.75} />}
            >
              Xuất CSV
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <select
            aria-label="Lọc theo bộ môn"
            value={sportType}
            onChange={(e) => setSportType(e.target.value as SportType | '')}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả môn thể thao</option>
            {SPORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo quận huyện"
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả Quận/Huyện</option>
            {district && !districtOptions.includes(district) ? (
              <option value={district}>{district}</option>
            ) : null}
            {districtOptions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo nguồn UTM"
            value={utmSource}
            onChange={(e) => setUtmSource(e.target.value)}
            className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
          >
            <option value="">Tất cả nguồn UTM</option>
            {utmOptions.map((src) => (
              <option key={src} value={src}>
                {src}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link
          href="/admin/venues"
          className="flex items-center justify-between gap-3 rounded-lg bg-surface p-5 hover:bg-surface-subtle"
        >
          <div>
            <p className="text-label font-bold text-secondary">Cụm sân chờ duyệt</p>
            <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-primary">
              {pendingVenuesQuery.isLoading ? '-' : pendingVenuesCount}
            </p>
          </div>
          <MapPin
            className={pendingVenuesCount > 0 ? 'h-5 w-5 text-shop' : 'h-5 w-5 text-booking'}
            strokeWidth={1.75}
          />
        </Link>

        <Link
          href="/admin/shops"
          className="flex items-center justify-between gap-3 rounded-lg bg-surface p-5 hover:bg-surface-subtle"
        >
          <div>
            <p className="text-label font-bold text-secondary">Cửa hàng chờ duyệt</p>
            <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-primary">
              {pendingShopsQuery.isLoading ? '-' : pendingShopsCount}
            </p>
          </div>
          <Store
            className={pendingShopsCount > 0 ? 'h-5 w-5 text-shop' : 'h-5 w-5 text-booking'}
            strokeWidth={1.75}
          />
        </Link>

        <Link
          href="/admin/security"
          className="flex items-center justify-between gap-3 rounded-lg bg-surface p-5 hover:bg-surface-subtle"
        >
          <div>
            <p className="text-label font-bold text-secondary">Cảnh báo CRITICAL (24h)</p>
            <p
              className={
                criticalAuditCount > 0
                  ? 'mt-1 font-mono text-h2 font-bold tabular-nums text-error'
                  : 'mt-1 font-mono text-h2 font-bold tabular-nums text-primary'
              }
            >
              {criticalAuditQuery.isLoading ? '-' : criticalAuditCount}
            </p>
          </div>
          <ShieldAlert
            className={criticalAuditCount > 0 ? 'h-5 w-5 text-error' : 'h-5 w-5 text-booking'}
            strokeWidth={1.75}
          />
        </Link>

        <Link
          href="/admin/transactions"
          className="flex items-center justify-between gap-3 rounded-lg bg-surface p-5 hover:bg-surface-subtle"
        >
          <div>
            <p className="text-label font-bold text-secondary">Tỷ lệ thanh toán lỗi</p>
            <p
              className={
                paymentFailureRate >= 5
                  ? 'mt-1 font-mono text-h2 font-bold tabular-nums text-error'
                  : 'mt-1 font-mono text-h2 font-bold tabular-nums text-primary'
              }
            >
              {safetyQuery.isLoading ? '-' : `${paymentFailureRate}%`}
            </p>
            <p className="font-mono text-micro tabular-nums text-secondary">
              {paymentFailedCount} giao dịch thất bại
            </p>
          </div>
          <AlertTriangle
            className={paymentFailureRate >= 5 ? 'h-5 w-5 text-error' : 'h-5 w-5 text-secondary'}
            strokeWidth={1.75}
          />
        </Link>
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
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-lg bg-surface p-4 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <p className="text-label font-bold text-secondary">Tổng GMV toàn sàn</p>
              <Wallet className="h-5 w-5 shrink-0 text-booking" strokeWidth={1.75} />
            </div>
            <p className="mt-2 break-words font-mono text-h2 font-bold tabular-nums text-booking 2xl:text-h1">
              {formatVnd(kpis?.totalRevenue ?? '0')}
            </p>
            <p className="mt-1 text-micro text-secondary">Tổng giá trị đặt sân và đơn hàng.</p>
          </div>

          <div className="rounded-lg bg-surface p-4 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <p className="text-label font-bold text-secondary">Hoa hồng sàn</p>
              <ShoppingBag className="h-5 w-5 shrink-0 text-shop" strokeWidth={1.75} />
            </div>
            <p className="mt-2 break-words font-mono text-h2 font-bold tabular-nums text-shop 2xl:text-h1">
              {formatVnd(kpis?.totalPlatformCommission ?? '0')}
            </p>
            <p className="mt-1 text-micro text-secondary">Tính từ booking và order đã thanh toán.</p>
          </div>

          <div className="rounded-lg bg-surface p-4 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <p className="text-label font-bold text-secondary">Tổng giao dịch</p>
              <Activity className="h-5 w-5 shrink-0 text-primary" strokeWidth={1.75} />
            </div>
            <p className="mt-2 break-words font-mono text-h2 font-bold tabular-nums text-primary 2xl:text-h1">
              {(kpis?.totalBookings ?? 0) + (kpis?.totalOrders ?? 0)}
            </p>
            <p className="mt-1 text-micro text-secondary">
              {kpis?.totalBookings ?? 0} booking sân và {kpis?.totalOrders ?? 0} đơn hàng.
            </p>
          </div>

          <div className="rounded-lg bg-surface p-4 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <p className="text-label font-bold text-secondary">Tỷ lệ chuyển đổi</p>
              <ShieldCheck className="h-5 w-5 shrink-0 text-booking" strokeWidth={1.75} />
            </div>
            <p className="mt-2 break-words font-mono text-h2 font-bold tabular-nums text-primary 2xl:text-h1">
              {kpis?.conversionRatePercent ?? 0}%
            </p>
            <p className="mt-1 text-micro text-secondary">
              {kpis?.suspiciousClicks ?? 0} sự kiện click nghi ngờ đã gắn cờ.
            </p>
          </div>
        </section>
      )}

      <section className="flex flex-col gap-3 rounded-lg bg-surface p-6">
        <h2 className="text-h2 font-bold text-primary">An toàn vận hành & Sức khỏe thanh toán</h2>
        {safetyQuery.isLoading ? (
          <Skeleton className="h-80 w-full" rounded="lg" />
        ) : (
          <OperationalSafetyPanel safety={safetyQuery.data} />
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-lg bg-surface p-6">
        <h2 className="text-h2 font-bold text-primary">Bản đồ mật độ doanh thu Việt Nam</h2>
        {districtsQuery.isLoading ? (
          <Skeleton className="h-80 w-full" rounded="lg" />
        ) : (
          <VietnamProvinceMapEChart
            provinces={districtsQuery.data?.provinces ?? []}
            districts={districtsQuery.data?.districts ?? []}
          />
        )}
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-lg bg-surface p-4 sm:p-6">
          <h2 className="text-h2 font-bold text-primary">Doanh thu 3 nguồn</h2>
          {revenueQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : (
            <RevenueBreakdownEChart
              series={revenueQuery.data?.series ?? []}
              granularity={revenueQuery.data?.granularity ?? 'day'}
            />
          )}
        </div>

        <div className="flex flex-col gap-3 rounded-lg bg-surface p-4 sm:p-6">
          <h2 className="text-h2 font-bold text-primary">Xếp hạng doanh thu theo khu vực</h2>
          {districtsQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : (
            <DistrictRankingEChart districts={districtsQuery.data?.districts ?? []} />
          )}
        </div>

        <div className="flex flex-col gap-3 rounded-lg bg-surface p-4 sm:p-6">
          <h2 className="text-h2 font-bold text-primary">Heatmap khung giờ đặt sân</h2>
          {heatmapQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : (
            <BookingHeatmapEChart cells={heatmapQuery.data?.cells ?? []} />
          )}
        </div>

        <div className="flex flex-col gap-3 rounded-lg bg-surface p-4 sm:p-6">
          <h2 className="text-h2 font-bold text-primary">Phễu chuyển đổi 5 bước</h2>
          {funnelQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : (
            <ConversionFunnelEChart stages={funnelQuery.data?.stages ?? []} />
          )}
        </div>

        <div className="flex flex-col gap-3 rounded-lg bg-surface p-4 sm:p-6 lg:col-span-2">
          <h2 className="text-h2 font-bold text-primary">Hiệu quả nguồn chiến dịch UTM</h2>
          {utmQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : (
            <UtmAttributionEChart sources={utmQuery.data?.sources ?? []} />
          )}
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-h2 font-bold text-primary">Nhật ký bảo mật gần đây</h2>
            <p className="mt-1 text-micro text-secondary">
              Dữ liệu SecurityAuditLog trực tiếp từ hệ thống.
            </p>
          </div>
          <Link
            href="/admin/security"
            className="text-label font-bold text-booking hover:underline"
          >
            Xem tất cả
          </Link>
        </div>

        {auditLogsQuery.isLoading ? (
          <Skeleton className="h-48 w-full" rounded="lg" />
        ) : auditLogsQuery.isError ? (
          <EmptyState
            title="Không thể tải nhật ký bảo mật"
            description={getApiErrorMessage(auditLogsQuery.error, 'Vui lòng thử lại sau.')}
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
                    {formatDisplayIp(log.ipAddress)}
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
