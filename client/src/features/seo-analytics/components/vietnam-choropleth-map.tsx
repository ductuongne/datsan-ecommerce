'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import * as echarts from 'echarts'
import { formatVnd } from '@/lib/format'
import { resolveVietnamProvinceSlug } from '@/lib/geo'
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

function extractFeatureName(props?: Record<string, unknown>): string {
  if (!props) return ''
  const candidates = [
    props.name,
    props.Name,
    props.TinhThanh,
    props.NAME_1,
    props.ten_tinh,
    props.Ten_Tinh,
    props.TEN_TINH,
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
        if (!raw || !Array.isArray(raw.features) || raw.features.length === 0) {
          return false
        }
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

  const seriesData = useMemo(() => {
    if (mapState !== 'ready') return []
    const mapAsset = echarts.getMap('vietnam') as
      | { geoJson?: GeoJsonCollection }
      | undefined
    const features = mapAsset?.geoJson?.features ?? []
    const canonicalBySlug = new Map<string, string>()
    for (const f of features) {
      const featureName = extractFeatureName(f.properties)
      if (featureName) {
        canonicalBySlug.set(resolveVietnamProvinceSlug(featureName), featureName)
      }
    }

    const aggregated = new Map<
      string,
      {
        name: string
        provinceLabel: string
        bookingCount: number
        orderCount: number
        totalRevenue: bigint
      }
    >()

    for (const p of provinces) {
      const slug = resolveVietnamProvinceSlug(p.province)
      const matchedName = canonicalBySlug.get(slug) ?? p.province
      const rev = BigInt(p.totalRevenue || '0')
      const prev = aggregated.get(slug)
      if (prev) {
        prev.bookingCount += p.bookingCount
        prev.orderCount += p.orderCount
        prev.totalRevenue += rev
      } else {
        aggregated.set(slug, {
          name: matchedName,
          provinceLabel: matchedName,
          bookingCount: p.bookingCount,
          orderCount: p.orderCount,
          totalRevenue: rev,
        })
      }
    }

    return Array.from(aggregated.values()).map((item) => ({
      name: item.name,
      value: Number(item.totalRevenue),
      provinceLabel: item.provinceLabel,
      bookingCount: item.bookingCount,
      orderCount: item.orderCount,
      totalRevenue: item.totalRevenue.toString(),
    }))
  }, [mapState, provinces])

  useEffect(() => {
    if (mapState !== 'ready' || !containerRef.current) return
    const el = containerRef.current
    if (!chartRef.current) {
      chartRef.current = echarts.init(el)
    }
    const chart = chartRef.current
    const maxVal = Math.max(1, ...seriesData.map((d) => d.value))

    chart.setOption(
      {
        animation: false,
        tooltip: {
          trigger: 'item',
          formatter: (rawParams: unknown) => {
            const p = rawParams as {
              name?: string
              data?: {
                provinceLabel?: string
                bookingCount?: number
                orderCount?: number
                totalRevenue?: string
              }
            }
            const title = escapeHtml(p.data?.provinceLabel || p.name || '')
            if (!p.data) {
              return `<strong>${title}</strong><br/>Chưa có giao dịch trong kỳ`
            }
            return [
              `<strong>${title}</strong>`,
              `Tổng doanh thu: <strong style="color:#047857">${formatVnd(p.data.totalRevenue ?? '0')}</strong>`,
              `Đặt sân: <strong>${p.data.bookingCount ?? 0}</strong> · Đơn hàng: <strong>${p.data.orderCount ?? 0}</strong>`,
            ].join('<br/>')
          },
        },
        visualMap: {
          min: 0,
          max: maxVal,
          left: 'left',
          bottom: 0,
          text: ['Cao', 'Thấp'],
          textStyle: { color: '#475569', fontSize: 11 },
          calculable: false,
          inRange: {
            color: ['#ECFDF5', '#A7F3D0', '#34D399', '#059669', '#047857'],
          },
        },
        series: [
          {
            name: 'Mật độ theo tỉnh',
            type: 'map',
            map: 'vietnam',
            roam: true,
            emphasis: {
              label: { show: false },
              itemStyle: { areaColor: '#EA580C' },
            },
            itemStyle: {
              areaColor: '#F8FAFC',
              borderColor: '#CBD5E1',
              borderWidth: 0.8,
            },
            data: seriesData,
          },
        ],
      },
      true,
    )

    const observer = new ResizeObserver(() => chart.resize())
    observer.observe(el)
    return () => {
      observer.disconnect()
    }
  }, [mapState, seriesData])

  useEffect(() => {
    return () => {
      chartRef.current?.dispose()
      chartRef.current = null
    }
  }, [])

  if (mapState === 'missing') {
    return (
      <div className="flex h-72 items-center justify-center rounded-lg bg-surface-subtle p-4 text-center text-micro text-secondary">
        Không tìm thấy dữ liệu bản đồ GeoJSON tại /geo/vietnam.geojson. Vui lòng chuyển sang chế độ Bản đồ quận hoặc Danh sách.
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={containerRef}
        className="h-[600px] w-full rounded-lg bg-surface-subtle sm:h-[864px]"
      />
      <p className="text-micro text-secondary">
        Bản đồ Choropleth 34 tỉnh, thành phố Việt Nam (bao gồm quần đảo Hoàng Sa và Trường Sa) theo tổng doanh thu.
      </p>
    </div>
  )
}
