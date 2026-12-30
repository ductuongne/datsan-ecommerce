'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Maximize2 } from 'lucide-react'
import {
  MAP_TILE_ATTRIBUTION,
  MAP_TILE_URL,
  VIETNAM_DEFAULT_CENTER,
} from '@/lib/geo'
import { formatVnd } from '@/lib/format'
import type { DistrictDensityItem } from '@/types/analytics'

type GeoDistrictPoint = DistrictDensityItem & {
  avgLat: number
  avgLng: number
  revenueNum: number
}

interface RevenueTier {
  id: number
  min: number
  max: number | null
  label: string
  shortLabel: string
  fill: string
  border: string
  text: string
  halo: string
  dotSize: number
}

const REVENUE_TIERS: readonly RevenueTier[] = [
  {
    id: 1,
    min: 0,
    max: 2_000_000,
    label: 'Dưới 2 triệu',
    shortLabel: '< 2tr',
    fill: '#86EFAC',
    border: '#16A34A',
    text: '#14532D',
    halo: 'rgba(34, 197, 94, 0.22)',
    dotSize: 16,
  },
  {
    id: 2,
    min: 2_000_000,
    max: 10_000_000,
    label: '2 triệu - dưới 10 triệu',
    shortLabel: '2tr - <10tr',
    fill: '#22C55E',
    border: '#FFFFFF',
    text: '#052E16',
    halo: 'rgba(34, 197, 94, 0.30)',
    dotSize: 19,
  },
  {
    id: 3,
    min: 10_000_000,
    max: 30_000_000,
    label: '10 triệu - dưới 30 triệu',
    shortLabel: '10tr - <30tr',
    fill: '#FACC15',
    border: '#FFFFFF',
    text: '#422006',
    halo: 'rgba(250, 204, 21, 0.36)',
    dotSize: 22,
  },
  {
    id: 4,
    min: 30_000_000,
    max: 80_000_000,
    label: '30 triệu - dưới 80 triệu',
    shortLabel: '30tr - <80tr',
    fill: '#F97316',
    border: '#FFFFFF',
    text: '#FFFFFF',
    halo: 'rgba(249, 115, 22, 0.40)',
    dotSize: 25,
  },
  {
    id: 5,
    min: 80_000_000,
    max: null,
    label: 'Từ 80 triệu trở lên',
    shortLabel: '≥ 80tr',
    fill: '#DC2626',
    border: '#FFFFFF',
    text: '#FFFFFF',
    halo: 'rgba(220, 38, 38, 0.44)',
    dotSize: 28,
  },
] as const

const SELECTED_RING_COLOR = '#0F172A'
const SELECTED_HALO = 'rgba(15, 23, 42, 0.35)'

function getRevenueTier(revenue: number): RevenueTier {
  for (let i = REVENUE_TIERS.length - 1; i >= 0; i -= 1) {
    if (revenue >= REVENUE_TIERS[i].min) {
      return REVENUE_TIERS[i]
    }
  }
  return REVENUE_TIERS[0]
}

