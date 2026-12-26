'use client'

import { useEffect, useRef, useState } from 'react'
import * as echarts from 'echarts'
import { formatDisplayIp, formatVnd } from '@/lib/format'
import type {
  AnalyticsGranularity,
  BookingHeatmapCell,
  DistrictDensityItem,
  FunnelStageItem,
  OperationalSafetyData,
  ProvinceDensityItem,
  RevenueSeriesPoint,
  UtmAttributionItem,
} from '@/types/analytics'

function useEChart(option: echarts.EChartsCoreOption | null) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<echarts.ECharts | null>(null)

  useEffect(() => {
    if (!containerRef.current) return
    const chart = echarts.init(containerRef.current)
    chartRef.current = chart

    const observer = new ResizeObserver(() => {
      chart.resize()
    })
    observer.observe(containerRef.current)

    return () => {
      observer.disconnect()
      chart.dispose()
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!chartRef.current || !option) return
    chartRef.current.setOption(option, true)
  }, [option])

  return containerRef
}

function formatRevenuePeriodLabel(period: string, granularity: AnalyticsGranularity): string {
  if (granularity === 'month' && /^\d{4}-\d{2}/.test(period)) {
    return `${period.slice(5, 7)}/${period.slice(0, 4)}`
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(period)) {
    return `${period.slice(8, 10)}/${period.slice(5, 7)}`
  }
  return period
}

export function RevenueBreakdownEChart({
  series,
  granularity = 'day',
}: {
  series: RevenueSeriesPoint[]
  granularity?: AnalyticsGranularity
}) {
  const recent = series
  const option: echarts.EChartsCoreOption = {
    animation: false,
    tooltip: { trigger: 'axis' },
    legend: { bottom: 0, type: 'scroll' },
    grid: { top: 20, left: 12, right: 12, bottom: 48, containLabel: true },
    xAxis: {
      type: 'category',
      data: recent.map((s) => formatRevenuePeriodLabel(s.period, granularity)),
    },
    yAxis: { type: 'value' },
    series: [
      {
        name: 'Tiền sân',
        type: 'bar',
        stack: 'total',
        itemStyle: { color: '#047857' },
        data: recent.map((s) => Number(s.courtRevenue || 0)),
      },
      {
        name: 'Phụ trợ tại sân',
        type: 'bar',
        stack: 'total',
        itemStyle: { color: '#C2410C' },
        data: recent.map((s) => Number(s.auxRevenue || 0)),
      },
      {
        name: 'Sàn TMĐT',
        type: 'bar',
        stack: 'total',
        itemStyle: { color: '#475569' },
        data: recent.map((s) => Number(s.marketplaceRevenue || 0)),
      },
    ],
  }

  const ref = useEChart(recent.length > 0 ? option : null)
  if (recent.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa có dữ liệu doanh thu trong kỳ đã chọn.
      </div>
    )
  }
  return <div ref={ref} className="h-64 w-full" />
}

export function BookingHeatmapEChart({ cells }: { cells: BookingHeatmapCell[] }) {
  const days = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
  const hours = Array.from({ length: 19 }, (_, i) => i + 5) // 05h -> 23h
  const agg = new Map<string, number>()
  for (const c of cells) {
    const key = `${c.hour}:${c.dayOfWeek}`
    agg.set(key, (agg.get(key) ?? 0) + c.bookings)
  }
  const data: Array<[number, number, number]> = []
  let maxVal = 1
  for (const [key, total] of agg.entries()) {
    const [hourStr, dowStr] = key.split(':')
    const hIdx = hours.indexOf(Number(hourStr))
    const dow = Number(dowStr)
    if (hIdx >= 0 && dow >= 0 && dow <= 6) {
      data.push([hIdx, dow, total])
      if (total > maxVal) maxVal = total
    }
  }

  const option: echarts.EChartsCoreOption = {
    animation: false,
    tooltip: { position: 'top' },
    grid: { top: 12, left: 8, right: 12, bottom: 28, containLabel: true },
    xAxis: { type: 'category', data: hours.map((h) => `${h}h`) },
    yAxis: { type: 'category', data: days },
    visualMap: {
      min: 0,
      max: maxVal,
      show: false,
      inRange: { color: ['#E2E8F0', '#A7F3D0', '#047857'] },
    },
    series: [
      {
        type: 'heatmap',
        data,
      },
    ],
  }

  const ref = useEChart(cells.length > 0 ? option : null)
  if (cells.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa có dữ liệu mật độ khung giờ.
      </div>
    )
  }
  return <div ref={ref} className="h-64 w-full" />
}

