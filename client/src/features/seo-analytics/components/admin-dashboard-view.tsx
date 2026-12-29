'use client'

import { Suspense, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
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
  Tabs,
  getButtonClassName,
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatVnd, getVietnamTodayIso } from '@/lib/format'
import { SPORT_LABELS, SPORT_OPTIONS } from '@/features/booking-o2o/schemas/booking.schema'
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
const DistrictRankingEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.DistrictRankingEChart),
  { ssr: false, loading: () => <Skeleton className="h-72 w-full" rounded="lg" /> },
)
const VietnamDensityEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.VietnamDensityEChart),
  { ssr: false, loading: () => <Skeleton className="h-72 w-full" rounded="lg" /> },
)
const DistrictDensityMap = dynamic(
  () => import('./district-density-map').then((m) => m.DistrictDensityMap),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[600px] w-full sm:h-[864px]" rounded="lg" />,
  },
)
const VietnamChoroplethMap = dynamic(
  () => import('./vietnam-choropleth-map').then((m) => m.VietnamChoroplethMap),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[600px] w-full sm:h-[864px]" rounded="lg" />,
  },
)

const UTM_OPTIONS = [
  { value: '', label: 'Tất cả nền tảng' },
  { value: 'facebook', label: 'Facebook / Messenger' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'zalo', label: 'Zalo' },
  { value: 'tiktok', label: 'TikTok' },
  { value: 'youtube', label: 'YouTube' },
  { value: 'threads', label: 'Threads' },
  { value: 'telegram', label: 'Telegram' },
  { value: 'x', label: 'X (Twitter)' },
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'reddit', label: 'Reddit' },
  { value: 'pinterest', label: 'Pinterest' },
  { value: 'discord', label: 'Discord' },
  { value: 'google', label: 'Google' },
  { value: 'coccoc', label: 'Cốc Cốc' },
  { value: 'bing', label: 'Bing' },
  { value: 'chatgpt', label: 'ChatGPT' },
  { value: 'gemini', label: 'Gemini' },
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

type BusinessDashboardTab = 'overview' | 'geo'

const BUSINESS_TABS = [
  { value: 'overview', label: 'Tổng quan & KPI' },
  { value: 'geo', label: 'Bản đồ & Khu vực' },
] as const

function parseBusinessTab(raw: string | null): BusinessDashboardTab {
  return raw === 'geo' ? 'geo' : 'overview'
}

export function AdminDashboardView() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" rounded="lg" />}>
      <AdminDashboardViewInner />
    </Suspense>
  )
}