function getClusterCellSizeDegrees(zoom: number): number {
  if (zoom <= 6) return 1.6
  if (zoom <= 8) return 0.55
  if (zoom <= 10) return 0.18
  if (zoom <= 12) return 0.055
  return 0
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

type MapClusterNode =
  | {
      kind: 'cluster'
      id: string
      lat: number
      lng: number
      items: GeoDistrictPoint[]
      totalRevenue: number
      totalBookings: number
      totalOrders: number
      bounds: { swLat: number; swLng: number; neLat: number; neLng: number }
      containsSelected: boolean
    }
  | {
      kind: 'district'
      id: string
      lat: number
      lng: number
      item: GeoDistrictPoint
      isSelected: boolean
    }

function buildDensityNodes(
  points: GeoDistrictPoint[],
  zoom: number,
  selectedDistrict?: string,
): MapClusterNode[] {
  const selectedLower = selectedDistrict?.trim().toLowerCase() ?? ''
  const cellDeg = getClusterCellSizeDegrees(zoom)

  if (cellDeg === 0) {
    const coordSeen = new Map<string, number>()
    return points.map((item) => {
      const coordKey = `${item.avgLat.toFixed(5)}:${item.avgLng.toFixed(5)}`
      const dupIndex = coordSeen.get(coordKey) ?? 0
      coordSeen.set(coordKey, dupIndex + 1)
      let lat = item.avgLat
      let lng = item.avgLng
      if (dupIndex > 0) {
        const angle = dupIndex * 2.39996
        const offset = 0.0022 * Math.sqrt(dupIndex)
        lat += Math.cos(angle) * offset
        lng += Math.sin(angle) * offset
      }
      return {
        kind: 'district' as const,
        id: `dist-${item.district}`,
        lat,
        lng,
        item,
        isSelected: Boolean(selectedLower && item.district.toLowerCase() === selectedLower),
      }
    })
  }

  const buckets = new Map<string, GeoDistrictPoint[]>()
  for (const pt of points) {
    const gx = Math.floor(pt.avgLat / cellDeg)
    const gy = Math.floor(pt.avgLng / cellDeg)
    const key = `${gx}:${gy}`
    const list = buckets.get(key)
    if (list) {
      list.push(pt)
    } else {
      buckets.set(key, [pt])
    }
  }

  const nodes: MapClusterNode[] = []
  for (const [key, items] of buckets.entries()) {
    if (items.length === 1) {
      const item = items[0]
      nodes.push({
        kind: 'district',
        id: `dist-${item.district}`,
        lat: item.avgLat,
        lng: item.avgLng,
        item,
        isSelected: Boolean(selectedLower && item.district.toLowerCase() === selectedLower),
      })
      continue
    }

    let sumLat = 0
    let sumLng = 0
    let minLat = 90
    let maxLat = -90
    let minLng = 180
    let maxLng = -180
    let totalRevenue = 0
    let totalBookings = 0
    let totalOrders = 0
    let containsSelected = false

    for (const pt of items) {
      sumLat += pt.avgLat
      sumLng += pt.avgLng
      if (pt.avgLat < minLat) minLat = pt.avgLat
      if (pt.avgLat > maxLat) maxLat = pt.avgLat
      if (pt.avgLng < minLng) minLng = pt.avgLng
      if (pt.avgLng > maxLng) maxLng = pt.avgLng
      totalRevenue += pt.revenueNum
      totalBookings += pt.bookingCount
      totalOrders += pt.orderCount
      if (selectedLower && pt.district.toLowerCase() === selectedLower) {
        containsSelected = true
      }
    }

    nodes.push({
      kind: 'cluster',
      id: `cluster-${key}`,
      lat: sumLat / items.length,
      lng: sumLng / items.length,
      items,
      totalRevenue,
      totalBookings,
      totalOrders,
      bounds: { swLat: minLat, swLng: minLng, neLat: maxLat, neLng: maxLng },
      containsSelected,
    })
  }

  return nodes
}

function createClusterIcon(
  count: number,
  tier: RevenueTier,
  containsSelected: boolean,
): L.DivIcon {
  const size = count >= 15 ? 44 : count >= 6 ? 38 : 32
  const borderColor = containsSelected ? SELECTED_RING_COLOR : tier.border
  const borderWidth = containsSelected ? 3 : 2
  const halo = containsSelected ? SELECTED_HALO : tier.halo
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:9999px;background:${tier.fill};color:${tier.text};border:${borderWidth}px solid ${borderColor};box-shadow:0 0 0 4px ${halo},0 2px 8px rgba(15,23,42,0.28);font-family:var(--font-mono,monospace);font-weight:700;font-size:12px;line-height:1;cursor:pointer;">${count}</div>`,
  })
}

function createDistrictDotIcon(tier: RevenueTier, isSelected: boolean): L.DivIcon {
  const size = isSelected ? Math.max(22, tier.dotSize + 4) : tier.dotSize
  const borderColor = isSelected ? SELECTED_RING_COLOR : tier.border
  const borderWidth = isSelected ? 3 : 2
  const halo = isSelected ? SELECTED_HALO : tier.halo
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${tier.fill};border:${borderWidth}px solid ${borderColor};box-shadow:0 0 0 3px ${halo},0 1px 5px rgba(15,23,42,0.26);cursor:pointer;"></div>`,
  })
}

interface DistrictDensityMapProps {
  districts: DistrictDensityItem[]
  selectedDistrict?: string
  onSelectDistrict?: (district: string) => void
}

