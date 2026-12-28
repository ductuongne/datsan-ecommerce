'use client'

import { useEffect, useRef } from 'react'
import * as echarts from 'echarts'
import { formatSlotCategory, formatVnd } from '@/lib/format'
import { SPORT_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import type {
  AnalyticsGranularity,
  BookingHeatmapCell,
  DistrictDensityItem,
  FunnelStageItem,
  OperationalSafetyData,
  RevenueSeriesPoint,
  SafetyDailyTrendPoint,
  SeoPerformanceResponse,
  UtmAttributionItem,
} from '@/types/analytics'
import type { SportType, TimeSlotCategory } from '@/types/booking'

interface EChartClickParams {
  name?: string
  seriesName?: string
  dataIndex?: number
  data?: unknown
}

function useEChart(
  option: echarts.EChartsCoreOption | null,
  onPointClick?: (params: EChartClickParams) => void,
) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<echarts.ECharts | null>(null)
  const onClickRef = useRef(onPointClick)

  useEffect(() => {
    onClickRef.current = onPointClick
  }, [onPointClick])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const chart = echarts.init(el)
    chartRef.current = chart
    chart.on('click', (params: unknown) => {
      if (params && typeof params === 'object') {
        onClickRef.current?.(params as EChartClickParams)
      }
    })
    const observer = new ResizeObserver(() => chart.resize())
    observer.observe(el)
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

function formatCompactVnd(value: number): string {
  if (value >= 1_000_000) {
    const m = value / 1_000_000
    return `${Number.isInteger(m) ? m : m.toFixed(1)}tr`
  }
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`
  return String(value)
}

function formatRevenuePeriodLabel(
  period: string,
  granularity: AnalyticsGranularity,
): string {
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
  onSelectPeriod,
}: {
  series: RevenueSeriesPoint[]
  granularity?: AnalyticsGranularity
  onSelectPeriod?: (periodIso: string, granularity: AnalyticsGranularity) => void
}) {
  const isInteractive = Boolean(onSelectPeriod)
  const option: echarts.EChartsCoreOption = {
    animation: false,
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (rawParams: unknown) => {
        const list = Array.isArray(rawParams) ? rawParams : []
        const first = list[0] as { dataIndex?: number } | undefined
        const point = series[first?.dataIndex ?? -1]
        if (!point) return ''
        const total = Number(point.totalRevenue || 0)
        const court = Number(point.courtRevenue || 0)
        const aux = Number(point.auxRevenue || 0)
        const market = Number(point.marketplaceRevenue || 0)
        const auxRental = Number(point.auxRentalRevenue ?? 0)
        const auxSale = Number(point.auxSaleRevenue ?? 0)
        const auxShare =
          court + aux > 0 ? Math.round((aux / (court + aux)) * 1000) / 10 : 0
        return [
          `<strong>Kỳ ${escapeHtml(formatRevenuePeriodLabel(point.period, granularity))}</strong>`,
          `Tổng GMV: <strong style="color:#0F172A">${formatVnd(total)}</strong>`,
          `• Tiền sân (${point.bookingCount} ca): ${formatVnd(court)}`,
          `• Phụ trợ tại sân: ${formatVnd(aux)} (${auxShare}% so với sân+phụ trợ)`,
          aux > 0 &&
          (point.auxRentalRevenue !== undefined || point.auxSaleRevenue !== undefined)
            ? `<span style="color:#64748B;padding-left:10px">Thuê dụng cụ: ${formatVnd(auxRental)} | Mua tại quầy: ${formatVnd(auxSale)}</span>`
            : '',
          `• Sàn TMĐT: ${formatVnd(market)} (${point.orderCount} đơn tổng)`,
          isInteractive && granularity === 'month'
            ? `<span style="color:#64748B;font-size:11px">Bấm cột để xem chi tiết từng ngày</span>`
            : isInteractive && granularity === 'day'
              ? `<span style="color:#64748B;font-size:11px">Bấm cột để xem danh sách đặt sân ngày này</span>`
              : '',
        ]
          .filter(Boolean)
          .join('<br/>')
      },
    },
    legend: { type: 'scroll', bottom: 0 },
    grid: { top: 20, left: 56, right: 16, bottom: 48 },
    xAxis: {
      type: 'category',
      data: series.map((s) => formatRevenuePeriodLabel(s.period, granularity)),
    },
    yAxis: {
      type: 'value',
      axisLabel: { formatter: (v: number) => formatCompactVnd(v) },
    },
    series: [
      {
        name: 'Tiền sân',
        type: 'bar',
        stack: 'total',
        itemStyle: { color: '#047857' },
        data: series.map((s) => Number(s.courtRevenue || 0)),
      },
      {
        name: 'Phụ trợ tại sân',
        type: 'bar',
        stack: 'total',
        itemStyle: { color: '#C2410C' },
        data: series.map((s) => Number(s.auxRevenue || 0)),
      },
      {
        name: 'Sàn TMĐT',
        type: 'bar',
        stack: 'total',
        itemStyle: { color: '#475569' },
        data: series.map((s) => Number(s.marketplaceRevenue || 0)),
      },
      {
        name: 'Xu hướng tổng',
        type: 'line',
        smooth: true,
        symbolSize: 6,
        itemStyle: { color: '#0F172A' },
        lineStyle: { width: 2, color: '#0F172A' },
        data: series.map((s) => Number(s.totalRevenue || 0)),
      },
    ],
  }

  const ref = useEChart(series.length > 0 ? option : null, (params) => {
    const idx = params.dataIndex ?? -1
    const point = series[idx]
    if (point) onSelectPeriod?.(point.period, granularity)
  })

  if (series.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa có dữ liệu doanh thu trong kỳ đã chọn.
      </div>
    )
  }
  return (
    <div
      ref={ref}
      className={isInteractive ? 'h-64 w-full cursor-pointer' : 'h-64 w-full'}
    />
  )
}

const HEATMAP_DAY_ORDER = [
  { dow: 1, label: 'T2' },
  { dow: 2, label: 'T3' },
  { dow: 3, label: 'T4' },
  { dow: 4, label: 'T5' },
  { dow: 5, label: 'T6' },
  { dow: 6, label: 'T7' },
  { dow: 0, label: 'CN' },
] as const

export function BookingHeatmapEChart({
  cells,
  sportLabel,
  totalAvailableCourts,
  periodDays,
}: {
  cells: BookingHeatmapCell[]
  sportLabel?: string
  totalAvailableCourts?: number
  periodDays?: number
}) {
  const hours = Array.from({ length: 18 }, (_, i) => i + 5) // 5h -> 22h
  const agg = new Map<
    string,
    {
      bookings: number
      revenue: bigint
      categoryCounts: Partial<Record<TimeSlotCategory, number>>
    }
  >()

  for (const c of cells) {
    const key = `${c.hour}:${c.dayOfWeek}`
    const prev = agg.get(key) ?? {
      bookings: 0,
      revenue: BigInt(0),
      categoryCounts: {},
    }
    const cat = c.slotCategory ?? 'STANDARD'
    prev.bookings += c.bookings
    prev.revenue += BigInt(c.revenue || '0')
    prev.categoryCounts[cat] = (prev.categoryCounts[cat] ?? 0) + c.bookings
    agg.set(key, prev)
  }

  const data: Array<[number, number, number, string, TimeSlotCategory]> = []
  let maxVal = 1
  for (const [key, stat] of agg.entries()) {
    const [hourStr, dowStr] = key.split(':')
    const hIdx = hours.indexOf(Number(hourStr))
    const dIdx = HEATMAP_DAY_ORDER.findIndex((d) => d.dow === Number(dowStr))
    if (hIdx >= 0 && dIdx >= 0) {
      let dominant: TimeSlotCategory = 'STANDARD'
      let maxCatCount = -1
      for (const cat of ['PEAK_HOUR', 'STANDARD', 'OFF_PEAK'] as const) {
        const cnt = stat.categoryCounts[cat] ?? 0
        if (cnt > maxCatCount) {
          maxCatCount = cnt
          dominant = cat
        }
      }
      data.push([hIdx, dIdx, stat.bookings, stat.revenue.toString(), dominant])
      if (stat.bookings > maxVal) maxVal = stat.bookings
    }
  }
  const weeksInPeriod = periodDays && periodDays > 0 ? Math.max(1, periodDays / 7) : 0

  const option: echarts.EChartsCoreOption = {
    animation: false,
    tooltip: {
      position: 'top',
      formatter: (rawParams: unknown) => {
        const tuple = (rawParams as { data?: unknown })?.data
        if (!Array.isArray(tuple)) return ''
        const hIdx = Number(tuple[0])
        const dIdx = Number(tuple[1])
        const bookings = Number(tuple[2] ?? 0)
        const revenue = String(tuple[3] ?? '0')
        const hour = hours[hIdx]
        const day = HEATMAP_DAY_ORDER[dIdx]?.label ?? ''
        const slotCategory = (tuple[4] as TimeSlotCategory | undefined) ?? 'STANDARD'
        const capacity =
          totalAvailableCourts && totalAvailableCourts > 0 && weeksInPeriod > 0
            ? Math.round(totalAvailableCourts * weeksInPeriod)
            : 0
        const rawPct =
          capacity > 0 ? Math.min(100, (bookings / capacity) * 100) : null
        const occupancyLabel =
          rawPct === null
            ? null
            : bookings > 0 && rawPct < 0.01
              ? '<0.01%'
              : rawPct < 0.1
                ? `${rawPct.toFixed(2)}%`
                : `${Math.round(rawPct * 10) / 10}%`

        return [
          `<strong>${escapeHtml(day)} · ${hour}:00-${hour + 1}:00</strong>`,
          sportLabel ? `Môn: ${escapeHtml(sportLabel)}` : 'Môn: Tất cả loại sân',
          `Phân loại: ${formatSlotCategory(slotCategory)}`,
          `Số lượt đặt: <strong>${bookings}</strong>`,
          occupancyLabel !== null
            ? `Tỷ lệ lấp đầy ước tính: <strong>${occupancyLabel}</strong> (${bookings}/${capacity} lượt-sân)`
            : '',
          `Doanh thu: <strong style="color:#047857">${formatVnd(revenue)}</strong>`,
        ]
          .filter(Boolean)
          .join('<br/>')
      },
    },
    grid: { top: 15, left: 40, right: 20, bottom: 48 },
    xAxis: { type: 'category', data: hours.map((h) => `${h}h`) },
    yAxis: { type: 'category', data: HEATMAP_DAY_ORDER.map((d) => d.label) },
    visualMap: {
      min: 0,
      max: maxVal,
      orient: 'horizontal',
      left: 'center',
      bottom: 0,
      itemWidth: 12,
      itemHeight: 110,
      text: ['Cao', 'Thấp'],
      inRange: { color: ['#E2E8F0', '#A7F3D0', '#059669', '#047857'] },
    },
    series: [{ type: 'heatmap', data }],
  }

  const ref = useEChart(cells.length > 0 ? option : null)
  if (cells.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa có dữ liệu mật độ khung giờ{sportLabel ? ` cho ${sportLabel}` : ''}.
      </div>
    )
  }
  return (
    <div className="w-full overflow-x-auto">
      <div ref={ref} className="h-64 min-w-[480px] w-full" />
    </div>
  )
}

export function DistrictRankingEChart({
  districts,
  selectedDistrict,
  onSelectDistrict,
}: {
  districts: DistrictDensityItem[]
  selectedDistrict?: string
  onSelectDistrict?: (district: string) => void
}) {
  const top = [...districts]
    .sort((a, b) => Number(b.totalRevenue || 0) - Number(a.totalRevenue || 0))
    .slice(0, 8)
    .reverse()

  const option: echarts.EChartsCoreOption = {
    animation: false,
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (rawParams: unknown) => {
        const list = Array.isArray(rawParams) ? rawParams : []
        const first = list[0] as { dataIndex?: number } | undefined
        const d = top[first?.dataIndex ?? -1]
        if (!d) return ''
        return [
          `<strong>${escapeHtml(d.district)}</strong>`,
          `Tổng doanh thu: <strong>${formatVnd(d.totalRevenue)}</strong>`,
          `• Tiền sân (${d.bookingCount} lượt): ${formatVnd(d.courtRevenue)}`,
          `• Đơn hàng (${d.orderCount} đơn): ${formatVnd(d.orderRevenue)}`,
          `<span style="color:#64748B;font-size:11px">Bấm để lọc chéo toàn Dashboard</span>`,
        ].join('<br/>')
      },
    },
    legend: { type: 'scroll', bottom: 0 },
    grid: { top: 10, left: 112, right: 16, bottom: 45 },
    xAxis: {
      type: 'value',
      axisLabel: { formatter: (v: number) => formatCompactVnd(v) },
    },
    yAxis: {
      type: 'category',
      data: top.map((d) =>
        d.district.length > 18 ? `${d.district.slice(0, 18)}...` : d.district,
      ),
    },
    series: [
      {
        name: 'Tiền sân',
        type: 'bar',
        stack: 'rev',
        data: top.map((d) => {
          const isSelected = Boolean(
            selectedDistrict &&
              selectedDistrict.toLowerCase() === d.district.toLowerCase(),
          )
          return {
            value: Number(d.courtRevenue || 0),
            itemStyle: {
              color: selectedDistrict
                ? isSelected
                  ? '#047857'
                  : '#94A3B8'
                : '#047857',
            },
          }
        }),
      },
      {
        name: 'Đơn hàng',
        type: 'bar',
        stack: 'rev',
        data: top.map((d) => {
          const isSelected = Boolean(
            selectedDistrict &&
              selectedDistrict.toLowerCase() === d.district.toLowerCase(),
          )
          return {
            value: Number(d.orderRevenue || 0),
            itemStyle: {
              color: selectedDistrict
                ? isSelected
                  ? '#C2410C'
                  : '#CBD5E1'
                : '#C2410C',
            },
          }
        }),
      },
    ],
  }

  const ref = useEChart(top.length > 0 ? option : null, (params) => {
    const d = top[params.dataIndex ?? -1]
    if (d) onSelectDistrict?.(d.district)
  })

  if (top.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa có dữ liệu khu vực.
      </div>
    )
  }
  return (
    <div className="w-full overflow-x-auto">
      <div ref={ref} className="h-64 min-w-[440px] w-full cursor-pointer" />
    </div>
  )
}

export function ConversionFunnelEChart({
  stages,
}: {
  stages: FunnelStageItem[]
}) {
  const byName = new Map(stages.map((s) => [s.label, s]))
  const option: echarts.EChartsCoreOption = {
    animation: false,
    tooltip: {
      trigger: 'item',
      formatter: (rawParams: unknown) => {
        const name = String((rawParams as { name?: string })?.name ?? '')
        const stage = byName.get(name)
        if (!stage) return escapeHtml(name)
        return [
          `<strong>${escapeHtml(stage.label)}</strong>`,
          `Số phiên: <strong>${stage.sessions.toLocaleString('vi-VN')}</strong>`,
          `Chuyển đổi từ bước trước: <strong>${stage.stepConversionPercent}%</strong>`,
          `So với bước đầu: <strong>${stage.overallConversionPercent}%</strong>`,
        ].join('<br/>')
      },
    },
    legend: { type: 'scroll', bottom: 0 },
    series: [
      {
        name: 'Phễu chuyển đổi',
        type: 'funnel',
        left: '8%',
        top: 12,
        bottom: 44,
        width: '84%',
        minSize: '18%',
        sort: 'descending',
        color: ['#0F172A', '#334155', '#475569', '#059669', '#047857'],
        label: {
          show: true,
          position: 'inside',
          formatter: (rawParams: unknown) => {
            const name = String((rawParams as { name?: string })?.name ?? '')
            const stage = byName.get(name)
            return stage
              ? `${stage.sessions} (${stage.overallConversionPercent}%)`
              : name
          },
        },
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

export function UtmAttributionEChart({
  sources,
  selectedSource,
  onSelectSource,
}: {
  sources: UtmAttributionItem[]
  selectedSource?: string
  onSelectSource?: (source: string) => void
}) {
  const top = sources.slice(0, 6)
  const option: echarts.EChartsCoreOption = {
    animation: false,
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (rawParams: unknown) => {
        const list = Array.isArray(rawParams) ? rawParams : []
        const first = list[0] as { dataIndex?: number } | undefined
        const s = top[first?.dataIndex ?? -1]
        if (!s) return ''
        return [
          `<strong>Kênh: ${escapeHtml(s.source || 'direct')}</strong>`,
          `Tổng doanh thu: <strong style="color:#047857">${formatVnd(s.totalRevenue)}</strong>`,
          `• Booking (${s.bookings}): ${formatVnd(s.bookingRevenue)}`,
          `• Đơn hàng (${s.orders}): ${formatVnd(s.orderRevenue)}`,
          `Phiên hợp lệ: <strong>${s.sessions}</strong> · CR: <strong>${s.conversionRatePercent}%</strong>`,
          `Click ảo nghi ngờ: <strong style="color:#C2410C">${s.suspiciousClicks}</strong>`,
          `<span style="color:#64748B;font-size:11px">Bấm để lọc chéo toàn Dashboard</span>`,
        ].join('<br/>')
      },
    },
    legend: { type: 'scroll', bottom: 0 },
    grid: { top: 20, left: 56, right: 40, bottom: 48 },
    xAxis: { type: 'category', data: top.map((s) => s.source || 'direct') },
    yAxis: [
      {
        type: 'value',
        name: 'VND',
        axisLabel: { formatter: (v: number) => formatCompactVnd(v) },
      },
      { type: 'value', name: 'Phiên', splitLine: { show: false } },
    ],
    series: [
      {
        name: 'Doanh thu',
        type: 'bar',
        yAxisIndex: 0,
        data: top.map((s) => {
          const active = Boolean(
            selectedSource &&
              selectedSource.toLowerCase() === (s.source || 'direct').toLowerCase(),
          )
          return {
            value: Number(s.totalRevenue || 0),
            itemStyle: {
              color: selectedSource ? (active ? '#047857' : '#94A3B8') : '#047857',
            },
          }
        }),
      },
      {
        name: 'Phiên truy cập',
        type: 'bar',
        yAxisIndex: 1,
        data: top.map((s) => {
          const active = Boolean(
            selectedSource &&
              selectedSource.toLowerCase() === (s.source || 'direct').toLowerCase(),
          )
          return {
            value: s.sessions,
            itemStyle: {
              color: selectedSource ? (active ? '#C2410C' : '#CBD5E1') : '#475569',
            },
          }
        }),
      },
    ],
  }

  const ref = useEChart(top.length > 0 ? option : null, (params) => {
    const s = top[params.dataIndex ?? -1]
    if (s) onSelectSource?.(s.source || 'direct')
  })

  if (top.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa có dữ liệu nguồn chiến dịch UTM.
      </div>
    )
  }
  return <div ref={ref} className="h-64 w-full cursor-pointer" />
}

const PAYMENT_SLICE_STATUS: Record<string, 'PAID' | 'PENDING' | 'FAILED' | 'REFUNDED'> = {
  'Thành công': 'PAID',
  'Đang chờ': 'PENDING',
  'Thất bại': 'FAILED',
  'Hoàn tiền': 'REFUNDED',
}

export function OperationalSafetyEChart({
  safety,
  onSelectPaymentStatus,
}: {
  safety?: OperationalSafetyData
  onSelectPaymentStatus?: (status: 'PAID' | 'PENDING' | 'FAILED' | 'REFUNDED') => void
}) {
  const p = safety?.paymentHealth
  const option: echarts.EChartsCoreOption | null = p
    ? {
        animation: false,
        tooltip: {
          trigger: 'item',
          formatter: (rawParams: unknown) => {
            const info = rawParams as {
              name?: string
              value?: number
              percent?: number
            }
            return [
              `<strong>${escapeHtml(info.name ?? '')}</strong>`,
              `Số giao dịch: <strong>${info.value ?? 0}</strong> (${info.percent ?? 0}%)`,
              `<span style="color:#64748B;font-size:11px">Bấm để mở danh sách giao dịch chi tiết</span>`,
            ].join('<br/>')
          },
        },
        legend: { type: 'scroll', bottom: 0 },
        series: [
          {
            type: 'pie',
            radius: ['42%', '68%'],
            center: ['50%', '44%'],
            label: { show: false },
            data: [
              { value: p.paidCount, name: 'Thành công', itemStyle: { color: '#047857' } },
              { value: p.pendingCount, name: 'Đang chờ', itemStyle: { color: '#475569' } },
              { value: p.failedCount, name: 'Thất bại', itemStyle: { color: '#B91C1C' } },
              { value: p.refundedCount, name: 'Hoàn tiền', itemStyle: { color: '#C2410C' } },
            ],
          },
        ],
      }
    : null

  const ref = useEChart(option, (params) => {
    const status = params.name ? PAYMENT_SLICE_STATUS[params.name] : undefined
    if (status) onSelectPaymentStatus?.(status)
  })

  if (!p) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa có dữ liệu sức khỏe thanh toán.
      </div>
    )
  }
  return <div ref={ref} className="h-64 w-full cursor-pointer" />
}

export function VietnamDensityEChart({
  districts,
  selectedDistrict,
  onSelectDistrict,
}: {
  districts: DistrictDensityItem[]
  selectedDistrict?: string
  onSelectDistrict?: (district: string) => void
}) {
  const sorted = [...districts]
    .sort((a, b) => Number(b.totalRevenue || 0) - Number(a.totalRevenue || 0))
    .slice(0, 10)
  const maxRev = Math.max(1, ...sorted.map((d) => Number(d.totalRevenue || 0)))

  if (sorted.length === 0) {
    return (
      <div className="flex h-72 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa có dữ liệu mật độ doanh thu theo khu vực trong kỳ đã chọn.
      </div>
    )
  }
  return (
    <div className="flex h-72 flex-col justify-between gap-2 overflow-y-auto rounded-lg bg-surface-subtle p-4">
      {sorted.map((item) => {
        const rev = Number(item.totalRevenue || 0)
        const pct = Math.max(4, Math.round((rev / maxRev) * 100))
        const active = Boolean(
          selectedDistrict &&
            selectedDistrict.toLowerCase() === item.district.toLowerCase(),
        )
        return (
          <button
            key={item.district}
            type="button"
            onClick={() => onSelectDistrict?.(item.district)}
            className="flex w-full cursor-pointer flex-col gap-1 rounded-md p-1.5 text-left hover:bg-surface"
          >
            <div className="flex items-center justify-between gap-2 text-micro">
              <span className={active ? 'truncate font-bold text-shop' : 'truncate font-bold text-primary'}>
                {item.district}
              </span>
              <span className="shrink-0 font-mono tabular-nums text-secondary">
                {item.bookingCount} sân · {item.orderCount} đơn ·{' '}
                <strong className={active ? 'text-shop' : 'text-booking'}>
                  {formatVnd(item.totalRevenue)}
                </strong>
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-md bg-surface-muted">
              <div
                className={active ? 'h-full bg-shop' : 'h-full bg-booking'}
                style={{ width: `${pct}%` }}
              />
            </div>
          </button>
        )
      })}
    </div>
  )
}

export function getSportLabelSafe(sport: SportType | ''): string | undefined {
  return sport ? SPORT_LABELS[sport] : undefined
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function SafetyDailyTrendEChart({
  trend,
}: {
  trend: SafetyDailyTrendPoint[]
}) {
  const labels = trend.map((item) =>
    /^\d{4}-\d{2}-\d{2}/.test(item.date)
      ? `${item.date.slice(8, 10)}/${item.date.slice(5, 7)}`
      : item.date,
  )

  const option: echarts.EChartsCoreOption = {
    animation: false,
    tooltip: {
      trigger: 'axis',
      formatter: (rawParams: unknown) => {
        const list = Array.isArray(rawParams) ? rawParams : []
        const first = list[0] as { dataIndex?: number } | undefined
        const point = trend[first?.dataIndex ?? -1]
        if (!point) return ''
        const safeLabel = escapeHtml(labels[first?.dataIndex ?? 0] ?? point.date)
        return [
          `<strong>Ngày ${safeLabel}</strong>`,
          `• Lỗi thanh toán: <strong style="color:#B91C1C">${point.failedPayments}</strong>`,
          `• Cảnh báo bảo mật: <strong style="color:#C2410C">${point.securityIncidents}</strong>`,
          `• Click ảo gắn cờ: <strong style="color:#C2410C">${point.suspiciousClicks}</strong>`,
          `• Hủy sân / Hủy đơn: <strong>${point.cancelledBookings}</strong> / <strong>${point.cancelledOrders}</strong>`,
        ].join('<br/>')
      },
    },
    legend: { type: 'scroll', bottom: 0 },
    grid: { top: 20, left: 44, right: 20, bottom: 48 },
    xAxis: { type: 'category', data: labels },
    yAxis: { type: 'value', minInterval: 1 },
    series: [
      {
        name: 'Lỗi thanh toán',
        type: 'line',
        smooth: true,
        symbolSize: 6,
        itemStyle: { color: '#B91C1C' },
        lineStyle: { width: 2, color: '#B91C1C' },
        data: trend.map((p) => p.failedPayments),
      },
      {
        name: 'An ninh & Click ảo',
        type: 'line',
        smooth: true,
        symbolSize: 6,
        itemStyle: { color: '#C2410C' },
        lineStyle: { width: 2, type: 'dashed', color: '#C2410C' },
        data: trend.map((p) => p.securityIncidents + p.suspiciousClicks),
      },
      {
        name: 'Hủy sân & Đơn',
        type: 'line',
        smooth: true,
        symbolSize: 6,
        itemStyle: { color: '#475569' },
        lineStyle: { width: 2, color: '#475569' },
        data: trend.map((p) => p.cancelledBookings + p.cancelledOrders),
      },
    ],
  }

  const ref = useEChart(trend.length > 0 ? option : null)

  if (trend.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa có sự cố vận hành theo ngày trong kỳ đã chọn.
      </div>
    )
  }

  return <div ref={ref} className="h-64 w-full" />
}

export function SeoPerformanceEChart({
  articles,
}: {
  articles: SeoPerformanceResponse['articles']
}) {
  const top = [...articles]
    .sort((a, b) => b.attributedBookings - a.attributedBookings || b.viewCount - a.viewCount)
    .slice(0, 6)
    .reverse()

  const option: echarts.EChartsCoreOption = {
    animation: false,
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (rawParams: unknown) => {
        const list = Array.isArray(rawParams) ? rawParams : []
        const first = list[0] as { dataIndex?: number } | undefined
        const art = top[first?.dataIndex ?? -1]
        if (!art) return ''
        return [
          `<strong>${escapeHtml(art.title)}</strong>`,
          `Khu vực: ${escapeHtml(art.targetDistrict)}`,
          `Lượt xem: <strong>${art.viewCount.toLocaleString('vi-VN')}</strong> · Phiên đọc: <strong>${art.trackedSessions}</strong>`,
          `Booking từ bài viết: <strong style="color:#047857">${art.attributedBookings}</strong> (${formatVnd(art.attributedRevenue)})`,
          `Tổng booking khu vực: <strong>${art.areaBookings}</strong> (${formatVnd(art.areaRevenue)})`,
        ].join('<br/>')
      },
    },
    legend: { type: 'scroll', bottom: 0 },
    grid: { top: 12, left: 124, right: 16, bottom: 44 },
    xAxis: { type: 'value', minInterval: 1 },
    yAxis: {
      type: 'category',
      data: top.map((a) =>
        a.title.length > 26 ? `${a.title.slice(0, 26)}...` : a.title,
      ),
    },
    series: [
      {
        name: 'Booking từ bài viết',
        type: 'bar',
        itemStyle: { color: '#047857' },
        data: top.map((a) => a.attributedBookings),
      },
      {
        name: 'Phiên đọc bài',
        type: 'bar',
        itemStyle: { color: '#475569' },
        data: top.map((a) => a.trackedSessions),
      },
    ],
  }

  const ref = useEChart(top.length > 0 ? option : null)

  if (top.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa có dữ liệu hiệu quả bài viết SEO trong kỳ đã chọn.
      </div>
    )
  }

  return (
    <div className="w-full overflow-x-auto">
      <div ref={ref} className="h-64 min-w-[460px] w-full" />
    </div>
  )
}
