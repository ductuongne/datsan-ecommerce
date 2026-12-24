'use client'

import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MAP_TILE_ATTRIBUTION, MAP_TILE_URL, VIETNAM_DEFAULT_CENTER } from '@/lib/geo'
import type { MapClusterNode, MapVenueClusterItemNode } from '@/types/booking'

export interface MapViewportPayload {
  zoom: number
  bounds: {
    swLat: number
    swLng: number
    neLat: number
    neLng: number
  }
}

interface VenueMapProps {
  nodes: Array<MapClusterNode | MapVenueClusterItemNode>
  selectedVenueId: number | null
  onSelectVenue: (venueId: number) => void
  onViewportCommit?: (viewport: MapViewportPayload) => void
  onZoomChange?: (zoom: number) => void
  onDirtyChange?: (dirty: boolean) => void
  commitRequestId?: number
  userCoords?: { lat: number; lng: number } | null
  radiusMeters?: number | null
  centerOverride?: {
    lat: number
    lng: number
    zoom?: number
    key?: number
    commitViewport?: boolean
  } | null
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function formatShortPrice(minPricePerHour: string | null): string {
  if (!minPricePerHour) return 'Xem sân'
  const val = Number(minPricePerHour)
  if (!Number.isFinite(val) || val <= 0) return 'Xem sân'
  if (val >= 1_000_000) {
    const m = val / 1_000_000
    return `${Number.isInteger(m) ? m : m.toFixed(1)}tr`
  }
  return `${Math.round(val / 1000)}k`
}

function createClusterIcon(count: number) {
  const size = count >= 100 ? 40 : count >= 20 ? 34 : 30
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:9999px;background:#047857;color:#FFFFFF;border:2px solid #FFFFFF;box-shadow:0 0 0 3px rgba(4,120,87,0.20),0 2px 8px rgba(15,23,42,0.26);font-family:var(--font-mono,monospace);font-weight:700;font-size:12px;line-height:1;cursor:pointer;">${count}</div>`,
  })
}

function createVenuePinIcon(isSelected: boolean, minPricePerHour: string | null) {
  const label = formatShortPrice(minPricePerHour)
  const bg = isSelected ? '#047857' : '#FFFFFF'
  const color = isSelected ? '#FFFFFF' : '#0F172A'
  const border = isSelected ? '#FFFFFF' : '#047857'
  const iconFill = isSelected ? '#FFFFFF' : '#047857'
  const shadow = isSelected
    ? '0 0 0 3px rgba(4,120,87,0.28),0 2px 8px rgba(15,23,42,0.32)'
    : '0 2px 6px rgba(15,23,42,0.22)'
  const pinSvg = `<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="${iconFill}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`

  return L.divIcon({
    className: '',
    iconSize: [52, 20],
    iconAnchor: [26, 10],
    popupAnchor: [0, -12],
    html: `<div style="display:inline-flex;align-items:center;justify-content:center;gap:2.5px;height:20px;padding:0 6px;border-radius:9999px;background:${bg};color:${color};border:1.5px solid ${border};box-shadow:${shadow};font-family:var(--font-mono,monospace);font-weight:700;font-size:10px;line-height:1;white-space:nowrap;cursor:pointer;">${pinSvg}<span>${label}</span></div>`,
  })
}

