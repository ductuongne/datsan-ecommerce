'use client'

import { useEffect, useRef, useState } from 'react'
import * as echarts from 'echarts'
import type {
  BookingHeatmapCell,
  DistrictDensityItem,
  FunnelStageItem,
  OperationalSafetyData,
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

export function RevenueBreakdownEChart({ series }: { series: RevenueSeriesPoint[] }) {
  const recent = series.slice(-14)
  const option: echarts.EChartsCoreOption = {
    animation: false,
    tooltip: { trigger: 'axis' },
    legend: { bottom: 0 },
    grid: { top: 20, left: 60, right: 20, bottom: 45 },
    xAxis: {
      type: 'category',
      data: recent.map((s) => s.period.slice(5, 10)),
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
    grid: { top: 15, left: 40, right: 20, bottom: 40 },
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
    grid: { top: 10, left: 120, right: 30, bottom: 25 },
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
    legend: { bottom: 0 },
    grid: { top: 20, left: 70, right: 50, bottom: 45 },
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
        legend: { bottom: 0 },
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
  const containerRef = useRef<HTMLDivElement>(null)
  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState(false)

  useEffect(() => {
    let active = true
    if (echarts.getMap('vietnam')) {
      return
    }
    fetch('/geo/vietnam.geojson')
      .then((res) => {
        if (!res.ok) throw new Error('GeoJSON not found')
        return res.json()
      })
      .then((geoJson: Parameters<typeof echarts.registerMap>[1]) => {
        if (!active) return
        const features =
          geoJson &&
          typeof geoJson === 'object' &&
          'features' in geoJson &&
          Array.isArray((geoJson as { features?: unknown }).features)
            ? (geoJson as { features: unknown[] }).features
            : []
        if (features.length === 0) {
          setMapError(true)
          return
        }
        echarts.registerMap('vietnam', geoJson)
        setMapReady(true)
      })
      .catch(() => {
        if (active) setMapError(true)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const isRegistered = Boolean(echarts.getMap('vietnam'))
    if (!containerRef.current || (!mapReady && !isRegistered)) return

    const chart = echarts.init(containerRef.current)
    const maxRev = Math.max(1, ...districts.map((d) => Number(d.totalRevenue || 0)))
    try {
      chart.setOption({
        animation: false,
        tooltip: { trigger: 'item' },
        visualMap: {
          min: 0,
          max: maxRev,
          left: 'left',
          bottom: 10,
          inRange: { color: ['#E2E8F0', '#A7F3D0', '#047857'] },
          show: false,
        },
        series: [
          {
            name: 'Mật độ doanh thu',
            type: 'map',
            map: 'vietnam',
            roam: true,
            data: districts.map((d) => ({
              name: d.district,
              value: Number(d.totalRevenue || 0),
            })),
          },
        ],
      })
    } catch {
      chart.dispose()
      queueMicrotask(() => setMapError(true))
      return
    }

    const observer = new ResizeObserver(() => chart.resize())
    observer.observe(containerRef.current)

    return () => {
      observer.disconnect()
      chart.dispose()
    }
  }, [mapReady, districts])

  if (mapError) {
    return (
      <div className="flex h-72 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Không thể tải bản đồ Việt Nam (/geo/vietnam.geojson).
      </div>
    )
  }

  return <div ref={containerRef} className="h-72 w-full" />
}
