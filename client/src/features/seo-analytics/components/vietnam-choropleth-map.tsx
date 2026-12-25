'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import * as echarts from 'echarts'
import { formatVnd } from '@/lib/format'
import type { ProvinceDensityItem } from '@/types/analytics'

interface GeoJsonFeature {
  type: 'Feature'
  properties?: Record<string, unknown>
  geometry: unknown
}

interface GeoJsonCollection {
  type: 'FeatureCollection'
  features: GeoJsonFeature[]
}

const GEOJSON_URL = '/geo/vietnam.geojson'
let mapRegisterPromise: Promise<boolean> | null = null

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function normalizeProvinceKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/^(tp\.?|thanh pho|tinh)\s+/i, '')
    .replace(/[-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function extractFeatureName(props?: Record<string, unknown>): string {
  if (!props) return ''
  const candidates = [
    props.name,
    props.NAME_1,
    props.ten_tinh,
    props.Ten_Tinh,
    props.province,
    props.VARNAME_1,
  ]
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) return c.trim()
  }
  return ''
}

async function ensureVietnamMapRegistered(): Promise<boolean> {
  if (echarts.getMap('vietnam')) return true
  if (!mapRegisterPromise) {
    mapRegisterPromise = fetch(GEOJSON_URL)
      .then(async (res) => {
        if (!res.ok) return false
        const raw = (await res.json()) as GeoJsonCollection
        if (!raw || !Array.isArray(raw.features)) return false
        const normalized: GeoJsonCollection = {
          ...raw,
          features: raw.features.map((f) => ({
            ...f,
            properties: {
              ...(f.properties ?? {}),
              name: extractFeatureName(f.properties),
            },
          })),
        }
        echarts.registerMap(
          'vietnam',
          normalized as Parameters<typeof echarts.registerMap>[1],
        )
        return true
      })
      .catch(() => false)
  }
  const ok = await mapRegisterPromise
  if (!ok) mapRegisterPromise = null
  return ok
}

interface VietnamChoroplethMapProps {
  provinces: ProvinceDensityItem[]
}

export function VietnamChoroplethMap({ provinces }: VietnamChoroplethMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<echarts.ECharts | null>(null)
  const [mapState, setMapState] = useState<'loading' | 'ready' | 'missing'>(
    () => (echarts.getMap('vietnam') ? 'ready' : 'loading'),
  )

  useEffect(() => {
    if (mapState === 'ready') return
    let cancelled = false
    void ensureVietnamMapRegistered().then((ok) => {
      if (!cancelled) {
        setMapState(ok ? 'ready' : 'missing')
      }
    })
    return () => {
      cancelled = true
    }
  }, [mapState])

  const { seriesData, maxRevenue } = useMemo(() => {
    if (mapState !== 'ready') {
      return { seriesData: [], maxRevenue: 1 }
    }
    const mapAsset = echarts.getMap('vietnam') as
      | { geoJson?: GeoJsonCollection }
      | undefined
    const features = mapAsset?.geoJson?.features ?? []
    const canonicalByKey = new Map<string, string>()
    for (const f of features) {
      const featureName = extractFeatureName(f.properties)
      if (!featureName) continue
      const key = normalizeProvinceKey(featureName)
      if (key && !canonicalByKey.has(key)) {
        canonicalByKey.set(key, featureName)
      }
    }

    const aggregated = new Map<
      string,
      {
        name: string
        label: string
        revenue: number
        bookingCount: number
        orderCount: number
      }
    >()

    for (const item of provinces) {
      const key = normalizeProvinceKey(item.province)
      const canonicalName = canonicalByKey.get(key) ?? item.province
      const rev = Number(item.totalRevenue || 0)
      const prev = aggregated.get(canonicalName)
      if (prev) {
        prev.revenue += rev
        prev.bookingCount += item.bookingCount
        prev.orderCount += item.orderCount
      } else {
        aggregated.set(canonicalName, {
          name: canonicalName,
          label: item.province,
          revenue: rev,
          bookingCount: item.bookingCount,
          orderCount: item.orderCount,
        })
      }
    }

    const list = Array.from(aggregated.values()).map((entry) => ({
      name: entry.name,
      value: entry.revenue,
      labelVi: entry.label,
      bookingCount: entry.bookingCount,
      orderCount: entry.orderCount,
    }))
    const maxVal = Math.max(1, ...list.map((d) => d.value))
    return { seriesData: list, maxRevenue: maxVal }
  }, [mapState, provinces])

  useEffect(() => {
    if (mapState !== 'ready' || !containerRef.current) return
    const chart = echarts.init(containerRef.current)
    chartRef.current = chart
    const observer = new ResizeObserver(() => chart.resize())
    observer.observe(containerRef.current)
    return () => {
      observer.disconnect()
      chart.dispose()
      chartRef.current = null
    }
  }, [mapState])

  useEffect(() => {
    if (mapState !== 'ready' || !chartRef.current) return
    const option: echarts.EChartsCoreOption = {
      animation: false,
      tooltip: {
        trigger: 'item',
        formatter: (rawParams: unknown) => {
          const info = rawParams as {
            name?: string
            value?: number
            data?: { labelVi?: string; bookingCount?: number; orderCount?: number }
          }
          const displayName = escapeHtml(info.data?.labelVi || info.name || '')
          const rev = Number.isFinite(info.value) ? Number(info.value) : 0
          const bookings = info.data?.bookingCount ?? 0
          const orders = info.data?.orderCount ?? 0
          return [
            `<strong>${displayName}</strong>`,
            `Doanh thu: <strong style="color:#047857">${formatVnd(rev)}</strong>`,
            `Lượt đặt sân: <strong>${bookings}</strong>`,
            `Đơn hàng: <strong>${orders}</strong>`,
          ].join('<br/>')
        },
      },
      visualMap: {
        min: 0,
        max: maxRevenue,
        left: 12,
        bottom: 12,
        calculable: false,
        text: ['Cao', 'Thấp'],
        inRange: {
          color: ['#E2E8F0', '#A7F3D0', '#059669', '#047857'],
        },
      },
      series: [
        {
          name: 'Doanh thu theo tỉnh/thành',
          type: 'map',
          map: 'vietnam',
          roam: true,
          emphasis: {
            label: { show: false },
            itemStyle: { areaColor: '#C2410C' },
          },
          itemStyle: {
            areaColor: '#F1F5F9',
            borderColor: '#CBD5E1',
            borderWidth: 0.6,
          },
          data: seriesData,
        },
      ],
    }
    chartRef.current.setOption(option, true)
  }, [mapState, seriesData, maxRevenue])

  if (mapState === 'loading') {
    return (
      <div className="flex h-72 items-center justify-center rounded-lg bg-surface-subtle text-micro text-secondary">
        Đang tải bản đồ tỉnh/thành Việt Nam...
      </div>
    )
  }

  if (mapState === 'missing') {
    return (
      <div className="flex h-72 items-center justify-center rounded-lg bg-surface-subtle p-4 text-center text-micro text-secondary">
        Không thể tải dữ liệu bản đồ /geo/vietnam.geojson. Vui lòng chuyển sang chế độ Bản đồ quận hoặc Danh sách.
      </div>
    )
  }

  return <div ref={containerRef} className="h-72 w-full rounded-lg bg-surface-subtle" />
}
