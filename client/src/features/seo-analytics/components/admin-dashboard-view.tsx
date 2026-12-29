'use client'

import { useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  Download,
  ExternalLink,
  List,
  Map as MapIcon,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Wallet,
  X,
} from 'lucide-react'
import {
  Button,
  EmptyState,
  Select,
  Skeleton,
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatVnd, getVietnamTodayIso } from '@/lib/format'
import { SPORT_LABELS, SPORT_OPTIONS } from '@/features/booking-o2o/schemas/booking.schema'
import {
  getAnalyticsOverview,
  getBookingHeatmap,
  getDistrictDensity,
  getRevenueBreakdown,
} from '../services/analytics.service'
import {
  createPresetDateRange,
  DashboardDateRangePicker,
  resolveApiDateRange,
  type DashboardDateRangeValue,
} from './dashboard-date-range-picker'
import { getSportLabelSafe } from './admin-bi-charts'
import type { AnalyticsGranularity } from '@/types/analytics'
import type { SportType } from '@/types/booking'

const RevenueBreakdownEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.RevenueBreakdownEChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" rounded="lg" /> },
)
const BookingHeatmapEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.BookingHeatmapEChart),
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
  const [dateRange, setDateRange] = useState<DashboardDateRangeValue>(() =>
    createPresetDateRange(180),
  )
  const [sportType, setSportType] = useState<SportType | ''>('')
  const [district, setDistrict] = useState<string>('')
  const [utmSource, setUtmSource] = useState<string>('')
  const [densityViewMode, setDensityViewMode] = useState<'map' | 'province' | 'list'>('map')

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

  const allDistrictsQuery = useQuery({
    queryKey: ['admin', 'analytics', 'district-options', cacheKey],
    queryFn: () => getDistrictDensity({ from, to }),
    staleTime: 60_000,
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

  const hasActiveFilter = Boolean(sportType || district || utmSource)
  const kpis = overviewQuery.data?.kpis

  const handleExportCsv = () => {
    const lines: string[] = []
    lines.push('DatSanVN - Bao cao Kinh doanh')
    lines.push(
      `Ky bao cao,${escapeCsvCell(dateRange.fromDate)},${escapeCsvCell(dateRange.toDate)}`,
    )
    lines.push(
      `Bo loc,${escapeCsvCell(sportType || 'Tat ca mon')},${escapeCsvCell(district || 'Tat ca khu vuc')},${escapeCsvCell(utmSource || 'Tat ca UTM')}`,
    )
    lines.push('')
    lines.push('KPI,Gia tri')
    lines.push(`Tong GMV,${escapeCsvCell(kpis?.totalRevenue ?? '0')}`)
    lines.push(`Doanh thu san,${escapeCsvCell(kpis?.courtRevenue ?? '0')}`)
    lines.push(`Doanh thu don hang,${escapeCsvCell(kpis?.orderRevenue ?? '0')}`)
    lines.push(
      `Hoa hong san,${escapeCsvCell(kpis?.totalPlatformCommission ?? '0')}`,
    )
    lines.push(`Tong luot dat san,${escapeCsvCell(kpis?.totalBookings ?? 0)}`)
    lines.push(`Tong don hang,${escapeCsvCell(kpis?.totalOrders ?? 0)}`)
    lines.push(
      `Ty le chuyen doi (%),${escapeCsvCell(kpis?.conversionRatePercent ?? 0)}`,
    )
    lines.push('')
    lines.push(
      'Chuoi doanh thu,Tien san,Phu tro tai san,San TMDT,Tong,So booking,So don',
    )
    for (const r of revenueQuery.data?.series ?? []) {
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
    for (const d of districtsQuery.data?.districts ?? []) {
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

    const blob = new Blob([`\uFEFF${lines.join('\n')}`], {
      type: 'text/csv;charset=utf-8;',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `datsanvn-kinh-doanh-${dateRange.fromDate}-to-${dateRange.toDate}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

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
              Bảng điều khiển Kinh doanh
            </h1>
            <p className="mt-1 text-micro text-secondary">
              Theo dõi doanh thu 3 nguồn, phân bổ theo khu vực và khung giờ đặt sân đông nhất (múi giờ +07:00).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <DashboardDateRangePicker value={dateRange} onChange={setDateRange} />
            <Button
              type="button"
              variant="secondary"
              onClick={handleExportCsv}
              leftIcon={<Download className="h-4 w-4" strokeWidth={1.75} />}
            >
              Xuất CSV
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
        </div>

        {hasActiveFilter ? (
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
            <Button
              variant="ghost"
              onClick={() => {
                setSportType('')
                setDistrict('')
                setUtmSource('')
              }}
              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
            >
              Xóa tất cả
            </Button>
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
          description={getApiErrorMessage(overviewQuery.error, 'Vui lòng thử lại sau.')}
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
            <p className="mt-1 text-micro text-secondary">
              Sân: {formatVnd(kpis?.courtRevenue ?? '0')} · Đơn: {formatVnd(kpis?.orderRevenue ?? '0')}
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
              Tính từ booking &amp; order đã thanh toán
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
                {kpis?.totalBookings ?? 0} booking · {kpis?.totalOrders ?? 0} đơn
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
                : 'Bỏ lọc môn để xem tỷ lệ chuyển đổi toàn sàn'}
            </p>
          </div>
        </section>
      )}

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-h2 font-bold text-primary">
                Doanh thu 3 nguồn
              </h2>
              <p className="text-micro text-secondary">
                {granularity === 'month'
                  ? 'Đơn vị: VND. Bấm cột tháng để zoom xuống dữ liệu từng ngày.'
                  : 'Đơn vị: VND. Bấm cột ngày để xem danh sách lịch đặt sân ngày đó.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href={bookingsDrillHref}>
                <Button variant="secondary">Lịch sân</Button>
              </Link>
              <Link href={ordersDrillHref}>
                <Button variant="secondary">Đơn hàng</Button>
              </Link>
            </div>
          </div>
          {revenueQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : (
            <RevenueBreakdownEChart
              series={revenueQuery.data?.series ?? []}
              granularity={revenueQuery.data?.granularity ?? granularity}
              onSelectPeriod={handleDrillDownPeriod}
            />
          )}
          <p className="text-micro text-secondary">
            Gồm tiền sân, phụ trợ tại sân và đơn sàn TMĐT đã thanh toán (đã trừ hoàn tiền).
          </p>
        </div>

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
          <p className="text-micro text-secondary">
            Bấm trực tiếp lên khu vực trên bản đồ hoặc danh sách để lọc chéo số liệu toàn trang.
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-h2 font-bold text-primary">
            Heatmap khung giờ đặt sân
          </h2>
          <select
            aria-label="Lọc môn cho Heatmap"
            value={sportType}
            onChange={(e) => setSportType(e.target.value as SportType | '')}
            className="h-11 rounded-md border border-outline bg-surface px-2.5 text-micro font-bold text-primary"
          >
            <option value="">Tất cả loại sân</option>
            {SPORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        {heatmapQuery.isLoading ? (
          <Skeleton className="h-64 w-full" rounded="lg" />
        ) : heatmapQuery.isError ? (
          <EmptyState
            title="Không thể tải heatmap khung giờ đặt sân"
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
        <p className="text-micro text-secondary">
          Mật độ lượt đặt sân theo thứ trong tuần và khung giờ từ 5h đến 22h (chỉ tính ca đã thanh toán).
        </p>
      </section>
    </div>
  )
}
