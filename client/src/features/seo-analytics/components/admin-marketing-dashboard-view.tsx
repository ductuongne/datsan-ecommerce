'use client'

import { useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { useQuery } from '@tanstack/react-query'
import { RotateCcw, X } from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  Select,
  Skeleton,
  StatCard,
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import {
  getConversionFunnel,
  getDistrictDensity,
  getTrafficDaily,
  getUtmAttribution,
} from '../services/analytics.service'
import {
  createPresetDateRange,
  DashboardDateRangePicker,
  resolveApiDateRange,
  type DashboardDateRangeValue,
} from './dashboard-date-range-picker'
import { AdminMarketingPanels } from './admin-marketing-panels'

const TrafficDailyEChart = dynamic(
  () => import('./admin-bi-charts').then((m) => m.TrafficDailyEChart),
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

export function AdminMarketingDashboardView() {
  const [dateRange, setDateRange] = useState<DashboardDateRangeValue>(() =>
    createPresetDateRange(180),
  )
  const [utmSource, setUtmSource] = useState<string>('')
  const [deviceType, setDeviceType] = useState<string>('')
  const [district, setDistrict] = useState<string>('')

  const { from, to, cacheKey } = resolveApiDateRange(dateRange)

  const utmFilterParams = useMemo(
    () => ({
      from,
      to,
      ...(utmSource ? { utmSource } : {}),
      ...(district ? { district } : {}),
    }),
    [from, to, utmSource, district],
  )

  const allDistrictsQuery = useQuery({
    queryKey: ['admin', 'analytics', 'district-options', cacheKey],
    queryFn: () => getDistrictDensity({ from, to }),
    staleTime: 60_000,
  })

  const trafficDailyQuery = useQuery({
    queryKey: ['admin', 'analytics', 'traffic-daily', cacheKey, utmSource, deviceType],
    queryFn: () =>
      getTrafficDaily({
        from,
        to,
        ...(utmSource ? { utmSource } : {}),
        ...(deviceType ? { deviceType } : {}),
      }),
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
  })

  const utmQuery = useQuery({
    queryKey: ['admin', 'analytics', 'utm', cacheKey, utmSource, district],
    queryFn: () => getUtmAttribution(utmFilterParams),
  })

  const districtOptions = useMemo(
    () =>
      (allDistrictsQuery.data?.districts ?? [])
        .map((d) => d.district)
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, 'vi')),
    [allDistrictsQuery.data],
  )

  const toggleUtm = (next: string) => {
    setUtmSource((prev) => (prev.toLowerCase() === next.toLowerCase() ? '' : next))
  }

  const hasActiveFilter = Boolean(utmSource || deviceType || district)

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-h2 font-bold text-primary">
              Bảng điều khiển Tiếp thị
            </h1>
            <p className="mt-1 text-micro text-secondary">
              Phân tích kênh khách truy cập, tỷ lệ chuyển đổi qua từng bước phễu, hiệu quả UTM, SEO và Referral.
            </p>
          </div>
          <DashboardDateRangePicker value={dateRange} onChange={setDateRange} />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Select
            label="Kênh marketing (UTM)"
            value={utmSource}
            onChange={(e) => setUtmSource(e.target.value)}
            options={UTM_OPTIONS}
          />
          <Select
            label="Thiết bị (áp cho Phễu)"
            value={deviceType}
            onChange={(e) => setDeviceType(e.target.value)}
            options={DEVICE_OPTIONS}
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
        </div>

        {hasActiveFilter ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-micro font-bold text-secondary">Đang lọc chéo:</span>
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
            {deviceType ? (
              <button
                type="button"
                onClick={() => setDeviceType('')}
                className="inline-flex h-11 cursor-pointer items-center gap-1 rounded-md bg-surface-muted px-3 text-micro font-bold text-primary"
              >
                <span>Thiết bị: {deviceType}</span>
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
            <Button
              variant="ghost"
              onClick={() => {
                setUtmSource('')
                setDeviceType('')
                setDistrict('')
              }}
              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
            >
              Xóa tất cả
            </Button>
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-h2 font-bold text-primary">
              Lưu lượng truy cập theo ngày
            </h2>
            <p className="mt-1 text-micro text-secondary">
              Thống kê từ TrafficEventLog hợp lệ (đã loại click ảo), không lọc theo quận vì lượt xem trang chung không gắn quận.
            </p>
          </div>
          <Badge variant="neutral">Lọc theo ngày, UTM, thiết bị</Badge>
        </div>

        {trafficDailyQuery.isLoading ? (
          <Skeleton className="h-72 w-full" rounded="lg" />
        ) : trafficDailyQuery.isError ? (
          <EmptyState
            title="Không thể tải lưu lượng truy cập theo ngày"
            description={getApiErrorMessage(trafficDailyQuery.error, 'Vui lòng thử lại sau.')}
            action={
              <Button variant="booking" onClick={() => void trafficDailyQuery.refetch()}>
                Thử lại
              </Button>
            }
          />
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <StatCard
                surface="subtle"
                label="Khách duy nhất (ước tính)"
                value={(
                  trafficDailyQuery.data?.summary.estimatedUniqueVisitors ?? 0
                ).toLocaleString('vi-VN')}
                tone="booking"
                subtext="Không trùng lặp toàn kỳ theo tài khoản hoặc IP"
              />
              <StatCard
                surface="subtle"
                label="Số phiên hợp lệ"
                value={(
                  trafficDailyQuery.data?.summary.sessions ?? 0
                ).toLocaleString('vi-VN')}
                tone="shop"
                subtext="Số sessionId phân biệt toàn kỳ"
              />
              <StatCard
                surface="subtle"
                label="Lượt xem trang"
                value={(
                  trafficDailyQuery.data?.summary.pageViews ?? 0
                ).toLocaleString('vi-VN')}
                subtext="Tổng sự kiện PAGE_VIEW hợp lệ"
              />
            </div>

            <TrafficDailyEChart series={trafficDailyQuery.data?.series ?? []} />

            <p className="text-micro text-secondary">
              Đơn vị: số lượng theo ngày (múi giờ +07:00). Nét liền: khách duy nhất (ước tính); nét đứt: số phiên; nét chấm: lượt xem trang.
            </p>
          </div>
        )}
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
          <h2 className="text-h2 font-bold text-primary">
            Phễu chuyển đổi 5 bước tuần tự
          </h2>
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
          <p className="text-micro text-secondary">
            Đơn vị: số phiên hợp lệ (đã loại click ảo). Áp dụng đầy đủ bộ lọc UTM, thiết bị và khu vực.
          </p>
        </div>

        <div className="flex flex-col gap-3 rounded-lg bg-surface p-6">
          <h2 className="text-h2 font-bold text-primary">
            Hiệu quả nguồn chiến dịch UTM
          </h2>
          {utmQuery.isLoading ? (
            <Skeleton className="h-64 w-full" rounded="lg" />
          ) : utmQuery.isError ? (
            <EmptyState
              title="Không thể tải dữ liệu kênh UTM"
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
          <p className="text-micro text-secondary">
            Đơn vị: doanh thu VND và số phiên hợp lệ. Bấm trực tiếp vào cột kênh để lọc chéo.
          </p>
        </div>
      </section>

      <AdminMarketingPanels from={from} to={to} cacheKey={cacheKey} />
    </div>
  )
}
