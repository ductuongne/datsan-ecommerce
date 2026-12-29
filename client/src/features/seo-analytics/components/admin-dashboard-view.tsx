'use client'

import { useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Activity,
  Download,
  ExternalLink,
  List,
  Map as MapIcon,
  MapPin,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Store,
  Wallet,
  X,
} from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  SectionCard,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
  getButtonClassName,
} from '@/components/ui'
import { apiFetch, getApiErrorMessage } from '@/lib/api'
import {
  formatDateTimeVi,
  formatDisplayIp,
  formatVnd,
  getVietnamTodayIso,
} from '@/lib/format'
import { SPORT_LABELS, SPORT_OPTIONS } from '@/features/booking-o2o/schemas/booking.schema'
import { listVenues } from '@/features/booking-o2o/services/venue.service'
import { listShops } from '@/features/marketplace/services/shop.service'
import { useToast } from '@/providers/toast-provider'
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
import { getSportLabelSafe } from './admin-bi-charts'
import { Chapter3KpiGrid } from './chapter3-kpi-grid'
import { OperationalSafetySummary } from './dashboard-summary-charts'
import { AdminMarketingPanels } from './admin-marketing-panels'
import type { AnalyticsGranularity } from '@/types/analytics'
import type { SecurityAuditLogItem } from '@/types/auth'
import type { SportType } from '@/types/booking'

type AdminDashboardTab = 'overview' | 'geo' | 'marketing' | 'safety'

const ADMIN_DASHBOARD_TABS = [
  { value: 'overview', label: 'Tổng quan & KPI' },
  { value: 'geo', label: 'Bản đồ & Khu vực' },
  { value: 'marketing', label: 'Phễu & Tiếp thị' },
  { value: 'safety', label: 'An toàn & Bảo mật' },
] as const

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
const SafetyDailyTrendEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.SafetyDailyTrendEChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" rounded="lg" /> },
)
const VietnamDensityEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.VietnamDensityEChart),
  { ssr: false, loading: () => <Skeleton className="h-72 w-full" rounded="lg" /> },
)
const DistrictDensityMap = dynamic(
  () => import('./district-density-map').then((m) => m.DistrictDensityMap),
  { ssr: false, loading: () => <Skeleton className="h-72 w-full" rounded="lg" /> },
)
const VietnamChoroplethMap = dynamic(
  () => import('./vietnam-choropleth-map').then((m) => m.VietnamChoroplethMap),
  { ssr: false, loading: () => <Skeleton className="h-72 w-full" rounded="lg" /> },
)

const UTM_OPTIONS = [
  { value: '', label: 'Tất cả kênh UTM' },
  { value: 'google', label: 'Google' },
  { value: 'facebook', label: 'Facebook' },
  { value: 'tiktok', label: 'TikTok' },
  { value: 'referral', label: 'Referral (Giới thiệu)' },
  { value: 'direct', label: 'Direct (Trực tiếp)' },
] as const

const DEVICE_OPTIONS = [
  { value: '', label: 'Tất cả thiết bị' },
  { value: 'mobile', label: 'Mobile' },
  { value: 'desktop', label: 'Desktop' },
  { value: 'tablet', label: 'Tablet' },
] as const

const DEVICE_LABELS: Record<string, string> = {
  mobile: 'Mobile',
  desktop: 'Desktop',
  tablet: 'Tablet',
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value)
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  if (
    neutralized.includes(',') ||
    neutralized.includes('"') ||
    neutralized.includes('\n') ||
    neutralized.includes('\r')
  ) {
    return `"${neutralized.replaceAll('"', '""')}"`
  }
  return neutralized
}