export function VenueMap({
  nodes,
  selectedVenueId,
  onSelectVenue,
  onViewportCommit,
  onZoomChange,
  onDirtyChange,
  commitRequestId = 0,
  userCoords,
  radiusMeters,
  centerOverride,
}: VenueMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markersLayerRef = useRef<L.LayerGroup | null>(null)
  const userLayerRef = useRef<L.LayerGroup | null>(null)
  const onSelectVenueRef = useRef(onSelectVenue)
  const onViewportCommitRef = useRef(onViewportCommit)
  const onZoomChangeRef = useRef(onZoomChange)
  const onDirtyChangeRef = useRef(onDirtyChange)
  const programMoveRef = useRef(false)
  const programCommitRef = useRef(false)
  const initialViewRef = useRef({
    lat: centerOverride?.lat ?? VIETNAM_DEFAULT_CENTER.lat,
    lng: centerOverride?.lng ?? VIETNAM_DEFAULT_CENTER.lng,
    zoom: centerOverride?.zoom ?? VIETNAM_DEFAULT_CENTER.zoom,
  })

  useEffect(() => {
    onSelectVenueRef.current = onSelectVenue
  }, [onSelectVenue])

  useEffect(() => {
    onViewportCommitRef.current = onViewportCommit
  }, [onViewportCommit])

  useEffect(() => {
    onZoomChangeRef.current = onZoomChange
  }, [onZoomChange])

  useEffect(() => {
    onDirtyChangeRef.current = onDirtyChange
  }, [onDirtyChange])

  useEffect(() => {
    const el = containerRef.current
    if (!el || mapRef.current) return

    const { lat: initialLat, lng: initialLng, zoom: initialZoom } = initialViewRef.current

    const map = L.map(el, {
      center: [initialLat, initialLng],
      zoom: initialZoom,
      zoomControl: false,
    })

    L.control.zoom({ position: 'bottomright' }).addTo(map)

    L.tileLayer(MAP_TILE_URL, {
      attribution: MAP_TILE_ATTRIBUTION,
      maxZoom: 19,
    }).addTo(map)

    markersLayerRef.current = L.layerGroup().addTo(map)
    userLayerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    map.on('zoomend', () => {
      onZoomChangeRef.current?.(map.getZoom())
    })

    map.on('moveend', () => {
      if (programMoveRef.current) {
        programMoveRef.current = false
        const shouldCommit = programCommitRef.current
        programCommitRef.current = false
        onDirtyChangeRef.current?.(false)
        if (shouldCommit) {
          const b = map.getBounds()
          onViewportCommitRef.current?.({
            zoom: map.getZoom(),
            bounds: {
              swLat: b.getSouthWest().lat,
              swLng: b.getSouthWest().lng,
              neLat: b.getNorthEast().lat,
              neLng: b.getNorthEast().lng,
            },
          })
        }
        return
      }
      onDirtyChangeRef.current?.(true)
    })

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.invalidateSize({ animate: false })
          })
        : null
    resizeObserver?.observe(el)

    return () => {
      resizeObserver?.disconnect()
      map.remove()
      mapRef.current = null
      markersLayerRef.current = null
      userLayerRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !centerOverride) return
    programMoveRef.current = true
    programCommitRef.current = Boolean(centerOverride.commitViewport)
    map.setView([centerOverride.lat, centerOverride.lng], centerOverride.zoom ?? 13, {
      animate: false,
    })
    onDirtyChangeRef.current?.(false)
  }, [centerOverride])

  useEffect(() => {
    if (commitRequestId === 0) return
    const map = mapRef.current
    if (!map) return
    const b = map.getBounds()
    onDirtyChangeRef.current?.(false)
    onViewportCommitRef.current?.({
      zoom: map.getZoom(),
      bounds: {
        swLat: b.getSouthWest().lat,
        swLng: b.getSouthWest().lng,
        neLat: b.getNorthEast().lat,
        neLng: b.getNorthEast().lng,
      },
    })
  }, [commitRequestId])

  useEffect(() => {
    const layer = markersLayerRef.current
    const map = mapRef.current
    if (!layer || !map) return

    layer.clearLayers()

    for (const node of nodes) {
      if (node.kind === 'cluster') {
        const marker = L.marker([node.lat, node.lng], {
          icon: createClusterIcon(node.count),
        })
        marker.bindTooltip(
          `<div style="font-size:12px;font-weight:700;">${node.count} cụm sân (${node.totalCourts} sân con)</div><div style="font-size:11px;color:#475569;">Bấm để phóng to khu vực</div>`,
          { direction: 'top', offset: [0, -16] },
        )
        marker.on('click', () => {
          programMoveRef.current = true
          programCommitRef.current = true
          const bounds = L.latLngBounds(
            [node.bounds.swLat, node.bounds.swLng],
            [node.bounds.neLat, node.bounds.neLng],
          )
          const nextZoom = Math.min(Math.max(map.getZoom() + 3, 10), 15)
          if (
            node.bounds.swLat === node.bounds.neLat &&
            node.bounds.swLng === node.bounds.neLng
          ) {
            map.setView([node.lat, node.lng], nextZoom, { animate: false })
          } else {
            map.fitBounds(bounds.pad(0.25), { maxZoom: nextZoom, animate: false })
          }
        })
        marker.addTo(layer)
      } else {
        const isSelected = node.venueId === selectedVenueId
        const marker = L.marker([node.lat, node.lng], {
          icon: createVenuePinIcon(isSelected, node.minPricePerHour),
        })
        const priceLabel = node.minPricePerHour
          ? `${Number(node.minPricePerHour).toLocaleString('vi-VN')}đ/h`
          : 'Xem giá'
        marker.bindTooltip(
          `<div style="font-size:12px;font-weight:700;">${escapeHtml(node.name)}</div><div style="font-size:11px;color:#047857;font-weight:700;">1 cụm sân (${node.courtCount} sân con) &bull; ${priceLabel}</div>`,
          { direction: 'top', offset: [0, -14] },
        )
        marker.on('click', () => {
          onSelectVenueRef.current(node.venueId)
        })
        marker.addTo(layer)
      }
    }
  }, [nodes, selectedVenueId])

  useEffect(() => {
    const userLayer = userLayerRef.current
    if (!userLayer) return
    userLayer.clearLayers()

    if (!userCoords) return

    L.circleMarker([userCoords.lat, userCoords.lng], {
      radius: 8,
      color: '#FFFFFF',
      weight: 2.5,
      fillColor: '#0F172A',
      fillOpacity: 1,
    })
      .bindPopup('<strong>Vị trí của bạn</strong>')
      .addTo(userLayer)

    if (radiusMeters && radiusMeters > 0) {
      L.circle([userCoords.lat, userCoords.lng], {
        radius: radiusMeters,
        color: '#047857',
        weight: 1.5,
        fillColor: '#047857',
        fillOpacity: 0.08,
      }).addTo(userLayer)
    }
  }, [userCoords, radiusMeters])

  return (
    <div className="relative h-full w-full overflow-hidden bg-surface-muted [&_.leaflet-control-zoom]:mr-3 [&_.leaflet-control-zoom]:mb-20 sm:[&_.leaflet-control-zoom]:mr-4 sm:[&_.leaflet-control-zoom]:mb-[4.5rem] [&_.leaflet-tile-pane]:brightness-[1.03] [&_.leaflet-tile-pane]:contrast-[0.98] [&_.leaflet-tile-pane]:saturate-[0.78]">
      <div ref={containerRef} className="h-full w-full" />
    </div>
  )
}
