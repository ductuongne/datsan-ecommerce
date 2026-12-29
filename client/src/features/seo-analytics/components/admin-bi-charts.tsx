'use client'

import { useEffect, useRef, useState } from 'react'
import * as echarts from 'echarts'
import { formatSlotCategory, formatVnd } from '@/lib/format'
import { SPORT_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import type {
  AnalyticsGranularity,
  BookingHeatmapCell,
  DistrictDensityItem,
  FunnelStageItem,
  NewBuyerDailyPoint,
  OperationalSafetyData,
  RevenueSeriesPoint,
  SafetyDailyTrendPoint,
  SeoPerformanceResponse,
  TrafficDailyPoint,
  UtmAttributionItem,
} from '@/types/analytics'
import type { SportType, TimeSlotCategory } from '@/types/booking'

const CHART_COLORS = {
  booking: '#059669',
  bookingDark: '#047857',
  shop: '#D97706',
  shopDark: '#C2410C',
  teal: '#0E7490',
  sky: '#0284C7',
  amber: '#F59E0B',
  danger: '#E11D48',
  slateTrend: '#334155',
  slateBar: '#64748B',
  axisText: '#475569',
  axisLine: '#CBD5E1',
  splitLine: '#E2E8F0',
  mutedPrimary: '#CBD5E1',
  mutedSecondary: '#E2E8F0',
} as const

const FUNNEL_PALETTE = [
  '#1E293B',
  '#0F4C5C',
  '#0E7490',
  '#0F766E',
  '#047857',
]

const HEATMAP_PALETTE = ['#A7F3D0', '#6EE7B7', '#34D399', '#059669', '#047857']

const AXIS_COMMON = {
  axisLine: { lineStyle: { color: CHART_COLORS.axisLine } },
  axisTick: { show: false },
  axisLabel: { color: CHART_COLORS.axisText, fontSize: 11 },
}

const VALUE_SPLIT_LINE = {
  lineStyle: { color: CHART_COLORS.splitLine, type: 'dashed' as const },
}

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
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null)
  const chartRef = useRef<echarts.ECharts | null>(null)
  const onClickRef = useRef(onPointClick)
  const optionRef = useRef(option)

  useEffect(() => {
    onClickRef.current = onPointClick
  }, [onPointClick])

  useEffect(() => {
    optionRef.current = option
    if (chartRef.current && option) {
      chartRef.current.setOption(option, true)
    }
  }, [option])

  useEffect(() => {
    if (!containerEl) return
    const chart = echarts.init(containerEl)
    chartRef.current = chart
    if (optionRef.current) {
      chart.setOption(optionRef.current, true)
    }
    chart.on('click', (params: unknown) => {
      if (params && typeof params === 'object') {
        onClickRef.current?.(params as EChartClickParams)
      }
    })
    const observer = new ResizeObserver(() => chart.resize())
    observer.observe(containerEl)
    return () => {
      observer.disconnect()
      chart.dispose()
      chartRef.current = null
    }
  }, [containerEl])

  return setContainerEl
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

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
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
    color: [
      CHART_COLORS.booking,
      CHART_COLORS.shop,
      CHART_COLORS.teal,
      CHART_COLORS.slateTrend,
    ],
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
        const auxShare = court + aux > 0 ? Math.round((aux / (court + aux)) * 1000) / 10 : 0
        return [
          `<strong>Kỳ ${escapeHtml(formatRevenuePeriodLabel(point.period, granularity))}</strong>`,
          `Tổng GMV: <strong style="color:${CHART_COLORS.slateTrend}">${formatVnd(total)}</strong>`,
          `<span style="color:${CHART_COLORS.booking}">●</span> Tiền sân (${point.bookingCount} ca): <strong>${formatVnd(court)}</strong>`,
          `<span style="color:${CHART_COLORS.shop}">●</span> Phụ trợ tại sân: <strong>${formatVnd(aux)}</strong> (${auxShare}% sân+phụ trợ)`,
          aux > 0 &&
          (point.auxRentalRevenue !== undefined || point.auxSaleRevenue !== undefined)
            ? `<span style="color:#64748B;padding-left:12px">Thuê dụng cụ: ${formatVnd(auxRental)} | Mua tại quầy: ${formatVnd(auxSale)}</span>`
            : '',
          `<span style="color:${CHART_COLORS.teal}">●</span> Sàn TMĐT: <strong>${formatVnd(market)}</strong> (${point.orderCount} đơn tổng)`,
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
    legend: {
      bottom: 0,
      itemWidth: 12,
      itemHeight: 10,
      textStyle: { color: CHART_COLORS.axisText, fontSize: 12 },
    },
    grid: { top: 18, left: 52, right: 16, bottom: 44 },
    xAxis: {
      type: 'category',
      ...AXIS_COMMON,
      data: series.map((s) => formatRevenuePeriodLabel(s.period, granularity)),
    },
    yAxis: {
      type: 'value',
      ...AXIS_COMMON,
      splitLine: VALUE_SPLIT_LINE,
      axisLabel: {
        color: CHART_COLORS.axisText,
        fontSize: 11,
        formatter: (v: number) => formatCompactVnd(v),
      },
    },
    series: [
      {
        name: 'Tiền sân',
        type: 'bar',
        stack: 'total',
        barMaxWidth: 32,
        itemStyle: { color: CHART_COLORS.booking },
        data: series.map((s) => Number(s.courtRevenue || 0)),
      },
      {
        name: 'Phụ trợ tại sân',
        type: 'bar',
        stack: 'total',
        barMaxWidth: 32,
        itemStyle: { color: CHART_COLORS.shop },
        data: series.map((s) => Number(s.auxRevenue || 0)),
      },
      {
        name: 'Sàn TMĐT',
        type: 'bar',
        stack: 'total',
        barMaxWidth: 32,
        itemStyle: { color: CHART_COLORS.teal, borderRadius: [4, 4, 0, 0] },
        data: series.map((s) => Number(s.marketplaceRevenue || 0)),
      },
      {
        name: 'Xu hướng tổng',
        type: 'line',
        smooth: 0.2,
        symbol: 'circle',
        symbolSize: 5,
        itemStyle: {
          color: CHART_COLORS.slateTrend,
          borderColor: '#FFFFFF',
          borderWidth: 1.5,
        },
        lineStyle: { width: 2, color: CHART_COLORS.slateTrend },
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
    <div ref={ref} className={isInteractive ? 'h-64 w-full cursor-pointer' : 'h-64 w-full'} />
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
  const hours = Array.from({ length: 18 }, (_, i) => i + 5)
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
    const prev = agg.get(key) ?? { bookings: 0, revenue: BigInt(0), categoryCounts: {} }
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
    if (hIdx >= 0 && dIdx >= 0 && stat.bookings > 0) {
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
      appendToBody: true,
      extraCssText: 'z-index: 1300;',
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
        const rawPct = capacity > 0 ? Math.min(100, (bookings / capacity) * 100) : null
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
          `Doanh thu: <strong style="color:${CHART_COLORS.bookingDark}">${formatVnd(revenue)}</strong>`,
        ]
          .filter(Boolean)
          .join('<br/>')
      },
    },
    grid: { top: 10, left: 36, right: 12, bottom: 48 },
    xAxis: {
      type: 'category',
      ...AXIS_COMMON,
      axisLabel: { color: CHART_COLORS.axisText, fontSize: 10 },
      splitArea: { show: true, areaStyle: { color: ['#F8FAFC', '#F1F5F9'] } },
      data: hours.map((h) => `${h}h`),
    },
    yAxis: {
      type: 'category',
      ...AXIS_COMMON,
      data: HEATMAP_DAY_ORDER.map((d) => d.label),
    },
    visualMap: {
      dimension: 2,
      min: 1,
      max: Math.max(2, maxVal),
      orient: 'horizontal',
      left: 'center',
      bottom: 0,
      itemWidth: 12,
      itemHeight: 120,
      text: ['Cao', 'Thấp'],
      textStyle: { color: CHART_COLORS.axisText, fontSize: 11 },
      inRange: { color: HEATMAP_PALETTE },
    },
    series: [
      {
        type: 'heatmap',
        data,
        itemStyle: { borderColor: '#FFFFFF', borderWidth: 2, borderRadius: 4 },
        emphasis: { itemStyle: { borderColor: CHART_COLORS.slateTrend, borderWidth: 1.5 } },
      },
    ],
  }

  const ref = useEChart(data.length > 0 ? option : null)

  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa có dữ liệu mật độ khung giờ{sportLabel ? ` cho ${sportLabel}` : ''}.
      </div>
    )
  }
  return <div ref={ref} className="h-64 w-full" />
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
    color: [CHART_COLORS.booking, CHART_COLORS.shopDark],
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
          `<span style="color:${CHART_COLORS.booking}">●</span> Tiền sân (${d.bookingCount} lượt): <strong>${formatVnd(d.courtRevenue)}</strong>`,
          `<span style="color:${CHART_COLORS.shopDark}">●</span> Đơn hàng (${d.orderCount} đơn): <strong>${formatVnd(d.orderRevenue)}</strong>`,
          `<span style="color:#64748B;font-size:11px">Bấm để lọc chéo toàn Dashboard</span>`,
        ].join('<br/>')
      },
    },
    legend: {
      bottom: 0,
      itemWidth: 12,
      itemHeight: 10,
      textStyle: { color: CHART_COLORS.axisText, fontSize: 12 },
    },
    grid: { top: 10, left: 112, right: 16, bottom: 44 },
    xAxis: {
      type: 'value',
      ...AXIS_COMMON,
      splitLine: VALUE_SPLIT_LINE,
      axisLabel: {
        color: CHART_COLORS.axisText,
        fontSize: 11,
        formatter: (v: number) => formatCompactVnd(v),
      },
    },
    yAxis: {
      type: 'category',
      ...AXIS_COMMON,
      data: top.map((d) =>
        d.district.length > 18 ? `${d.district.slice(0, 18)}...` : d.district,
      ),
    },
    series: [
      {
        name: 'Tiền sân',
        type: 'bar',
        stack: 'rev',
        barMaxWidth: 20,
        itemStyle: { color: CHART_COLORS.booking },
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
                  ? CHART_COLORS.booking
                  : CHART_COLORS.mutedPrimary
                : CHART_COLORS.booking,
            },
          }
        }),
      },
      {
        name: 'Đơn hàng',
        type: 'bar',
        stack: 'rev',
        barMaxWidth: 20,
        itemStyle: { color: CHART_COLORS.shopDark, borderRadius: [0, 4, 4, 0] },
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
                  ? CHART_COLORS.shopDark
                  : CHART_COLORS.mutedSecondary
                : CHART_COLORS.shopDark,
              borderRadius: [0, 4, 4, 0],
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
  return <div ref={ref} className="h-64 w-full cursor-pointer" />
}