export function AdminDashboardView() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const [activeTab, setActiveTab] = useState<AdminDashboardTab>('overview')
  const [dateRange, setDateRange] = useState<DashboardDateRangeValue>(() =>
    createPresetDateRange(180),
  )
  const [last24hIso] = useState(() =>
    new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
  )
  const [sportType, setSportType] = useState<SportType | ''>('')
  const [district, setDistrict] = useState<string>('')
  const [utmSource, setUtmSource] = useState<string>('')
  const [deviceType, setDeviceType] = useState<string>('')
  const [densityViewMode, setDensityViewMode] = useState<'map' | 'province' | 'list'>('map')
  const [exportingCsv, setExportingCsv] = useState(false)

  const { from, to, cacheKey } = resolveApiDateRange(dateRange)
  const diffDays =
    (new Date(dateRange.toDate).getTime() - new Date(dateRange.fromDate).getTime()) /
    (24 * 60 * 60 * 1000)
  const granularity: 'day' | 'month' = diffDays > 35 ? 'month' : 'day'

  const filterParams = useMemo(
    () => ({
      from,
      to,
      ...(sportType ? { sportType } : {}),
      ...(district ? { district } : {}),
      ...(utmSource ? { utmSource } : {}),
    }),
    [from, to, sportType, district, utmSource],
  )
  const filterKey = `${cacheKey}:${sportType}:${district}:${utmSource}`

  const showCrossFilters = activeTab !== 'safety'

  const allDistrictsQuery = useQuery({
    queryKey: ['admin', 'analytics', 'district-options', cacheKey],
    queryFn: () => getDistrictDensity({ from, to }),
    staleTime: 60_000,
    enabled: showCrossFilters,
  })
  const overviewQuery = useQuery({
    queryKey: ['admin', 'analytics', 'overview', filterKey],
    queryFn: () => getAnalyticsOverview(filterParams),
    enabled: activeTab === 'overview',
  })
  const revenueQuery = useQuery({
    queryKey: ['admin', 'analytics', 'revenue', filterKey, granularity],
    queryFn: () => getRevenueBreakdown(filterParams, granularity),
    enabled: activeTab === 'overview',
  })
  const heatmapQuery = useQuery({
    queryKey: ['admin', 'analytics', 'heatmap', filterKey],
    queryFn: () => getBookingHeatmap(filterParams),
    enabled: activeTab === 'overview',
  })
  const districtsQuery = useQuery({
    queryKey: ['admin', 'analytics', 'districts', filterKey],
    queryFn: () => getDistrictDensity(filterParams),
    enabled: activeTab === 'geo',
  })
  const funnelQuery = useQuery({
    queryKey: ['admin', 'analytics', 'funnel', cacheKey, utmSource, deviceType, district],
    queryFn: () =>
      getConversionFunnel({
        from,
        to,
        ...(utmSource ? { utmSource } : {}),
        ...(deviceType ? { deviceType } : {}),
        ...(district ? { district } : {}),
      }),
    enabled: activeTab === 'marketing',
  })
  const utmQuery = useQuery({
    queryKey: ['admin', 'analytics', 'utm', filterKey],
    queryFn: () => getUtmAttribution(filterParams),
    enabled: activeTab === 'marketing',
  })
  const safetyQuery = useQuery({
    queryKey: ['admin', 'analytics', 'safety', cacheKey],
    queryFn: () => getOperationalSafety({ from, to }),
    enabled: activeTab === 'safety',
  })
  const auditLogsQuery = useQuery({
    queryKey: ['admin', 'audit-logs', 'recent'],
    queryFn: async () => {
      const res = await apiFetch<SecurityAuditLogItem[]>(
        '/identity/audit-logs?page=1&limit=8',
      )
      return res.data
    },
    enabled: activeTab === 'safety',
  })
  const pendingVenuesQuery = useQuery({
    queryKey: ['admin', 'pending-count', 'venues'],
    queryFn: () => listVenues({ includeAll: true, status: 'PENDING', limit: 1 }),
    enabled: activeTab === 'overview',
  })
  const pendingShopsQuery = useQuery({
    queryKey: ['admin', 'pending-count', 'shops'],
    queryFn: () => listShops({ includeAll: true, status: 'PENDING', limit: 1 }),
    enabled: activeTab === 'overview',
  })
  const criticalAuditQuery = useQuery({
    queryKey: ['admin', 'pending-count', 'critical-audit', last24hIso],
    queryFn: () =>
      apiFetch<SecurityAuditLogItem[]>(
        `/identity/audit-logs?severity=CRITICAL&from=${encodeURIComponent(last24hIso)}&page=1&limit=1`,
      ),
    enabled: activeTab === 'overview',
  })

  const districtOptions = useMemo(
    () =>
      (allDistrictsQuery.data?.districts ?? [])
        .map((d) => d.district)
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, 'vi')),
    [allDistrictsQuery.data],
  )

  const toggleDistrict = (next: string) => {
    setDistrict((prev) => (prev.toLowerCase() === next.toLowerCase() ? '' : next))
  }
  const toggleUtm = (next: string) => {
    setUtmSource((prev) => (prev.toLowerCase() === next.toLowerCase() ? '' : next))
  }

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
      return
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(periodIso)) {
      const ymd = periodIso.slice(0, 10)
      const qs = new URLSearchParams({ from: ymd, to: ymd })
      if (sportType) qs.set('sportType', sportType)
      if (district) qs.set('district', district)
      if (utmSource) qs.set('utmSource', utmSource)
      router.push(`/admin/bookings?${qs.toString()}`)
    }
  }

  const handleExportCsv = async () => {
    setExportingCsv(true)
    try {
      const [overviewData, revenueData, districtsData, utmData] = await Promise.all([
        queryClient.ensureQueryData({
          queryKey: ['admin', 'analytics', 'overview', filterKey],
          queryFn: () => getAnalyticsOverview(filterParams),
        }),
        queryClient.ensureQueryData({
          queryKey: ['admin', 'analytics', 'revenue', filterKey, granularity],
          queryFn: () => getRevenueBreakdown(filterParams, granularity),
        }),
        queryClient.ensureQueryData({
          queryKey: ['admin', 'analytics', 'districts', filterKey],
          queryFn: () => getDistrictDensity(filterParams),
        }),
        queryClient.ensureQueryData({
          queryKey: ['admin', 'analytics', 'utm', filterKey],
          queryFn: () => getUtmAttribution(filterParams),
        }),
      ])

      const exportKpis = overviewData.kpis
      const lines: string[] = []
      lines.push('DatSanVN - Bao cao BI')
      lines.push(
        `Ky bao cao,${escapeCsvCell(dateRange.fromDate)},${escapeCsvCell(dateRange.toDate)}`,
      )
      lines.push(
        `Bo loc,${escapeCsvCell(sportType || 'Tat ca mon')},${escapeCsvCell(district || 'Tat ca khu vuc')},${escapeCsvCell(utmSource || 'Tat ca UTM')},${escapeCsvCell(deviceType || 'Tat ca thiet bi')}`,
      )
      lines.push('')
      lines.push('KPI,Gia tri')
      lines.push(`Tong GMV,${escapeCsvCell(exportKpis.totalRevenue)}`)
      lines.push(`Doanh thu san,${escapeCsvCell(exportKpis.courtRevenue)}`)
      lines.push(`Doanh thu don hang,${escapeCsvCell(exportKpis.orderRevenue)}`)
      lines.push(`Hoa hong san,${escapeCsvCell(exportKpis.totalPlatformCommission)}`)
      lines.push(`Tong luot dat san,${escapeCsvCell(exportKpis.totalBookings)}`)
      lines.push(`Tong don hang,${escapeCsvCell(exportKpis.totalOrders)}`)
      lines.push(`Gia tri don trung binh AOV,${escapeCsvCell(exportKpis.averageOrderValue)}`)
      lines.push(
        `Ty le chuyen doi (%),${escapeCsvCell(exportKpis.conversionRatePercent ?? 'N/A')}`,
      )
      lines.push(
        `Ty le bo gio hang (%),${escapeCsvCell(exportKpis.cartAbandonmentRatePercent ?? 'N/A')}`,
      )
      lines.push(`Ty le mua lap lai (%),${escapeCsvCell(exportKpis.repeatPurchaseRatePercent)}`)
      lines.push(`Diem hai long CSAT (%),${escapeCsvCell(exportKpis.csatPercent)}`)
      lines.push(`Ty le tra hang (%),${escapeCsvCell(exportKpis.returnRatePercent)}`)
      lines.push(
        `Thoi gian giao trung binh (gio),${escapeCsvCell(exportKpis.avgOrderCycleTimeHours ?? 'N/A')}`,
      )
      lines.push('')
      lines.push(
        'Chuoi doanh thu,Tien san,Phu tro tai san,San TMDT,Tong,So booking,So don',
      )
      for (const r of revenueData.series) {
        lines.push(
          [
            r.period,
            r.courtRevenue,
            r.auxRevenue,
            r.marketplaceRevenue,
            r.totalRevenue,
            r.bookingCount,
            r.orderCount,
          ]
            .map(escapeCsvCell)
            .join(','),
        )
      }
      lines.push('')
      lines.push('Khu vuc,So booking,Tien san,So don,Tien don,Tong doanh thu')
      for (const d of districtsData.districts) {
        lines.push(
          [
            d.district,
            d.bookingCount,
            d.courtRevenue,
            d.orderCount,
            d.orderRevenue,
            d.totalRevenue,
          ]
            .map(escapeCsvCell)
            .join(','),
        )
      }
      lines.push('')
      lines.push(
        'Nguon UTM,Phien,Booking,Doanh thu san,Don hang,Doanh thu don,Tong doanh thu,Chuyen doi (%)',
      )
      for (const s of utmData.sources) {
        lines.push(
          [
            s.source,
            s.sessions,
            s.bookings,
            s.bookingRevenue,
            s.orders,
            s.orderRevenue,
            s.totalRevenue,
            s.conversionRatePercent,
          ]
            .map(escapeCsvCell)
            .join(','),
        )
      }
      if ((utmData.campaigns ?? []).length > 0) {
        lines.push('')
        lines.push(
          'Nguon UTM,Kenh (Medium),Chien dich (Campaign),Phien,Booking,Doanh thu san,Don hang,Doanh thu don,Tong doanh thu,Chuyen doi (%)',
        )
        for (const c of utmData.campaigns ?? []) {
          lines.push(
            [
              c.source,
              c.medium,
              c.campaign,
              c.sessions,
              c.bookings,
              c.bookingRevenue,
              c.orders,
              c.orderRevenue,
              c.totalRevenue,
              c.conversionRatePercent,
            ]
              .map(escapeCsvCell)
              .join(','),
          )
        }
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
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Không thể xuất báo cáo CSV lúc này'), 'error')
    } finally {
      setExportingCsv(false)
    }
  }

  const hasActiveFilter = Boolean(
    sportType || district || utmSource || (activeTab === 'marketing' && deviceType),
  )
  const kpis = overviewQuery.data?.kpis
  const safety = safetyQuery.data
  const pendingVenuesCount = pendingVenuesQuery.data?.meta?.totalItems ?? 0
  const pendingShopsCount = pendingShopsQuery.data?.meta?.totalItems ?? 0
  const criticalAuditCount = criticalAuditQuery.data?.meta?.totalItems ?? 0

  const bookingsDrillHref = (() => {
    const qs = new URLSearchParams({ from: dateRange.fromDate, to: dateRange.toDate })
    if (sportType) qs.set('sportType', sportType)
    if (district) qs.set('district', district)
    if (utmSource) qs.set('utmSource', utmSource)
    return `/admin/bookings?${qs.toString()}`
  })()

  const ordersDrillHref = (() => {
    const qs = new URLSearchParams({ from: dateRange.fromDate, to: dateRange.toDate })
    if (sportType) qs.set('sportType', sportType)
    if (district) qs.set('district', district)
    if (utmSource) qs.set('utmSource', utmSource)
    return `/admin/orders?${qs.toString()}`
  })()

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-h2 font-bold text-primary">
              Dashboard BI &amp; Giám sát toàn sàn
            </h1>
            <p className="mt-1 text-micro text-secondary">
              Chọn nhóm báo cáo bên dưới; hỗ trợ lọc chéo (cross-filter) và xem chi tiết
              (drill-down) đồng bộ toàn bộ dữ liệu.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <DashboardDateRangePicker value={dateRange} onChange={setDateRange} />
            <Button
              type="button"
              variant="secondary"
              isLoading={exportingCsv}
              loadingText="Đang xuất..."
              onClick={() => void handleExportCsv()}
              leftIcon={<Download className="h-4 w-4" strokeWidth={1.75} />}
            >
              Xuất CSV
            </Button>
          </div>
        </div>

        <Tabs
          items={ADMIN_DASHBOARD_TABS}
          value={activeTab}
          onChange={(val) => setActiveTab(val as AdminDashboardTab)}
        />

        {showCrossFilters ? (
          <div
            className={
              activeTab === 'marketing'
                ? 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4'
                : 'grid grid-cols-1 gap-3 sm:grid-cols-3'
            }
          >
            <Select
              label="Bộ môn"
              value={sportType}
              onChange={(e) => setSportType(e.target.value as SportType | '')}
              options={[
                { value: '', label: 'Tất cả bộ môn' },
                ...SPORT_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
              ]}
            />
            <Select
              label="Khu vực / Quận"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              options={[
                { value: '', label: 'Tất cả khu vực' },
                ...districtOptions.map((d) => ({ value: d, label: d })),
              ]}
            />
            <Select
              label="Kênh marketing (UTM)"
              value={utmSource}
              onChange={(e) => setUtmSource(e.target.value)}
              options={UTM_OPTIONS}
            />
            {activeTab === 'marketing' ? (
              <Select
                label="Thiết bị (áp cho Phễu)"
                value={deviceType}
                onChange={(e) => setDeviceType(e.target.value)}
                options={DEVICE_OPTIONS}
              />
            ) : null}
          </div>
        ) : (
          <p className="text-micro text-secondary">
            Khu vực An toàn vận hành &amp; Nhật ký bảo mật lọc tập trung theo khoảng ngày đã chọn.
            {sportType || district || utmSource
              ? ' Lưu ý: nút Xuất CSV vẫn áp dụng bộ lọc chéo đã chọn ở các tab khác.'
              : ''}
          </p>
        )}

        {showCrossFilters && hasActiveFilter ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-micro font-bold text-secondary">Đang lọc chéo:</span>
            {sportType ? (
              <button
                type="button"
                onClick={() => setSportType('')}
                className="inline-flex h-11 cursor-pointer items-center gap-1 rounded-md bg-booking-soft px-3 text-micro font-bold text-booking"
              >
                <span>{SPORT_LABELS[sportType]}</span>
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
            {district ? (
              <button
                type="button"
                onClick={() => setDistrict('')}
                className="inline-flex h-11 cursor-pointer items-center gap-1 rounded-md bg-shop-soft px-3 text-micro font-bold text-shop"
              >
                <span>{district}</span>
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
            {utmSource ? (
              <button
                type="button"
                onClick={() => setUtmSource('')}
                className="inline-flex h-11 cursor-pointer items-center gap-1 rounded-md bg-surface-muted px-3 text-micro font-bold text-primary"
              >
                <span>UTM: {utmSource}</span>
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
            {activeTab === 'marketing' && deviceType ? (
              <button
                type="button"
                onClick={() => setDeviceType('')}
                className="inline-flex h-11 cursor-pointer items-center gap-1 rounded-md bg-surface-muted px-3 text-micro font-bold text-primary"
              >
                <span>Thiết bị: {DEVICE_LABELS[deviceType] ?? deviceType}</span>
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
            <Button
              variant="ghost"
              onClick={() => {
                setSportType('')
                setDistrict('')
                setUtmSource('')
                setDeviceType('')
              }}
              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
            >
              Xóa tất cả
            </Button>
          </div>
        ) : null}
      </section>

      {activeTab === 'overview' ? (
        <div role="tabpanel" className="flex flex-col gap-6">
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Link
              href="/admin/venues"
              className="flex items-center justify-between gap-3 rounded-lg bg-surface p-4 hover:bg-surface-subtle"
            >
              <div>
                <p className="text-micro font-bold text-secondary">Cụm sân chờ duyệt</p>
                <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-primary">
                  {pendingVenuesQuery.isLoading || pendingVenuesQuery.isError
                    ? '-'
                    : pendingVenuesCount}
                </p>
              </div>
              <MapPin
                className={pendingVenuesCount > 0 ? 'h-5 w-5 text-shop' : 'h-5 w-5 text-booking'}
                strokeWidth={1.75}
              />
            </Link>
            <Link
              href="/admin/shops"
              className="flex items-center justify-between gap-3 rounded-lg bg-surface p-4 hover:bg-surface-subtle"
            >
              <div>
                <p className="text-micro font-bold text-secondary">Gian hàng chờ duyệt</p>
                <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-primary">
                  {pendingShopsQuery.isLoading || pendingShopsQuery.isError
                    ? '-'
                    : pendingShopsCount}
                </p>
              </div>
              <Store
                className={pendingShopsCount > 0 ? 'h-5 w-5 text-shop' : 'h-5 w-5 text-booking'}
                strokeWidth={1.75}
              />
            </Link>
            <Link
              href="/admin/security"
              className="flex items-center justify-between gap-3 rounded-lg bg-surface p-4 hover:bg-surface-subtle"
            >
              <div>
                <p className="text-micro font-bold text-secondary">Cảnh báo CRITICAL (24h)</p>
                <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-primary">
                  {criticalAuditQuery.isLoading || criticalAuditQuery.isError
                    ? '-'
                    : criticalAuditCount}
                </p>
              </div>
              <ShieldAlert
                className={criticalAuditCount > 0 ? 'h-5 w-5 text-error' : 'h-5 w-5 text-booking'}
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
            <>
              <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-lg bg-surface p-6">
                  <div className="flex items-center justify-between">
                    <p className="text-label font-bold text-secondary">Tổng GMV toàn sàn</p>
                    <Wallet className="h-5 w-5 text-booking" strokeWidth={1.75} />
                  </div>
                  <p className="mt-2 font-mono text-h1 font-bold tabular-nums text-booking">
                    {formatVnd(kpis?.totalRevenue ?? '0')}
                  </p>
                  <p className="mt-1 text-micro text-secondary">
                    Sân:{' '}
                    <span className="font-mono tabular-nums">
                      {formatVnd(kpis?.courtRevenue ?? '0')}
                    </span>{' '}
                    | Đơn:{' '}
                    <span className="font-mono tabular-nums">
                      {formatVnd(kpis?.orderRevenue ?? '0')}
                    </span>
                  </p>
                </div>

                <div className="rounded-lg bg-surface p-6">
                  <div className="flex items-center justify-between">
                    <p className="text-label font-bold text-secondary">Hoa hồng sàn</p>
                    <ShoppingBag className="h-5 w-5 text-shop" strokeWidth={1.75} />
                  </div>
                  <p className="mt-2 font-mono text-h1 font-bold tabular-nums text-shop">
                    {formatVnd(kpis?.totalPlatformCommission ?? '0')}
                  </p>
                  <p className="mt-1 text-micro text-secondary">
                    Tính từ booking và đơn hàng đã thanh toán
                  </p>
                </div>

                <Link
                  href={bookingsDrillHref}
                  className="rounded-lg bg-surface p-6 hover:bg-surface-subtle"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-label font-bold text-secondary">Tổng giao dịch</p>
                    <Activity className="h-5 w-5 text-primary" strokeWidth={1.75} />
                  </div>
                  <p className="mt-2 font-mono text-h1 font-bold tabular-nums text-primary">
                    {(kpis?.totalBookings ?? 0) + (kpis?.totalOrders ?? 0)}
                  </p>
                  <p className="mt-1 inline-flex items-center gap-1 text-micro text-booking">
                    <span>
                      {kpis?.totalBookings ?? 0} booking | {kpis?.totalOrders ?? 0} đơn
                    </span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </p>
                </Link>

                <div className="rounded-lg bg-surface p-6">
                  <div className="flex items-center justify-between">
                    <p className="text-label font-bold text-secondary">Tỷ lệ chuyển đổi</p>
                    <ShieldCheck className="h-5 w-5 text-booking" strokeWidth={1.75} />
                  </div>
                  <p className="mt-2 font-mono text-h1 font-bold tabular-nums text-primary">
                    {kpis?.conversionRatePercent !== undefined
                      ? `${kpis.conversionRatePercent}%`
                      : 'N/A'}
                  </p>
                  <p className="mt-1 text-micro text-secondary">
                    {kpis?.suspiciousClicks !== undefined
                      ? `${kpis.suspiciousClicks} sự kiện click nghi ngờ đã gắn cờ`
                      : 'Bỏ lọc sân hoặc bộ môn để xem CR toàn sàn'}
                  </p>
                </div>
              </section>

              <Chapter3KpiGrid kpis={kpis} showCartAbandonment />
            </>
          )}

          <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-h2 font-bold text-primary">
                    Doanh thu 3 nguồn &amp; Xu hướng
                  </h2>
                  <p className="text-micro text-secondary">
                    {granularity === 'month'
                      ? 'Bấm cột tháng để zoom xuống dữ liệu từng ngày.'
                      : 'Bấm cột ngày để xem danh sách lịch đặt sân ngày đó.'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={bookingsDrillHref}
                    className={getButtonClassName({ variant: 'secondary' })}
                  >
                    Lịch sân
                  </Link>
                  <Link
                    href={ordersDrillHref}
                    className={getButtonClassName({ variant: 'secondary' })}
                  >
                    Đơn hàng
                  </Link>
                </div>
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
                  onSelectPeriod={handleDrillDownPeriod}
                />
              )}
            </div>

            <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
              <div>
                <h2 className="text-h2 font-bold text-primary">
                  Heatmap khung giờ đặt sân
                </h2>
                <p className="text-micro text-secondary">
                  Mật độ ca sân đã thanh toán theo thứ trong tuần và giờ bắt đầu.
                </p>
              </div>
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
        </div>
      ) : null}

      {activeTab === 'geo' ? (
        <div role="tabpanel" className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-h2 font-bold text-primary">
                Bản đồ mật độ theo khu vực
              </h2>
              <div className="flex flex-wrap gap-1 rounded-md bg-surface-subtle p-1">
                <button
                  type="button"
                  onClick={() => setDensityViewMode('map')}
                  className={`inline-flex h-11 cursor-pointer items-center gap-1 rounded px-3 text-micro font-bold ${
                    densityViewMode === 'map'
                      ? 'bg-booking text-on-brand'
                      : 'text-secondary hover:text-primary'
                  }`}
                >
                  <MapIcon className="h-3.5 w-3.5" />
                  <span>Bản đồ</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDensityViewMode('province')}
                  className={`inline-flex h-11 cursor-pointer items-center gap-1 rounded px-3 text-micro font-bold ${
                    densityViewMode === 'province'
                      ? 'bg-booking text-on-brand'
                      : 'text-secondary hover:text-primary'
                  }`}
                >
                  <MapIcon className="h-3.5 w-3.5" />
                  <span>Tỉnh VN</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDensityViewMode('list')}
                  className={`inline-flex h-11 cursor-pointer items-center gap-1 rounded px-3 text-micro font-bold ${
                    densityViewMode === 'list'
                      ? 'bg-booking text-on-brand'
                      : 'text-secondary hover:text-primary'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                  <span>Danh sách</span>
                </button>
              </div>
            </div>
            {districtsQuery.isLoading ? (
              <Skeleton className="h-72 w-full" rounded="lg" />
            ) : districtsQuery.isError ? (
              <EmptyState
                title="Không thể tải bản đồ khu vực"
                description={getApiErrorMessage(districtsQuery.error, 'Vui lòng thử lại sau.')}
                action={
                  <Button variant="booking" onClick={() => void districtsQuery.refetch()}>
                    Thử lại
                  </Button>
                }
              />
            ) : densityViewMode === 'map' ? (
              <DistrictDensityMap
                districts={districtsQuery.data?.districts ?? []}
                selectedDistrict={district || undefined}
                onSelectDistrict={toggleDistrict}
              />
            ) : densityViewMode === 'province' ? (
              <VietnamChoroplethMap provinces={districtsQuery.data?.provinces ?? []} />
            ) : (
              <VietnamDensityEChart
                districts={districtsQuery.data?.districts ?? []}
                selectedDistrict={district || undefined}
                onSelectDistrict={toggleDistrict}
              />
            )}
          </div>

          <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
            <div>
              <h2 className="text-h2 font-bold text-primary">
                Xếp hạng doanh thu khu vực (Sân vs Đơn)
              </h2>
              <p className="mt-1 text-micro text-secondary">
                Bấm trực tiếp vào từng cột quận/huyện để lọc chéo dữ liệu toàn Dashboard.
              </p>
            </div>
            {districtsQuery.isLoading ? (
              <Skeleton className="h-72 w-full" rounded="lg" />
            ) : districtsQuery.isError ? (
              <EmptyState
                title="Không thể tải xếp hạng khu vực"
                description={getApiErrorMessage(districtsQuery.error, 'Vui lòng thử lại sau.')}
                action={
                  <Button variant="booking" onClick={() => void districtsQuery.refetch()}>
                    Thử lại
                  </Button>
                }
              />
            ) : (
              <DistrictRankingEChart
                districts={districtsQuery.data?.districts ?? []}
                selectedDistrict={district || undefined}
                onSelectDistrict={toggleDistrict}
              />
            )}
          </div>
        </div>
      ) : null}

      {activeTab === 'marketing' ? (
        <div role="tabpanel" className="flex flex-col gap-6">
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
              <div>
                <h2 className="text-h2 font-bold text-primary">
                  Phễu chuyển đổi 5 bước tuần tự
                </h2>
                <p className="mt-1 text-micro text-secondary">
                  Lọc theo thiết bị ở thanh bộ lọc phía trên để so sánh tỷ lệ chuyển đổi Mobile và Desktop.
                </p>
              </div>
              {funnelQuery.isLoading ? (
                <Skeleton className="h-64 w-full" rounded="lg" />
              ) : funnelQuery.isError ? (
                <EmptyState
                  title="Không thể tải phễu chuyển đổi"
                  description={getApiErrorMessage(funnelQuery.error, 'Vui lòng thử lại sau.')}
                  action={
                    <Button variant="booking" onClick={() => void funnelQuery.refetch()}>
                      Thử lại
                    </Button>
                  }
                />
              ) : (
                <ConversionFunnelEChart stages={funnelQuery.data?.stages ?? []} />
              )}
            </div>

            <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
              <div>
                <h2 className="text-h2 font-bold text-primary">
                  Hiệu quả nguồn chiến dịch UTM
                </h2>
                <p className="mt-1 text-micro text-secondary">
                  Bấm trực tiếp vào từng nguồn UTM để lọc chéo toàn Dashboard.
                </p>
              </div>
              {utmQuery.isLoading ? (
                <Skeleton className="h-64 w-full" rounded="lg" />
              ) : utmQuery.isError ? (
                <EmptyState
                  title="Không thể tải hiệu quả UTM"
                  description={getApiErrorMessage(utmQuery.error, 'Vui lòng thử lại sau.')}
                  action={
                    <Button variant="booking" onClick={() => void utmQuery.refetch()}>
                      Thử lại
                    </Button>
                  }
                />
              ) : (
                <UtmAttributionEChart
                  sources={utmQuery.data?.sources ?? []}
                  selectedSource={utmSource || undefined}
                  onSelectSource={toggleUtm}
                />
              )}
            </div>
          </section>

          <SectionCard
            title="Chi tiết hiệu quả chiến dịch UTM (Source / Medium / Campaign)"
            description="Đo lường phiên truy cập, số lượt đặt sân, đơn hàng và doanh thu thuần quy gán theo từng chiến dịch tiếp thị."
          >
            {utmQuery.isLoading ? (
              <Skeleton className="h-52 w-full" rounded="lg" />
            ) : utmQuery.isError ? (
              <EmptyState
                title="Không thể tải chi tiết chiến dịch UTM"
                description={getApiErrorMessage(utmQuery.error, 'Vui lòng thử lại sau.')}
                action={
                  <Button variant="booking" onClick={() => void utmQuery.refetch()}>
                    Thử lại
                  </Button>
                }
              />
            ) : (utmQuery.data?.campaigns ?? []).length === 0 ? (
              <p className="text-micro text-secondary">
                Chưa có dữ liệu chiến dịch UTM trong kỳ đã chọn.
              </p>
            ) : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Chiến dịch (Campaign)</TableHeaderCell>
                    <TableHeaderCell>Nguồn / Kênh</TableHeaderCell>
                    <TableHeaderCell>Phiên hợp lệ</TableHeaderCell>
                    <TableHeaderCell>Booking / Đơn</TableHeaderCell>
                    <TableHeaderCell>Chuyển đổi (CR)</TableHeaderCell>
                    <TableHeaderCell>Doanh thu quy gán</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(utmQuery.data?.campaigns ?? []).slice(0, 12).map((c) => (
                    <TableRow key={JSON.stringify([c.source, c.medium, c.campaign])}>
                      <TableCell className="font-mono font-bold text-primary">
                        {c.campaign}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="neutral">{c.source}</Badge>
                          <Badge variant="shop">{c.medium}</Badge>
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono tabular-nums">
                        {c.sessions.toLocaleString('vi-VN')}
                        {c.suspiciousClicks > 0 ? (
                          <span className="ml-1.5 text-error">
                            ({c.suspiciousClicks} sự kiện ảo)
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono tabular-nums">
                        {c.bookings} sân | {c.orders} đơn
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums text-primary">
                        {c.conversionRatePercent}%
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums text-booking">
                        {formatVnd(c.totalRevenue)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </SectionCard>

          <SectionCard
            title="Hiệu quả Trang đích (Top Landing Pages)"
            description="Xác định các trang nhận nhiều phiên truy cập đầu vào nhưng tỷ lệ tương tác hoặc chuyển đổi còn thấp để ưu tiên tối ưu CTA/UX."
          >
            {funnelQuery.isLoading ? (
              <Skeleton className="h-52 w-full" rounded="lg" />
            ) : funnelQuery.isError ? (
              <EmptyState
                title="Không thể tải hiệu quả trang đích"
                description={getApiErrorMessage(funnelQuery.error, 'Vui lòng thử lại sau.')}
                action={
                  <Button variant="booking" onClick={() => void funnelQuery.refetch()}>
                    Thử lại
                  </Button>
                }
              />
            ) : (funnelQuery.data?.landingPages ?? []).length === 0 ? (
              <p className="text-micro text-secondary">
                Chưa có dữ liệu phiên truy cập trang đích trong kỳ đã chọn.
              </p>
            ) : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Đường dẫn trang đích</TableHeaderCell>
                    <TableHeaderCell>Phiên vào trang</TableHeaderCell>
                    <TableHeaderCell>Tương tác</TableHeaderCell>
                    <TableHeaderCell>Chuyển đổi</TableHeaderCell>
                    <TableHeaderCell>Đánh giá</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(funnelQuery.data?.landingPages ?? []).map((lp) => {
                    const isSafeInternalPath = /^\/(?![/\\])/.test(lp.landingPage)
                    return (
                      <TableRow key={lp.landingPage}>
                        <TableCell className="max-w-xs">
                          {isSafeInternalPath ? (
                            <Link
                              href={lp.landingPage}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-mono font-bold text-primary hover:text-booking hover:underline"
                            >
                              <span className="truncate">{lp.landingPage}</span>
                              <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                            </Link>
                          ) : (
                            <span className="truncate font-mono font-bold text-primary">
                              {lp.landingPage}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums">
                          {lp.sessions.toLocaleString('vi-VN')}
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-mono tabular-nums">
                          {lp.engagedSessions} ({lp.engagementRatePercent}%)
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-mono font-bold tabular-nums text-booking">
                          {lp.conversions} ({lp.conversionRatePercent}%)
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {lp.needsOptimization ? (
                            <Badge variant="error">Cần tối ưu CTA / UX</Badge>
                          ) : lp.conversionRatePercent >= 5 ? (
                            <Badge variant="success">Chuyển đổi tốt</Badge>
                          ) : (
                            <Badge variant="neutral">Ổn định</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            )}
          </SectionCard>

          <AdminMarketingPanels from={from} to={to} cacheKey={cacheKey} />
        </div>
      ) : null}

      {activeTab === 'safety' ? (
        <div role="tabpanel" className="flex flex-col gap-6">
          <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-h2 font-bold text-primary">
                    Giám sát an toàn vận hành
                  </h2>
                  <Badge variant="neutral">Chỉ lọc theo khoảng ngày</Badge>
                </div>
                <p className="mt-1 text-micro text-secondary">
                  Lỗi thanh toán, cảnh báo đăng nhập/ABAC, tỷ lệ hủy bất thường và IP click ảo.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/admin/payments?status=FAILED&from=${dateRange.fromDate}&to=${dateRange.toDate}`}
                  className={getButtonClassName({ variant: 'danger' })}
                >
                  Đối soát giao dịch lỗi
                </Link>
                <Link
                  href="/admin/security"
                  className={getButtonClassName({ variant: 'secondary' })}
                >
                  Mở nhật ký bảo mật
                </Link>
              </div>
            </div>

            {safetyQuery.isLoading ? (
              <Skeleton className="h-64 w-full" rounded="lg" />
            ) : safetyQuery.isError ? (
              <EmptyState
                title="Không thể tải báo cáo an toàn vận hành"
                description={getApiErrorMessage(safetyQuery.error, 'Vui lòng thử lại sau.')}
                action={
                  <Button variant="booking" onClick={() => void safetyQuery.refetch()}>
                    Thử lại
                  </Button>
                }
              />
            ) : (
              <>
                <OperationalSafetySummary safety={safety} />

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="flex flex-col gap-2 lg:col-span-5">
                    <p className="text-label font-bold text-primary">
                      Tỷ trọng trạng thái thanh toán
                    </p>
                    <OperationalSafetyEChart
                      safety={safety}
                      onSelectPaymentStatus={(status) =>
                        router.push(
                          `/admin/payments?status=${status}&from=${dateRange.fromDate}&to=${dateRange.toDate}${status === 'PAID' ? '&excludePayouts=true' : ''}`,
                        )
                      }
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-7">
                    <div className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4">
                      <p className="text-label font-bold text-primary">
                        Mã lỗi thanh toán
                      </p>
                      {(safety?.paymentHealth.errorCodeBreakdown ?? []).length === 0 ? (
                        <p className="text-micro text-secondary">Không có lỗi trong kỳ.</p>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {(safety?.paymentHealth.errorCodeBreakdown ?? []).map((item) => (
                            <Link
                              key={item.errorCode}
                              href={`/admin/payments?status=FAILED&errorCode=${encodeURIComponent(item.errorCode)}&from=${dateRange.fromDate}&to=${dateRange.toDate}`}
                              className="flex min-h-11 items-center justify-between gap-2 rounded bg-surface px-2.5 py-2 text-micro hover:bg-error-soft"
                            >
                              <span className="truncate font-mono text-primary">
                                {item.errorCode}
                              </span>
                              <Badge variant="error">{item.count}</Badge>
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4">
                      <p className="text-label font-bold text-primary">
                        Top IP tấn công/ABAC
                      </p>
                      {(safety?.securityAudit.topSuspiciousIps ?? []).length === 0 ? (
                        <p className="text-micro text-secondary">Không có IP cảnh báo.</p>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {(safety?.securityAudit.topSuspiciousIps ?? [])
                            .slice(0, 6)
                            .map((ip) => (
                              <div
                                key={ip.ipAddress}
                                className="flex items-center justify-between gap-2 rounded bg-surface px-2.5 py-1.5 text-micro"
                              >
                                <span className="truncate font-mono text-primary">
                                  {formatDisplayIp(ip.ipAddress)}
                                </span>
                                <Badge variant="shop">{ip.incidentCount}</Badge>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4">
                      <p className="text-label font-bold text-primary">Top IP click ảo</p>
                      {(safety?.clickFraudMonitoring.topFraudIps ?? []).length === 0 ? (
                        <p className="text-micro text-secondary">Chưa phát hiện click ảo.</p>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {(safety?.clickFraudMonitoring.topFraudIps ?? [])
                            .slice(0, 6)
                            .map((ip) => (
                              <div
                                key={ip.ipAddress}
                                className="flex items-center justify-between gap-2 rounded bg-surface px-2.5 py-1.5 text-micro"
                              >
                                <span className="truncate font-mono text-primary">
                                  {formatDisplayIp(ip.ipAddress)}
                                </span>
                                <Badge variant="error">{ip.suspiciousCount}</Badge>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="flex flex-col gap-2 lg:col-span-7">
                    <p className="text-label font-bold text-primary">
                      Xu hướng sự cố vận hành theo ngày
                    </p>
                    <SafetyDailyTrendEChart trend={safety?.dailyTrend ?? []} />
                  </div>

                  <div className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4 lg:col-span-5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-label font-bold text-primary">
                        Tài khoản hủy nhiều trong kỳ
                      </p>
                      <Badge variant="neutral">Ngưỡng bất thường: &gt;= 3</Badge>
                    </div>
                    {(safety?.cancellationMonitoring.topCancellingUsers ?? []).length === 0 ? (
                      <p className="text-micro text-secondary">
                        Chưa ghi nhận tài khoản hủy sân hoặc hủy đơn trong kỳ.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {(safety?.cancellationMonitoring.topCancellingUsers ?? [])
                          .slice(0, 6)
                          .map((u) => (
                            <div
                              key={u.userId}
                              className="flex items-center justify-between gap-2 rounded-md bg-surface px-3 py-2 text-micro"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-bold text-primary">{u.fullName}</p>
                                <p className="truncate text-secondary">{u.email}</p>
                                <p className="truncate text-secondary">
                                  {u.cancelledBookings} sân | {u.cancelledOrders} đơn
                                </p>
                              </div>
                              <Badge variant={u.isAbnormal ? 'error' : 'neutral'}>
                                {u.totalCancelled} lần
                              </Badge>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </section>

          <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-h2 font-bold text-primary">
                  Nhật ký bảo mật gần đây
                </h2>
                <p className="mt-1 text-micro text-secondary">
                  Dữ liệu SecurityAuditLog trực tiếp từ hệ thống.
                </p>
              </div>
              <Link
                href="/admin/security"
                className="inline-flex h-11 items-center text-label font-bold text-booking hover:underline"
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
              <p className="text-micro text-secondary">
                Chưa có sự kiện bảo mật nào được ghi nhận.
              </p>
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
                      <TableCell className="font-mono font-bold tabular-nums">
                        #{log.id}
                      </TableCell>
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
      ) : null}
    </div>
  )
}