export function DistrictRankingEChart({ districts }: { districts: DistrictDensityItem[] }) {
  const top = [...districts]
    .sort((a, b) => Number(b.totalRevenue || 0) - Number(a.totalRevenue || 0))
    .slice(0, 8)
    .reverse()

  const option: echarts.EChartsCoreOption = {
    animation: false,
    tooltip: { trigger: 'axis' },
    grid: { top: 10, left: 12, right: 20, bottom: 20, containLabel: true },
    xAxis: { type: 'value' },
    yAxis: { type: 'category', data: top.map((d) => d.district) },
    series: [
      {
        name: 'Doanh thu',
        type: 'bar',
        itemStyle: { color: '#475569' },
        data: top.map((d) => Number(d.totalRevenue || 0)),
      },
    ],
  }

  const ref = useEChart(top.length > 0 ? option : null)
  if (top.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa có dữ liệu khu vực.
      </div>
    )
  }
  return <div ref={ref} className="h-64 w-full" />
}

export function ConversionFunnelEChart({ stages }: { stages: FunnelStageItem[] }) {
  const option: echarts.EChartsCoreOption = {
    animation: false,
    tooltip: { trigger: 'item' },
    series: [
      {
        name: 'Phễu chuyển đổi',
        type: 'funnel',
        left: '10%',
        top: 15,
        bottom: 15,
        width: '80%',
        sort: 'descending',
        color: ['#0F172A', '#334155', '#475569', '#059669', '#047857'],
        label: { show: true, position: 'inside' },
        data: stages.map((s) => ({ name: s.label, value: s.sessions })),
      },
    ],
  }

  const ref = useEChart(stages.length > 0 ? option : null)
  if (stages.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa có dữ liệu phễu chuyển đổi.
      </div>
    )
  }
  return <div ref={ref} className="h-64 w-full" />
}

export function UtmAttributionEChart({ sources }: { sources: UtmAttributionItem[] }) {
  const top = sources.slice(0, 6)
  const option: echarts.EChartsCoreOption = {
    animation: false,
    tooltip: { trigger: 'axis' },
    legend: { bottom: 0, type: 'scroll' },
    grid: { top: 28, left: 12, right: 12, bottom: 48, containLabel: true },
    xAxis: { type: 'category', data: top.map((s) => s.source || 'direct') },
    yAxis: [
      { type: 'value', name: 'VND' },
      { type: 'value', name: 'Phiên', splitLine: { show: false } },
    ],
    series: [
      {
        name: 'Doanh thu',
        type: 'bar',
        yAxisIndex: 0,
        itemStyle: { color: '#047857' },
        data: top.map((s) => Number(s.totalRevenue || 0)),
      },
      {
        name: 'Phiên truy cập',
        type: 'bar',
        yAxisIndex: 1,
        itemStyle: { color: '#475569' },
        data: top.map((s) => s.sessions),
      },
    ],
  }

  const ref = useEChart(top.length > 0 ? option : null)
  if (top.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa có dữ liệu nguồn chiến dịch UTM.
      </div>
    )
  }
  return <div ref={ref} className="h-64 w-full" />
}

export function OperationalSafetyEChart({ safety }: { safety?: OperationalSafetyData }) {
  const p = safety?.paymentHealth
  const option: echarts.EChartsCoreOption | null = p
    ? {
        animation: false,
        tooltip: { trigger: 'item' },
        legend: { bottom: 0, type: 'scroll' },
        series: [
          {
            type: 'pie',
            radius: ['45%', '70%'],
            label: { show: false },
            data: [
              { value: p.paidCount, name: 'Thành công', itemStyle: { color: '#047857' } },
              { value: p.pendingCount, name: 'Đang chờ', itemStyle: { color: '#475569' } },
              { value: p.failedCount, name: 'Thất bại', itemStyle: { color: '#DC2626' } },
              { value: p.refundedCount, name: 'Hoàn tiền', itemStyle: { color: '#C2410C' } },
            ],
          },
        ],
      }
    : null

  const ref = useEChart(option)
  if (!p) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa có dữ liệu sức khỏe thanh toán.
      </div>
    )
  }
  return <div ref={ref} className="h-64 w-full" />
}

