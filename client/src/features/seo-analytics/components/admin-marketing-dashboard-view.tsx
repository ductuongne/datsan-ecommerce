'use client'

import { Suspense, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { ExternalLink, RotateCcw, X } from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  SectionCard,
  Select,
  Skeleton,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatVnd } from '@/lib/format'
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
import { AdminRecentTrafficPanel } from './admin-recent-traffic-panel'
import { LocationFilterDropdown } from './location-filter-dropdown'

type MarketingDashboardTab = 'traffic' | 'campaigns' | 'seo'

const MARKETING_TABS = [
  { value: 'traffic', label: 'Lưu lượng & Phễu' },
  { value: 'campaigns', label: 'Chiến dịch & Log vào' },
  { value: 'seo', label: 'SEO & Giới thiệu' },
] as const

function parseMarketingTab(raw: string | null): MarketingDashboardTab {
  if (raw === 'campaigns' || raw === 'seo') return raw
  return 'traffic'
}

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

const DEVICE_OPTIONS = [
  { value: '', label: 'Tất cả thiết bị' },
  { value: 'mobile', label: 'Mobile' },
  { value: 'desktop', label: 'Desktop' },
  { value: 'tablet', label: 'Tablet' },
] as const

export function AdminMarketingDashboardView() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" rounded="lg" />}>
      <AdminMarketingDashboardViewInner />
    </Suspense>
  )
}

function AdminMarketingDashboardViewInner() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const activeTab = parseMarketingTab(searchParams.get('tab'))
  const handleTabChange = (next: string) => {
    const tab = parseMarketingTab(next)
    const params = new URLSearchParams(searchParams.toString())
    if (tab === 'traffic') params.delete('tab')
    else params.set('tab', tab)
    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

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

  const needsTrafficFilters = activeTab !== 'seo'

  const allDistrictsQuery = useQuery({
    queryKey: ['admin', 'analytics', 'district-options', cacheKey],
    queryFn: () => getDistrictDensity({ from, to }),
    staleTime: 60_000,
    enabled: needsTrafficFilters,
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
    enabled: activeTab === 'traffic',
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
    enabled: activeTab === 'traffic' || activeTab === 'campaigns',
  })

  const utmQuery = useQuery({
    queryKey: ['admin', 'analytics', 'utm', cacheKey, utmSource, district],
    queryFn: () => getUtmAttribution(utmFilterParams),
    enabled: activeTab === 'traffic' || activeTab === 'campaigns',
  })

  const hasFilters = Boolean(utmSource || deviceType || district)
  const toggleUtm = (source: string) =>
    setUtmSource((prev) => (prev.toLowerCase() === source.toLowerCase() ? '' : source))

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-lg bg-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-h2 font-bold text-primary">
              Bảng điều khiển Tiếp thị &amp; Traffic Vào
            </h1>
            <p className="mt-1 text-micro text-secondary">
              Theo dõi lưu lượng truy cập theo ngày, phễu chuyển đổi, chiến dịch UTM, trang đích và nhật ký traffic đầu vào thực tế (múi giờ +07:00).
            </p>
          </div>
          {!needsTrafficFilters ? (
            <Badge variant="neutral">Chỉ lọc theo khoảng ngày</Badge>
          ) : null}
        </div>

        {needsTrafficFilters ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <DashboardDateRangePicker value={dateRange} onChange={setDateRange} />
            </div>
            <Select
              aria-label="Lọc theo nền tảng"
              value={utmSource}
              onChange={(e) => setUtmSource(e.target.value)}
              options={UTM_OPTIONS}
            />
            <Select
              aria-label="Lọc theo thiết bị"
              value={deviceType}
              onChange={(e) => setDeviceType(e.target.value)}
              options={DEVICE_OPTIONS}
            />
            <LocationFilterDropdown
              ariaLabel="Lọc theo khu vực"
              value={district}
              onChange={setDistrict}
              districts={allDistrictsQuery.data?.districts ?? []}
              isLoading={allDistrictsQuery.isLoading}
              align="right"
              error={
                allDistrictsQuery.isError
                  ? getApiErrorMessage(allDistrictsQuery.error, 'Không thể tải danh sách khu vực.')
                  : null
              }
              onRetry={() => void allDistrictsQuery.refetch()}
            />
          </div>
        ) : (
          <div className="max-w-lg">
            <DashboardDateRangePicker value={dateRange} onChange={setDateRange} />
          </div>
        )}

        {needsTrafficFilters && hasFilters ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-micro font-bold text-secondary">Đang lọc:</span>
            {utmSource ? (
              <button
                type="button"
                onClick={() => setUtmSource('')}
                className="inline-flex h-11 cursor-pointer items-center gap-1 rounded-md bg-booking-soft px-3 text-micro font-bold text-booking"
              >
                <span>Nguồn: {utmSource}</span>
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

        <Tabs
          items={MARKETING_TABS}
          value={activeTab}
          onChange={handleTabChange}
        />
      </section>

      {activeTab === 'traffic' ? (
        <div role="tabpanel" className="flex flex-col gap-6">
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
        </div>
      ) : activeTab === 'campaigns' ? (
        <div role="tabpanel" className="flex flex-col gap-6">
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

          <AdminRecentTrafficPanel
            from={from}
            to={to}
            cacheKey={cacheKey}
            utmSource={utmSource || undefined}
            deviceType={deviceType || undefined}
          />
        </div>
      ) : (
        <div role="tabpanel" className="flex flex-col gap-6">
          <AdminMarketingPanels from={from} to={to} cacheKey={cacheKey} />
        </div>
      )}
    </div>
  )
}