export function ConversionFunnelEChart({ stages }: { stages: FunnelStageItem[] }) {
  const byName = new Map(stages.map((s) => [s.label, s]))

  const option: echarts.EChartsCoreOption = {
    animation: false,
    color: FUNNEL_PALETTE,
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
    legend: {
      bottom: 0,
      left: 'center',
      itemWidth: 12,
      itemHeight: 10,
      itemGap: 10,
      textStyle: { color: CHART_COLORS.axisText, fontSize: 11 },
    },
    series: [
      {
        name: 'Phễu chuyển đổi',
        type: 'funnel',
        left: '8%',
        top: 10,
        bottom: 58,
        width: '84%',
        minSize: '20%',
        gap: 3,
        sort: 'descending',
        color: FUNNEL_PALETTE,
        itemStyle: { borderColor: '#FFFFFF', borderWidth: 2 },
        label: {
          show: true,
          position: 'inside',
          color: '#FFFFFF',
          fontWeight: 700,
          fontSize: 12,
          formatter: (rawParams: unknown) => {
            const name = String((rawParams as { name?: string })?.name ?? '')
            const stage = byName.get(name)
            return stage ? `${stage.sessions} (${stage.overallConversionPercent}%)` : name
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
    color: [CHART_COLORS.booking, CHART_COLORS.teal],
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (rawParams: unknown) => {
        const list = Array.isArray(rawParams) ? rawParams : []
        const first = list[0] as { dataIndex?: number } | undefined
        const s = top[first?.dataIndex ?? -1]
        if (!s) return ''
        return [
          `<strong>Nguồn: ${escapeHtml(s.source || 'direct')}</strong>`,
          `<span style="color:${CHART_COLORS.booking}">●</span> Tổng doanh thu: <strong style="color:${CHART_COLORS.bookingDark}">${formatVnd(s.totalRevenue)}</strong>`,
          `• Booking (${s.bookings}): ${formatVnd(s.bookingRevenue)}`,
          `• Đơn hàng (${s.orders}): ${formatVnd(s.orderRevenue)}`,
          `<span style="color:${CHART_COLORS.teal}">●</span> Phiên hợp lệ: <strong>${s.sessions}</strong> · CR: <strong>${s.conversionRatePercent}%</strong>`,
          `Click ảo nghi ngờ: <strong style="color:${CHART_COLORS.shop}">${s.suspiciousClicks}</strong>`,
          `<span style="color:#64748B;font-size:11px">Bấm để lọc chéo toàn Dashboard</span>`,
        ].join('<br/>')
      },
    },
    legend: {
      bottom: 0,
      itemWidth: 12,
      itemHeight: 10,
      textStyle: { color: CHART_COLORS.axisText, fontSize: 12 },
    },
    grid: { top: 26, left: 52, right: 40, bottom: 44 },
    xAxis: {
      type: 'category',
      ...AXIS_COMMON,
      data: top.map((s) => s.source || 'direct'),
    },
    yAxis: [
      {
        type: 'value',
        name: 'VND',
        nameTextStyle: { color: CHART_COLORS.axisText, fontSize: 11 },
        ...AXIS_COMMON,
        splitLine: VALUE_SPLIT_LINE,
        axisLabel: {
          color: CHART_COLORS.axisText,
          fontSize: 11,
          formatter: (v: number) => formatCompactVnd(v),
        },
      },
      {
        type: 'value',
        name: 'Phiên',
        nameTextStyle: { color: CHART_COLORS.axisText, fontSize: 11 },
        ...AXIS_COMMON,
        minInterval: 1,
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: 'Doanh thu',
        type: 'bar',
        yAxisIndex: 0,
        barMaxWidth: 26,
        itemStyle: { color: CHART_COLORS.booking, borderRadius: [4, 4, 0, 0] },
        data: top.map((s) => {
          const active = Boolean(
            selectedSource &&
              selectedSource.toLowerCase() === (s.source || 'direct').toLowerCase(),
          )
          return {
            value: Number(s.totalRevenue || 0),
            itemStyle: {
              color: selectedSource
                ? active
                  ? CHART_COLORS.booking
                  : CHART_COLORS.mutedPrimary
                : CHART_COLORS.booking,
              borderRadius: [4, 4, 0, 0],
            },
          }
        }),
      },
      {
        name: 'Phiên truy cập',
        type: 'bar',
        yAxisIndex: 1,
        barMaxWidth: 26,
        itemStyle: { color: CHART_COLORS.teal, borderRadius: [4, 4, 0, 0] },
        data: top.map((s) => {
          const active = Boolean(
            selectedSource &&
              selectedSource.toLowerCase() === (s.source || 'direct').toLowerCase(),
          )
          return {
            value: s.sessions,
            itemStyle: {
              color: selectedSource
                ? active
                  ? CHART_COLORS.teal
                  : CHART_COLORS.mutedSecondary
                : CHART_COLORS.teal,
              borderRadius: [4, 4, 0, 0],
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
        color: [
          CHART_COLORS.booking,
          CHART_COLORS.amber,
          CHART_COLORS.danger,
          CHART_COLORS.sky,
        ],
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
        legend: {
          bottom: 0,
          itemWidth: 12,
          itemHeight: 10,
          textStyle: { color: CHART_COLORS.axisText, fontSize: 12 },
        },
        series: [
          {
            type: 'pie',
            radius: ['46%', '70%'],
            center: ['50%', '43%'],
            itemStyle: { borderColor: '#FFFFFF', borderWidth: 2, borderRadius: 4 },
            label: { show: false },
            data: [
              {
                value: p.paidCount,
                name: 'Thành công',
                itemStyle: { color: CHART_COLORS.booking },
              },
              {
                value: p.pendingCount,
                name: 'Đang chờ',
                itemStyle: { color: CHART_COLORS.amber },
              },
              {
                value: p.failedCount,
                name: 'Thất bại',
                itemStyle: { color: CHART_COLORS.danger },
              },
              {
                value: p.refundedCount,
                name: 'Hoàn tiền',
                itemStyle: { color: CHART_COLORS.sky },
              },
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
              <span
                className={
                  active
                    ? 'truncate font-bold text-shop'
                    : 'truncate font-bold text-primary'
                }
              >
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

export function SafetyDailyTrendEChart({ trend }: { trend: SafetyDailyTrendPoint[] }) {
  const labels = trend.map((item) =>
    /^\d{4}-\d{2}-\d{2}/.test(item.date)
      ? `${item.date.slice(8, 10)}/${item.date.slice(5, 7)}`
      : item.date,
  )

  const option: echarts.EChartsCoreOption = {
    animation: false,
    color: [CHART_COLORS.danger, CHART_COLORS.shop, CHART_COLORS.slateBar],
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
          `<span style="color:${CHART_COLORS.danger}">●</span> Lỗi thanh toán: <strong style="color:${CHART_COLORS.danger}">${point.failedPayments}</strong>`,
          `<span style="color:${CHART_COLORS.shop}">●</span> Cảnh báo bảo mật: <strong style="color:${CHART_COLORS.shop}">${point.securityIncidents}</strong>`,
          `<span style="color:${CHART_COLORS.shop}">●</span> Click ảo gắn cờ: <strong style="color:${CHART_COLORS.shop}">${point.suspiciousClicks}</strong>`,
          `<span style="color:${CHART_COLORS.slateBar}">●</span> Hủy sân / Hủy đơn: <strong>${point.cancelledBookings}</strong> / <strong>${point.cancelledOrders}</strong>`,
        ].join('<br/>')
      },
    },
    legend: {
      bottom: 0,
      itemWidth: 14,
      itemHeight: 10,
      textStyle: { color: CHART_COLORS.axisText, fontSize: 12 },
    },
    grid: { top: 20, left: 40, right: 16, bottom: 44 },
    xAxis: { type: 'category', ...AXIS_COMMON, data: labels },
    yAxis: {
      type: 'value',
      min: 0,
      ...AXIS_COMMON,
      minInterval: 1,
      splitLine: VALUE_SPLIT_LINE,
    },
    series: [
      {
        name: 'Lỗi thanh toán',
        type: 'line',
        smooth: false,
        symbol: 'circle',
        symbolSize: 6,
        itemStyle: { color: CHART_COLORS.danger },
        lineStyle: { width: 2, color: CHART_COLORS.danger },
        data: trend.map((p) => p.failedPayments),
      },
      {
        name: 'An ninh & Click ảo',
        type: 'line',
        smooth: false,
        symbol: 'circle',
        symbolSize: 6,
        itemStyle: { color: CHART_COLORS.shop },
        lineStyle: { width: 2, type: 'dashed', color: CHART_COLORS.shop },
        data: trend.map((p) => p.securityIncidents + p.suspiciousClicks),
      },
      {
        name: 'Hủy sân & Đơn',
        type: 'line',
        smooth: false,
        symbol: 'circle',
        symbolSize: 6,
        itemStyle: { color: CHART_COLORS.slateBar },
        lineStyle: { width: 2, color: CHART_COLORS.slateBar },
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
    color: [CHART_COLORS.booking, CHART_COLORS.teal],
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
          `Lượt xem: <strong>${art.viewCount.toLocaleString('vi-VN')}</strong> · Phiên đọc: <strong style="color:${CHART_COLORS.teal}">${art.trackedSessions}</strong>`,
          `Booking từ bài viết: <strong style="color:${CHART_COLORS.bookingDark}">${art.attributedBookings}</strong> (${formatVnd(art.attributedRevenue)})`,
          `Tổng booking khu vực: <strong>${art.areaBookings}</strong> (${formatVnd(art.areaRevenue)})`,
        ].join('<br/>')
      },
    },
    legend: {
      bottom: 0,
      itemWidth: 12,
      itemHeight: 10,
      textStyle: { color: CHART_COLORS.axisText, fontSize: 12 },
    },
    grid: { top: 12, left: 124, right: 16, bottom: 44 },
    xAxis: {
      type: 'value',
      ...AXIS_COMMON,
      minInterval: 1,
      splitLine: VALUE_SPLIT_LINE,
    },
    yAxis: {
      type: 'category',
      ...AXIS_COMMON,
      data: top.map((a) => (a.title.length > 26 ? `${a.title.slice(0, 26)}...` : a.title)),
    },
    series: [
      {
        name: 'Booking từ bài viết',
        type: 'bar',
        barMaxWidth: 14,
        itemStyle: { color: CHART_COLORS.booking, borderRadius: [0, 4, 4, 0] },
        data: top.map((a) => a.attributedBookings),
      },
      {
        name: 'Phiên đọc bài',
        type: 'bar',
        barMaxWidth: 14,
        itemStyle: { color: CHART_COLORS.teal, borderRadius: [0, 4, 4, 0] },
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
  return <div ref={ref} className="h-64 w-full" />
}

export function TrafficDailyEChart({
  series,
}: {
  series: TrafficDailyPoint[]
}) {
  const labels = series.map((item) =>
    /^\d{4}-\d{2}-\d{2}/.test(item.date)
      ? `${item.date.slice(8, 10)}/${item.date.slice(5, 7)}`
      : item.date,
  )

  const option: echarts.EChartsCoreOption = {
    animation: false,
    color: [CHART_COLORS.booking, CHART_COLORS.shop, CHART_COLORS.teal],
    tooltip: {
      trigger: 'axis',
      formatter: (rawParams: unknown) => {
        const list = Array.isArray(rawParams) ? rawParams : []
        const first = list[0] as { dataIndex?: number } | undefined
        const point = series[first?.dataIndex ?? -1]
        if (!point) return ''
        const safeLabel = escapeHtml(labels[first?.dataIndex ?? 0] ?? point.date)
        return [
          `<strong>Ngày ${safeLabel}</strong>`,
          `<span style="color:${CHART_COLORS.booking}">●</span> Khách duy nhất (ước tính): <strong style="color:${CHART_COLORS.bookingDark}">${point.estimatedUniqueVisitors.toLocaleString('vi-VN')}</strong>`,
          `<span style="color:${CHART_COLORS.shop}">●</span> Số phiên: <strong style="color:${CHART_COLORS.shopDark}">${point.sessions.toLocaleString('vi-VN')}</strong>`,
          `<span style="color:${CHART_COLORS.teal}">●</span> Lượt xem trang: <strong style="color:${CHART_COLORS.teal}">${point.pageViews.toLocaleString('vi-VN')}</strong>`,
        ].join('<br/>')
      },
    },
    legend: {
      bottom: 0,
      itemWidth: 14,
      itemHeight: 10,
      textStyle: { color: CHART_COLORS.axisText, fontSize: 12 },
    },
    grid: { top: 20, left: 48, right: 20, bottom: 48 },
    xAxis: { type: 'category', ...AXIS_COMMON, data: labels },
    yAxis: {
      type: 'value',
      min: 0,
      ...AXIS_COMMON,
      minInterval: 1,
      splitLine: VALUE_SPLIT_LINE,
    },
    series: [
      {
        name: 'Khách duy nhất (ước tính)',
        type: 'line',
        smooth: false,
        symbol: 'circle',
        symbolSize: 6,
        itemStyle: { color: CHART_COLORS.booking },
        lineStyle: { width: 2, type: 'solid', color: CHART_COLORS.booking },
        data: series.map((p) => p.estimatedUniqueVisitors),
      },
      {
        name: 'Số phiên',
        type: 'line',
        smooth: false,
        symbol: 'circle',
        symbolSize: 6,
        itemStyle: { color: CHART_COLORS.shop },
        lineStyle: { width: 2, type: 'dashed', color: CHART_COLORS.shop },
        data: series.map((p) => p.sessions),
      },
      {
        name: 'Lượt xem trang',
        type: 'line',
        smooth: false,
        symbol: 'circle',
        symbolSize: 6,
        itemStyle: { color: CHART_COLORS.teal },
        lineStyle: { width: 2, type: 'dotted', color: CHART_COLORS.teal },
        data: series.map((p) => p.pageViews),
      },
    ],
  }

  const ref = useEChart(series.length > 0 ? option : null)

  if (series.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa có dữ liệu lưu lượng truy cập theo ngày trong kỳ đã chọn.
      </div>
    )
  }

  return <div ref={ref} className="h-64 w-full" />
}

export function NewBuyersDailyEChart({
  series,
}: {
  series: NewBuyerDailyPoint[]
}) {
  const labels = series.map((item) =>
    /^\d{4}-\d{2}-\d{2}/.test(item.date)
      ? `${item.date.slice(8, 10)}/${item.date.slice(5, 7)}`
      : item.date,
  )

  const option: echarts.EChartsCoreOption = {
    animation: false,
    color: [CHART_COLORS.booking],
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (rawParams: unknown) => {
        const list = Array.isArray(rawParams) ? rawParams : []
        const first = list[0] as { dataIndex?: number } | undefined
        const point = series[first?.dataIndex ?? -1]
        if (!point) return ''
        const safeLabel = escapeHtml(labels[first?.dataIndex ?? 0] ?? point.date)
        return [
          `<strong>Ngày ${safeLabel}</strong>`,
          `<span style="color:${CHART_COLORS.booking}">●</span> Khách mới: <strong style="color:${CHART_COLORS.bookingDark}">${point.newBuyers.toLocaleString('vi-VN')}</strong>`,
        ].join('<br/>')
      },
    },
    grid: { top: 20, left: 44, right: 20, bottom: 32 },
    xAxis: { type: 'category', ...AXIS_COMMON, data: labels },
    yAxis: {
      type: 'value',
      min: 0,
      ...AXIS_COMMON,
      minInterval: 1,
      splitLine: VALUE_SPLIT_LINE,
    },
    series: [
      {
        name: 'Khách mới',
        type: 'bar',
        barMaxWidth: 32,
        itemStyle: { color: CHART_COLORS.booking, borderRadius: [4, 4, 0, 0] },
        data: series.map((p) => p.newBuyers),
      },
    ],
  }

  const ref = useEChart(series.length > 0 ? option : null)

  if (series.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Chưa ghi nhận khách mua mới trong kỳ đã chọn.
      </div>
    )
  }

  return <div ref={ref} className="h-64 w-full" />
}