export function VietnamDensityEChart({ districts }: { districts: DistrictDensityItem[] }) {
  const sorted = [...districts]
    .sort((a, b) => Number(b.totalRevenue || 0) - Number(a.totalRevenue || 0))
    .slice(0, 8)
  const maxRev = Math.max(1, ...sorted.map((d) => Number(d.totalRevenue || 0)))

  if (sorted.length === 0) {
    return (
      <div className="flex h-72 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa có dữ liệu mật độ doanh thu theo khu vực trong kỳ đã chọn.
      </div>
    )
  }

  return (
    <div className="flex h-72 flex-col justify-between gap-3 rounded-lg bg-surface-subtle p-4">
      <div className="flex flex-col gap-2 overflow-y-auto">
        {sorted.map((item) => {
          const rev = Number(item.totalRevenue || 0)
          const pct = Math.max(4, Math.round((rev / maxRev) * 100))
          return (
            <div key={item.district} className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-micro">
                <span className="truncate font-bold text-primary">{item.district}</span>
                <span className="shrink-0 font-mono tabular-nums text-secondary">
                  {item.bookingCount} sân | {item.orderCount} đơn |{' '}
                  <strong className="text-booking">{formatVnd(item.totalRevenue)}</strong>
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-md bg-surface-muted">
                <div className="h-full bg-booking" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

type EChartsMapInput = Parameters<typeof echarts.registerMap>[1]

let cachedVietnamGeoPromise: Promise<EChartsMapInput | null> | null = null

function loadVietnamGeoJson(): Promise<EChartsMapInput | null> {
  if (!cachedVietnamGeoPromise) {
    cachedVietnamGeoPromise = fetch('/geo/vietnam.geojson')
      .then(async (res) => {
        if (!res.ok) return null
        const json = (await res.json()) as EChartsMapInput
        echarts.registerMap('vietnam', json)
        return json
      })
      .catch(() => null)
  }
  return cachedVietnamGeoPromise
}

function stripVietnameseAccents(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .trim()
    .toLowerCase()
}

const PROVINCE_ALIAS_MAP: Record<string, string> = {
  'tp. ho chi minh': 'Ho Chi Minh city',
  'tp ho chi minh': 'Ho Chi Minh city',
  'ho chi minh': 'Ho Chi Minh city',
  'hcm': 'Ho Chi Minh city',
  'ha noi': 'Ha Noi city',
  'tp. ha noi': 'Ha Noi city',
  'da nang': 'Da Nang city',
  'tp. da nang': 'Da Nang city',
  'hai phong': 'Hai Phong city',
  'tp. hai phong': 'Hai Phong city',
  'can tho': 'Can Tho city',
  'tp. can tho': 'Can Tho city',
  'ba ria - vung tau': 'Ba Ria - Vung Tau',
  'ba ria vung tau': 'Ba Ria - Vung Tau',
  'thua thien hue': 'Thua Thien - Hue',
  'thua thien - hue': 'Thua Thien - Hue',
}

function toGeoProvinceName(rawProvince: string, geoNames: string[]): string {
  const clean = stripVietnameseAccents(rawProvince).replace(/^tinh\s+|^thanh pho\s+|^tp\.?\s+/i, '')
  const aliased = PROVINCE_ALIAS_MAP[clean] ?? PROVINCE_ALIAS_MAP[stripVietnameseAccents(rawProvince)]
  if (aliased) return aliased
  const matched = geoNames.find((name) => stripVietnameseAccents(name) === clean)
  return matched ?? rawProvince
}

function extractGeoProvinceNames(geo: EChartsMapInput | null): string[] {
  if (!geo || typeof geo !== 'object' || !('features' in geo)) return []
  const features = (geo as { features?: Array<{ properties?: { Name?: string; name?: string } }> })
    .features
  if (!Array.isArray(features)) return []
  return features
    .map((f) => f.properties?.name || f.properties?.Name || '')
    .filter(Boolean)
}

export function VietnamProvinceMapEChart({
  provinces = [],
  districts = [],
}: {
  provinces?: ProvinceDensityItem[]
  districts?: DistrictDensityItem[]
}) {
  const [geoState, setGeoState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [geoNames, setGeoNames] = useState<string[]>([])

  useEffect(() => {
    let active = true
    void loadVietnamGeoJson().then((geo) => {
      if (!active) return
      if (geo) {
        setGeoNames(extractGeoProvinceNames(geo))
        setGeoState('ready')
      } else {
        setGeoState('error')
      }
    })
    return () => {
      active = false
    }
  }, [])

  const aggregated = new Map<
    string,
    { name: string; label: string; value: number; bookings: number; orders: number }
  >()
  for (const p of provinces) {
    const geoName = toGeoProvinceName(p.province, geoNames)
    const rev = Number(p.totalRevenue || 0)
    const prev = aggregated.get(geoName)
    if (prev) {
      prev.value += rev
      prev.bookings += p.bookingCount
      prev.orders += p.orderCount
    } else {
      aggregated.set(geoName, {
        name: geoName,
        label: p.province,
        value: rev,
        bookings: p.bookingCount,
        orders: p.orderCount,
      })
    }
  }
  const mapSeriesData = Array.from(aggregated.values())
  const maxVal = Math.max(1, ...mapSeriesData.map((d) => d.value))

  const option: echarts.EChartsCoreOption | null =
    geoState === 'ready' && mapSeriesData.length > 0
      ? {
          animation: false,
          tooltip: {
            trigger: 'item',
            formatter: (params: { name?: string; data?: { label?: string; value?: number; bookings?: number; orders?: number } }) => {
              const item = params.data
              if (!item) return `${params.name ?? ''}: Chưa có doanh thu`
              return `${item.label ?? params.name}: ${formatVnd(String(item.value ?? 0))} (${item.bookings ?? 0} sân, ${item.orders ?? 0} đơn)`
            },
          },
          visualMap: {
            min: 0,
            max: maxVal,
            show: true,
            orient: 'horizontal',
            left: 'center',
            bottom: 0,
            text: ['Cao', 'Thấp'],
            inRange: { color: ['#E2E8F0', '#A7F3D0', '#047857'] },
          },
          series: [
            {
              name: 'Doanh thu theo tỉnh/thành',
              type: 'map',
              map: 'vietnam',
              roam: false,
              emphasis: {
                label: { show: false },
                itemStyle: { areaColor: '#C2410C' },
              },
              itemStyle: {
                areaColor: '#F1F5F9',
                borderColor: '#CBD5E1',
                borderWidth: 0.6,
              },
              data: mapSeriesData,
            },
          ],
        }
      : null

  const ref = useEChart(option)

  if (geoState === 'error' || provinces.length === 0) {
    return <VietnamDensityEChart districts={districts} />
  }

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.2fr_1fr]">
      <div className="relative h-80 w-full rounded-lg bg-surface-subtle p-2">
        {geoState === 'loading' ? (
          <div className="flex h-full items-center justify-center text-micro text-secondary">
            Đang tải bản đồ Việt Nam...
          </div>
        ) : (
          <div ref={ref} className="h-full w-full" />
        )}
      </div>
      <div className="flex max-h-80 flex-col gap-2 overflow-y-auto rounded-lg bg-surface-subtle p-4">
        <p className="text-label font-bold text-primary">Top tỉnh/thành theo doanh thu</p>
        {[...provinces]
          .sort((a, b) => Number(b.totalRevenue || 0) - Number(a.totalRevenue || 0))
          .slice(0, 8)
          .map((item) => (
            <div
              key={item.province}
              className="flex items-center justify-between gap-2 rounded-md bg-surface px-3 py-2 text-micro"
            >
              <div className="min-w-0">
                <p className="truncate font-bold text-primary">{item.province}</p>
                <p className="font-mono tabular-nums text-secondary">
                  {item.bookingCount} sân | {item.orderCount} đơn
                </p>
              </div>
              <span className="shrink-0 font-mono font-bold tabular-nums text-booking">
                {formatVnd(item.totalRevenue)}
              </span>
            </div>
          ))}
      </div>
    </div>
  )
}

export function OperationalSafetyPanel({ safety }: { safety?: OperationalSafetyData }) {
  if (!safety) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa có dữ liệu an toàn vận hành.
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-lg bg-surface-subtle p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-label font-bold text-primary">Phân bổ thanh toán</p>
            <span className="font-mono text-micro font-bold tabular-nums text-error">
              Lỗi: {safety.paymentHealth.failureRatePercent}%
            </span>
          </div>
          <OperationalSafetyEChart safety={safety} />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg bg-surface-subtle p-4">
            <p className="text-label font-bold text-secondary">Tỷ lệ hủy đặt sân</p>
            <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-primary">
              {safety.cancellationMonitoring.bookingCancelRatePercent}%
            </p>
            <p className="mt-1 font-mono text-micro tabular-nums text-secondary">
              {safety.cancellationMonitoring.cancelledBookings}/
              {safety.cancellationMonitoring.totalBookings} lượt
            </p>
          </div>

          <div className="rounded-lg bg-surface-subtle p-4">
            <p className="text-label font-bold text-secondary">Tỷ lệ hủy đơn hàng</p>
            <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-primary">
              {safety.cancellationMonitoring.orderCancelRatePercent}%
            </p>
            <p className="mt-1 font-mono text-micro tabular-nums text-secondary">
              {safety.cancellationMonitoring.cancelledOrders}/
              {safety.cancellationMonitoring.totalOrders} đơn
            </p>
          </div>

          <div className="rounded-lg bg-surface-subtle p-4">
            <p className="text-label font-bold text-secondary">Click nghi ngờ gian lận</p>
            <p className="mt-1 font-mono text-h2 font-bold tabular-nums text-shop">
              {safety.clickFraudMonitoring.suspiciousClicks}
            </p>
            <p className="mt-1 font-mono text-micro tabular-nums text-secondary">
              {safety.clickFraudMonitoring.fraudRatePercent}% trên{' '}
              {safety.clickFraudMonitoring.totalEvents} sự kiện
            </p>
          </div>

          <div className="rounded-lg bg-surface-subtle p-4">
            <p className="text-label font-bold text-secondary">Phân mức Audit bảo mật</p>
            <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-micro tabular-nums">
              {safety.securityAudit.bySeverity.length === 0 ? (
                <span className="text-secondary">Không có cảnh báo</span>
              ) : (
                safety.securityAudit.bySeverity.map((s) => (
                  <span
                    key={s.severity}
                    className={
                      s.severity === 'CRITICAL'
                        ? 'rounded-sm bg-error-soft px-2 py-0.5 font-bold text-error'
                        : s.severity === 'WARNING'
                          ? 'rounded-sm bg-shop-soft px-2 py-0.5 font-bold text-shop'
                          : 'rounded-sm bg-surface-muted px-2 py-0.5 font-bold text-primary'
                    }
                  >
                    {s.severity}: {s.count}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg bg-surface-subtle p-4">
          <p className="text-label font-bold text-primary">Top mã lỗi thanh toán</p>
          <div className="mt-2 flex flex-col gap-1.5 text-micro">
            {safety.paymentHealth.errorCodeBreakdown.length === 0 ? (
              <p className="text-secondary">Không ghi nhận mã lỗi.</p>
            ) : (
              safety.paymentHealth.errorCodeBreakdown.slice(0, 5).map((item) => (
                <div key={item.errorCode} className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-error">{item.errorCode}</span>
                  <span className="font-mono font-bold tabular-nums text-primary">{item.count}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-lg bg-surface-subtle p-4">
          <p className="text-label font-bold text-primary">Top IP nghi ngờ click ảo</p>
          <div className="mt-2 flex flex-col gap-1.5 text-micro">
            {safety.clickFraudMonitoring.topFraudIps.length === 0 ? (
              <p className="text-secondary">Không phát hiện IP bất thường.</p>
            ) : (
              safety.clickFraudMonitoring.topFraudIps.slice(0, 5).map((item) => (
                <div key={item.ipAddress} className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-primary">
                    {formatDisplayIp(item.ipAddress)}
                  </span>
                  <span className="font-mono font-bold tabular-nums text-shop">
                    {item.suspiciousCount}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-lg bg-surface-subtle p-4">
          <p className="text-label font-bold text-primary">Top IP cảnh báo bảo mật</p>
          <div className="mt-2 flex flex-col gap-1.5 text-micro">
            {safety.securityAudit.topSuspiciousIps.length === 0 ? (
              <p className="text-secondary">Không phát hiện IP rủi ro.</p>
            ) : (
              safety.securityAudit.topSuspiciousIps.slice(0, 5).map((item) => (
                <div key={item.ipAddress} className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-primary">
                    {formatDisplayIp(item.ipAddress)}
                  </span>
                  <span className="font-mono font-bold tabular-nums text-error">
                    {item.incidentCount}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