function AdminDashboardViewInner() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const activeTab = parseBusinessTab(searchParams.get('tab'))
  const handleTabChange = (next: string) => {
    const tab = parseBusinessTab(next)
    const params = new URLSearchParams(searchParams.toString())
    if (tab === 'overview') params.delete('tab')
    else params.set('tab', tab)
    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

  const [dateRange, setDateRange] = useState<DashboardDateRangeValue>(() =>
    createPresetDateRange(180),
  )
  const [sportType, setSportType] = useState<SportType | ''>('')
  const [district, setDistrict] = useState<string>('')
  const [utmSource, setUtmSource] = useState<string>('')
  const [densityViewMode, setDensityViewMode] = useState<'map' | 'province' | 'list'>('map')
  const [isExporting, setIsExporting] = useState(false)

  const { from, to, cacheKey } = resolveApiDateRange(dateRange)
  const diffDays =
    (new Date(dateRange.toDate).getTime() - new Date(dateRange.fromDate).getTime()) /
    (24 * 60 * 60 * 1000)
  const granularity: AnalyticsGranularity = diffDays > 35 ? 'month' : 'day'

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
    enabled: activeTab === 'overview',
  })
  const revenueQuery = useQuery({
    queryKey: ['admin', 'analytics', 'revenue', filterKey, granularity],
    queryFn: () => getRevenueBreakdown(filterParams, granularity),
    enabled: activeTab === 'overview',
  })
  const heatmapQuery = useQuery({
    queryKey: ['admin', 'analytics', 'heatmap', filterKey],
    queryFn: () => getBookingHeatmap(filterParams, 'bookingDate'),
    enabled: activeTab === 'overview',
  })
  const districtsQuery = useQuery({
    queryKey: ['admin', 'analytics', 'districts', filterKey],
    queryFn: () => getDistrictDensity(filterParams),
    enabled: activeTab === 'geo',
  })

  const districtOptions = useMemo(
    () =>
      (allDistrictsQuery.data?.districts ?? [])
        .map((d) => d.district)
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, 'vi')),
    [allDistrictsQuery.data],
  )

  const kpis = overviewQuery.data?.kpis
  const hasFilters = Boolean(sportType || district || utmSource)

  const toggleDistrict = (name: string) =>
    setDistrict((prev) => (prev.toLowerCase() === name.toLowerCase() ? '' : name))

  const handleRevenueDrill = (periodIso: string, g: AnalyticsGranularity) => {
    if (g === 'month' && /^\d{4}-\d{2}/.test(periodIso)) {
      const [y, m] = periodIso.slice(0, 7).split('-').map(Number)
      if (!y || !m) return
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
      setDateRange({
        preset: 'custom',
        fromDate: `${y}-${String(m).padStart(2, '0')}-01`,
        toDate: `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
      })
      return
    }
    if (g === 'day' && /^\d{4}-\d{2}-\d{2}/.test(periodIso)) {
      const dayStr = periodIso.slice(0, 10)
      router.push(`/admin/bookings?date=${dayStr}`)
    }
  }

  const handleExportCsv = async () => {
    setIsExporting(true)
    try {
      const [ov, rev, dist, funnel, utm, safety] = await Promise.all([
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
          queryKey: ['admin', 'analytics', 'funnel', cacheKey, utmSource, '', district],
          queryFn: () =>
            getConversionFunnel({
              from,
              to,
              ...(utmSource ? { utmSource } : {}),
              ...(district ? { district } : {}),
            }),
        }),
        queryClient.ensureQueryData({
          queryKey: ['admin', 'analytics', 'utm', cacheKey, utmSource, district],
          queryFn: () =>
            getUtmAttribution({
              from,
              to,
              ...(utmSource ? { utmSource } : {}),
              ...(district ? { district } : {}),
            }),
        }),
        queryClient.ensureQueryData({
          queryKey: ['admin', 'analytics', 'safety', cacheKey],
          queryFn: () => getOperationalSafety({ from, to }),
        }),
      ])

      const k = ov.kpis
      const lines: string[] = [
        'BÁO CÁO QUẢN TRỊ & BI - DATSANVN',
        `Kỳ báo cáo,${dateRange.fromDate},${dateRange.toDate}`,
        `Bộ lọc,${escapeCsvCell(sportType ? SPORT_LABELS[sportType] : 'Tất cả môn')},${escapeCsvCell(district || 'Tất cả khu vực')},${escapeCsvCell(utmSource || 'Tất cả nền tảng')}`,
        '',
        'CHỈ SỐ TỔNG QUAN & 6 KPI CHƯƠNG 3',
        `Doanh thu gộp (VND),${k.totalRevenue}`,
        `Tiền sân (VND),${k.courtRevenue}`,
        `Đơn hàng & Phụ trợ (VND),${k.orderRevenue}`,
        `Hoa hồng sàn (VND),${k.totalPlatformCommission}`,
        `Tổng lượt đặt sân,${k.totalBookings}`,
        `Tổng đơn hàng,${k.totalOrders}`,
        `AOV - Giá trị đơn TB (VND),${k.averageOrderValue}`,
        `Tỷ lệ bỏ giỏ hàng (%),${k.cartAbandonmentRatePercent ?? 'N/A'}`,
        `Tỷ lệ mua lặp lại (%),${k.repeatPurchaseRatePercent}`,
        `CSAT hài lòng khách hàng (%),${k.csatPercent}`,
        `Tỷ lệ trả hàng (%),${k.returnRatePercent}`,
        `Thời gian giao TB (giờ),${k.avgOrderCycleTimeHours ?? 'N/A'}`,
        '',
        'DOANH THU 3 NGUỒN',
        'Kỳ,Tiền sân (VND),Phụ trợ tại sân (VND),Sàn TMĐT (VND),Tổng (VND),Booking,Đơn hàng',
        ...rev.series.map((s) =>
          [
            s.period,
            s.courtRevenue,
            s.auxRevenue,
            s.marketplaceRevenue,
            s.totalRevenue,
            s.bookingCount,
            s.orderCount,
          ]
            .map(escapeCsvCell)
            .join(','),
        ),
        '',
        'XẾP HẠNG KHU VỰC',
        'Khu vực,Tỉnh/TP,Lượt đặt sân,Tiền sân (VND),Số đơn,Tiền đơn (VND),Tổng (VND)',
        ...dist.districts.map((d) =>
          [
            d.district,
            d.province ?? '',
            d.bookingCount,
            d.courtRevenue,
            d.orderCount,
            d.orderRevenue,
            d.totalRevenue,
          ]
            .map(escapeCsvCell)
            .join(','),
        ),
        '',
        'PHỄU CHUYỂN ĐỔI',
        'Bước,Phiên,Tỷ lệ từ bước trước (%),Tỷ lệ tổng (%)',
        ...funnel.stages.map((st) =>
          [st.label, st.sessions, st.stepConversionPercent, st.overallConversionPercent]
            .map(escapeCsvCell)
            .join(','),
        ),
        '',
        'NGUỒN UTM',
        'Nguồn,Phiên,Booking,Đơn hàng,Doanh thu (VND),CR (%),Click ảo',
        ...utm.sources.map((u) =>
          [
            u.source,
            u.sessions,
            u.bookings,
            u.orders,
            u.totalRevenue,
            u.conversionRatePercent,
            u.suspiciousClicks,
          ]
            .map(escapeCsvCell)
            .join(','),
        ),
        '',
        'CHIẾN DỊCH UTM',
        'Nguồn,Kênh (Medium),Chiến dịch (Campaign),Phiên,Booking,Đơn hàng,Doanh thu (VND),CR (%)',
        ...(utm.campaigns ?? []).map((c) =>
          [
            c.source,
            c.medium,
            c.campaign,
            c.sessions,
            c.bookings,
            c.orders,
            c.totalRevenue,
            c.conversionRatePercent,
          ]
            .map(escapeCsvCell)
            .join(','),
        ),
        '',
        'AN TOÀN VẬN HÀNH',
        `Giao dịch thanh toán,${safety.paymentHealth.totalTransactions}`,
        `Thành công,${safety.paymentHealth.paidCount}`,
        `Thất bại,${safety.paymentHealth.failedCount}`,
        `Hoàn tiền,${safety.paymentHealth.refundedCount}`,
        `Click ảo nghi ngờ,${safety.clickFraudMonitoring.suspiciousClicks}`,
      ]

      const blob = new Blob([`\uFEFF${lines.join('\n')}`], {
        type: 'text/csv;charset=utf-8;',
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `datsan-bi-${getVietnamTodayIso()}.csv`
      a.click()
      URL.revokeObjectURL(url)
      showToast('Đã xuất báo cáo CSV tổng hợp', 'success')
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Không thể xuất CSV lúc này'), 'error')
    } finally {
      setIsExporting(false)
    }
  }

  const bookingsDrillHref = `/admin/bookings?from=${dateRange.fromDate}&to=${dateRange.toDate}${sportType ? `&sportType=${sportType}` : ''}${district ? `&district=${encodeURIComponent(district)}` : ''}`
  const ordersDrillHref = `/admin/orders?from=${dateRange.fromDate}&to=${dateRange.toDate}`

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-h2 font-bold text-primary">
              Bảng điều khiển Kinh doanh
            </h1>
            <p className="mt-1 text-micro text-secondary">
              Tổng hợp doanh thu, 6 KPI chuẩn TMĐT, mật độ khung giờ và bản đồ khu vực toàn sàn (múi giờ +07:00).
            </p>
          </div>
          <Button
            variant="secondary"
            isLoading={isExporting}
            loadingText="Đang xuất CSV..."
            onClick={() => void handleExportCsv()}
            leftIcon={<Download className="h-4 w-4" strokeWidth={1.75} />}
          >
            Xuất CSV tổng hợp
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <DashboardDateRangePicker value={dateRange} onChange={setDateRange} />
          </div>
          <Select
            aria-label="Lọc theo bộ môn"
            value={sportType}
            onChange={(e) => setSportType(e.target.value as SportType | '')}
            options={[{ value: '', label: 'Tất cả bộ môn' }, ...SPORT_OPTIONS]}
          />
          <Select
            aria-label="Lọc theo khu vực"
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            options={[
              { value: '', label: 'Tất cả khu vực' },
              ...districtOptions.map((d) => ({ value: d, label: d })),
            ]}
          />
          <Select
            aria-label="Lọc theo nền tảng"
            value={utmSource}
            onChange={(e) => setUtmSource(e.target.value)}
            options={UTM_OPTIONS}
          />
        </div>

        {hasFilters ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-micro font-bold text-secondary">Đang lọc:</span>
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
                <span>Nguồn: {utmSource}</span>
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

        <Tabs
          items={BUSINESS_TABS}
          value={activeTab}
          onChange={handleTabChange}
        />
      </section>

      {activeTab === 'overview' ? (
        <div role="tabpanel" className="flex flex-col gap-6">
          {overviewQuery.isLoading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-28 w-full" rounded="lg" />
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
                <Link
                  href={bookingsDrillHref}
                  className="flex items-start justify-between rounded-lg bg-surface p-5 hover:bg-surface-subtle"
                >
                  <div>
                    <p className="text-micro font-bold text-secondary">Doanh thu gộp (GMV)</p>
                    <p className="mt-1 font-mono text-h1 font-bold tabular-nums text-primary">
                      {formatVnd(kpis?.totalRevenue ?? '0')}
                    </p>
                    <p className="mt-1 flex items-center gap-1 text-micro text-secondary">
                      <span>
                        Sân {formatVnd(kpis?.courtRevenue ?? '0')} · Đơn {formatVnd(kpis?.orderRevenue ?? '0')}
                      </span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </p>
                  </div>
                  <Wallet className="h-5 w-5 text-booking" strokeWidth={1.75} />
                </Link>

                <div className="flex items-start justify-between rounded-lg bg-surface p-5">
                  <div>
                    <p className="text-micro font-bold text-secondary">Hoa hồng sàn</p>
                    <p className="mt-1 font-mono text-h1 font-bold tabular-nums text-booking">
                      {formatVnd(kpis?.totalPlatformCommission ?? '0')}
                    </p>
                    <p className="mt-1 text-micro text-secondary">
                      Từ {kpis?.totalBookings ?? 0} ca sân &amp; {kpis?.totalOrders ?? 0} đơn
                    </p>
                  </div>
                  <ShieldCheck className="h-5 w-5 text-booking" strokeWidth={1.75} />
                </div>

                <Link
                  href={bookingsDrillHref}
                  className="flex items-start justify-between rounded-lg bg-surface p-5 hover:bg-surface-subtle"
                >
                  <div>
                    <p className="text-micro font-bold text-secondary">Tổng lượt đặt sân</p>
                    <p className="mt-1 font-mono text-h1 font-bold tabular-nums text-primary">
                      {(kpis?.totalBookings ?? 0).toLocaleString('vi-VN')}
                    </p>
                    <p className="mt-1 text-micro text-secondary">
                      {kpis?.conversionRatePercent !== undefined
                        ? `CR toàn sàn: ${kpis.conversionRatePercent}%`
                        : 'Đang lọc theo bộ môn / khu vực'}
                    </p>
                  </div>
                  <Activity className="h-5 w-5 text-booking" strokeWidth={1.75} />
                </Link>

                <Link
                  href={ordersDrillHref}
                  className="flex items-start justify-between rounded-lg bg-surface p-5 hover:bg-surface-subtle"
                >
                  <div>
                    <p className="text-micro font-bold text-secondary">Tổng đơn hàng</p>
                    <p className="mt-1 font-mono text-h1 font-bold tabular-nums text-shop">
                      {(kpis?.totalOrders ?? 0).toLocaleString('vi-VN')}
                    </p>
                    <p className="mt-1 text-micro text-secondary">
                      {kpis?.validSessions !== undefined
                        ? `${kpis.validSessions.toLocaleString('vi-VN')} phiên hợp lệ`
                        : 'Đã trừ hoàn trả REFUNDED'}
                    </p>
                  </div>
                  <ShoppingBag className="h-5 w-5 text-shop" strokeWidth={1.75} />
                </Link>
              </section>

              <Chapter3KpiGrid kpis={kpis} showCartAbandonment />
            </>
          )}

          <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <h2 className="text-h2 font-bold text-primary">
                    Doanh thu 3 nguồn &amp; Xu hướng
                  </h2>
                  <p className="text-micro text-secondary">
                    {granularity === 'month'
                      ? 'Bấm cột tháng để zoom xuống dữ liệu từng ngày.'
                      : 'Bấm cột ngày để xem danh sách lịch đặt sân ngày đó.'}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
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
                  granularity={granularity}
                  onSelectPeriod={handleRevenueDrill}
                />
              )}
            </div>

            <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-h2 font-bold text-primary">
                    Heatmap mật độ khung giờ đặt sân
                  </h2>
                  <p className="text-micro text-secondary">
                    Phân bố lượt đặt theo thứ trong tuần và khung giờ (5h-22h).
                  </p>
                </div>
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
      ) : (
        <div role="tabpanel" className="flex flex-col gap-6">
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
              <Skeleton className="h-[600px] w-full sm:h-[864px]" rounded="lg" />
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
        </div>
      )}
    </div>
  )
}