export function DistrictDensityMap({
  districts,
  selectedDistrict,
  onSelectDistrict,
}: DistrictDensityMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)
  const onSelectRef = useRef(onSelectDistrict)
  const [currentZoom, setCurrentZoom] = useState<number>(VIETNAM_DEFAULT_CENTER.zoom)

  useEffect(() => {
    onSelectRef.current = onSelectDistrict
  }, [onSelectDistrict])

  const geoPoints = useMemo<GeoDistrictPoint[]>(
    () =>
      districts
        .filter(
          (d): d is DistrictDensityItem & { avgLat: number; avgLng: number } =>
            typeof d.avgLat === 'number' &&
            Number.isFinite(d.avgLat) &&
            typeof d.avgLng === 'number' &&
            Number.isFinite(d.avgLng),
        )
        .map((d) => ({
          ...d,
          revenueNum: Number(d.totalRevenue || 0),
        })),
    [districts],
  )

  const geoPointsRef = useRef<GeoDistrictPoint[]>(geoPoints)
  useEffect(() => {
    geoPointsRef.current = geoPoints
  }, [geoPoints])

  const pointsSignature = useMemo(
    () =>
      geoPoints
        .map((p) => `${p.district}:${p.avgLat.toFixed(4)}:${p.avgLng.toFixed(4)}`)
        .sort()
        .join('|'),
    [geoPoints],
  )

  const fitAllPoints = useCallback((points: GeoDistrictPoint[]) => {
    const map = mapRef.current
    if (!map) return
    if (points.length === 0) {
      map.setView(
        [VIETNAM_DEFAULT_CENTER.lat, VIETNAM_DEFAULT_CENTER.lng],
        VIETNAM_DEFAULT_CENTER.zoom,
        { animate: false },
      )
      setCurrentZoom(VIETNAM_DEFAULT_CENTER.zoom)
      return
    }
    if (points.length === 1) {
      map.setView([points[0].avgLat, points[0].avgLng], 13, { animate: false })
      setCurrentZoom(13)
      return
    }
    const bounds = L.latLngBounds(
      points.map((p) => [p.avgLat, p.avgLng] as [number, number]),
    )
    map.fitBounds(bounds.pad(0.18), { maxZoom: 12, animate: false })
    setCurrentZoom(map.getZoom())
  }, [])

  useEffect(() => {
    const el = containerRef.current
    if (!el || mapRef.current) return
    const map = L.map(el, {
      center: [VIETNAM_DEFAULT_CENTER.lat, VIETNAM_DEFAULT_CENTER.lng],
      zoom: VIETNAM_DEFAULT_CENTER.zoom,
      zoomControl: true,
    })
    L.tileLayer(MAP_TILE_URL, {
      attribution: MAP_TILE_ATTRIBUTION,
      maxZoom: 18,
    }).addTo(map)
    layerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    map.on('zoomend', () => {
      setCurrentZoom(map.getZoom())
    })

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => map.invalidateSize({ animate: false }))
        : null
    observer?.observe(el)

    return () => {
      observer?.disconnect()
      map.remove()
      mapRef.current = null
      layerRef.current = null
    }
  }, [])

  useEffect(() => {
    fitAllPoints(geoPointsRef.current)
  }, [pointsSignature, fitAllPoints])

  const nodes = useMemo(
    () => buildDensityNodes(geoPoints, currentZoom, selectedDistrict),
    [geoPoints, currentZoom, selectedDistrict],
  )

  useEffect(() => {
    const map = mapRef.current
    const layer = layerRef.current
    if (!map || !layer) return
    layer.clearLayers()

    for (const node of nodes) {
      if (node.kind === 'cluster') {
        const tier = getRevenueTier(node.totalRevenue)
        const topDistricts = [...node.items]
          .sort((a, b) => b.revenueNum - a.revenueNum)
          .slice(0, 3)
          .map((item) => escapeHtml(item.district))
          .join(', ')
        const moreCount = node.items.length - 3

        const marker = L.marker([node.lat, node.lng], {
          icon: createClusterIcon(node.items.length, tier, node.containsSelected),
          zIndexOffset: 200 + tier.id * 20,
        })

        marker.bindTooltip(
          [
            `<div style="font-size:12px;font-weight:700;color:#0F172A">Cụm ${node.items.length} khu vực</div>`,
            `<div style="font-size:11px;color:#334155">Tổng doanh thu: <strong style="color:#047857">${formatVnd(node.totalRevenue)}</strong></div>`,
            `<div style="font-size:11px;color:#475569">Mức mật độ: <strong>${tier.label}</strong></div>`,
            `<div style="font-size:11px;color:#475569">${node.totalBookings} đặt sân · ${node.totalOrders} đơn hàng</div>`,
            `<div style="font-size:11px;color:#64748B;margin-top:2px">Gồm: ${topDistricts}${moreCount > 0 ? ` và +${moreCount} khu vực` : ''}</div>`,
            `<div style="font-size:10px;color:#047857;font-weight:700;margin-top:3px">Bấm để phóng to tách từng khu vực</div>`,
          ].join(''),
          { direction: 'top', offset: [0, -18] },
        )

        marker.on('click', () => {
          const nextZoom = Math.min(Math.max(map.getZoom() + 3, 10), 14)
          const sameCoords =
            node.bounds.swLat === node.bounds.neLat &&
            node.bounds.swLng === node.bounds.neLng
          if (sameCoords) {
            map.setView([node.lat, node.lng], Math.max(nextZoom, 13), { animate: false })
          } else {
            const bounds = L.latLngBounds(
              [node.bounds.swLat, node.bounds.swLng],
              [node.bounds.neLat, node.bounds.neLng],
            )
            map.fitBounds(bounds.pad(0.28), { maxZoom: nextZoom, animate: false })
          }
        })

        marker.addTo(layer)
      } else {
        const tier = getRevenueTier(node.item.revenueNum)
        const marker = L.marker([node.lat, node.lng], {
          icon: createDistrictDotIcon(tier, node.isSelected),
          zIndexOffset: node.isSelected ? 500 : tier.id * 20,
        })

        marker.bindTooltip(
          [
            `<div style="font-size:12px;font-weight:700;color:#0F172A">${escapeHtml(node.item.district)}</div>`,
            `<div style="font-size:11px;color:#334155">Tổng doanh thu: <strong style="color:#047857">${formatVnd(node.item.totalRevenue)}</strong></div>`,
            `<div style="font-size:11px;color:#475569">Mức mật độ: <strong>${tier.label}</strong></div>`,
            `<div style="font-size:11px;color:#475569">Đặt sân (${node.item.bookingCount}): ${formatVnd(node.item.courtRevenue)}</div>`,
            `<div style="font-size:11px;color:#475569">Đơn hàng (${node.item.orderCount}): ${formatVnd(node.item.orderRevenue)}</div>`,
            `<div style="font-size:10px;color:#64748B;margin-top:2px">Bấm để lọc chéo toàn Dashboard</div>`,
          ].join(''),
          { direction: 'top', offset: [0, -Math.round(tier.dotSize / 2) - 4] },
        )

        marker.on('click', () => {
          onSelectRef.current?.(node.item.district)
        })

        marker.addTo(layer)
      }
    }
  }, [nodes])

  return (
    <div className="flex flex-col gap-3">
      <div className="relative h-[600px] w-full overflow-hidden rounded-lg bg-surface-muted sm:h-[864px] [&_.leaflet-tile-pane]:brightness-[1.03] [&_.leaflet-tile-pane]:contrast-[0.98] [&_.leaflet-tile-pane]:saturate-[0.78]">
        <div ref={containerRef} className="h-full w-full" />
        {geoPoints.length > 1 ? (
          <button
            type="button"
            onClick={() => fitAllPoints(geoPoints)}
            className="absolute top-2.5 right-2.5 z-[400] inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-md border border-surface-muted bg-surface/95 px-3 text-micro font-bold text-primary shadow-sm hover:bg-surface-subtle"
          >
            <Maximize2 className="h-3.5 w-3.5 text-booking" strokeWidth={1.75} />
            <span>Toàn quốc</span>
          </button>
        ) : null}
        {geoPoints.length === 0 ? (
          <div className="absolute inset-0 z-[401] flex items-center justify-center bg-surface-subtle/95 p-4 text-center text-micro text-secondary">
            Không có tọa độ khu vực nào trong kỳ lọc hiện tại.
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-4 rounded-lg bg-surface-subtle p-4 text-micro">
        <div className="flex flex-wrap items-center justify-between gap-2 text-secondary">
          <span>
            Màu sắc thể hiện mức doanh thu (xanh lá → vàng → cam → đỏ) · Bấm vòng tròn có số để phóng to tách khu vực (
            <strong className="font-bold text-primary tabular-nums">{geoPoints.length}</strong> khu vực)
          </span>
          <span className="inline-flex items-center gap-1.5 text-label font-bold text-primary">
            <span
              className="inline-block h-3.5 w-3.5 rounded-full border-2"
              style={{ borderColor: SELECTED_RING_COLOR, background: '#FFFFFF' }}
            />
            Đang lọc chéo
          </span>
        </div>

        <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-5">
          {REVENUE_TIERS.map((tier) => (
            <div
              key={tier.id}
              className="flex flex-col items-center gap-2 text-center"
            >
              <span
                className="inline-block h-5 w-5 shrink-0 rounded-full shadow-xs"
                style={{
                  backgroundColor: tier.fill,
                  border: `1.5px solid ${tier.border === '#FFFFFF' ? '#CBD5E1' : tier.border}`,
                }}
              />
              <span className="text-label font-bold leading-snug text-primary tabular-nums">
                {tier.shortLabel}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
