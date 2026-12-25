'use client'

import { useEffect, useMemo, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  MAP_TILE_ATTRIBUTION,
  MAP_TILE_URL,
  VIETNAM_DEFAULT_CENTER,
} from '@/lib/geo'
import { formatVnd } from '@/lib/format'
import type { DistrictDensityItem } from '@/types/analytics'

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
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

  useEffect(() => {
    onSelectRef.current = onSelectDistrict
  }, [onSelectDistrict])

  const geoPoints = useMemo(
    () =>
      districts.filter(
        (d): d is DistrictDensityItem & { avgLat: number; avgLng: number } =>
          typeof d.avgLat === 'number' &&
          Number.isFinite(d.avgLat) &&
          typeof d.avgLng === 'number' &&
          Number.isFinite(d.avgLng),
      ),
    [districts],
  )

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
    const map = mapRef.current
    const layer = layerRef.current
    if (!map || !layer) return

    layer.clearLayers()
    if (geoPoints.length === 0) {
      map.setView(
        [VIETNAM_DEFAULT_CENTER.lat, VIETNAM_DEFAULT_CENTER.lng],
        VIETNAM_DEFAULT_CENTER.zoom,
        { animate: false },
      )
      return
    }

    const maxRevenue = Math.max(
      1,
      ...geoPoints.map((d) => Number(d.totalRevenue || 0)),
    )
    const boundsPoints: Array<[number, number]> = []

    for (const item of geoPoints) {
      const revenue = Number(item.totalRevenue || 0)
      const isSelected = Boolean(
        selectedDistrict &&
          selectedDistrict.toLowerCase() === item.district.toLowerCase(),
      )
      const radius = Math.max(
        8,
        Math.min(28, Math.round(8 + Math.sqrt(revenue / maxRevenue) * 20)),
      )
      const color = isSelected ? '#C2410C' : '#047857'

      const circle = L.circleMarker([item.avgLat, item.avgLng], {
        radius,
        color: '#FFFFFF',
        weight: isSelected ? 3 : 1.5,
        fillColor: color,
        fillOpacity: isSelected ? 0.9 : 0.72,
      })

      circle.bindTooltip(
        [
          `<div style="font-size:12px;font-weight:700;color:#0F172A">${escapeHtml(item.district)}</div>`,
          `<div style="font-size:11px;color:#334155">Tổng doanh thu: <strong style="color:#047857">${formatVnd(item.totalRevenue)}</strong></div>`,
          `<div style="font-size:11px;color:#475569">Đặt sân (${item.bookingCount}): ${formatVnd(item.courtRevenue)}</div>`,
          `<div style="font-size:11px;color:#475569">Đơn hàng (${item.orderCount}): ${formatVnd(item.orderRevenue)}</div>`,
          `<div style="font-size:10px;color:#64748B;margin-top:2px">Bấm để lọc chéo toàn Dashboard</div>`,
        ].join(''),
        { direction: 'top', offset: [0, -radius] },
      )

      circle.on('click', () => {
        onSelectRef.current?.(item.district)
      })
      circle.addTo(layer)
      boundsPoints.push([item.avgLat, item.avgLng])
    }

    if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 12, { animate: false })
    } else {
      map.fitBounds(L.latLngBounds(boundsPoints).pad(0.2), {
        maxZoom: 12,
        animate: false,
      })
    }
  }, [geoPoints, selectedDistrict])

  if (geoPoints.length === 0) {
    return (
      <div className="flex h-72 items-center justify-center rounded-lg bg-surface-subtle p-4 text-center text-micro text-secondary">
        Không có tọa độ khu vực nào trong kỳ lọc hiện tại.
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="h-72 w-full overflow-hidden rounded-lg bg-surface-muted">
        <div ref={containerRef} className="h-full w-full" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-micro text-secondary">
        <span>
          Kích thước vòng tròn tỷ lệ với tổng doanh thu · Hiển thị{' '}
          <strong className="font-mono text-primary">{geoPoints.length}</strong> khu vực
        </span>
        <span className="inline-flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-booking" />
            Bình thường
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-shop" />
            Đang lọc
          </span>
        </span>
      </div>
    </div>
  )
}
