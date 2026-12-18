'use client'

import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Search } from 'lucide-react'
import { Button } from '@/components/ui'
import { MAP_TILE_ATTRIBUTION, MAP_TILE_URL, VIETNAM_DEFAULT_CENTER } from '@/lib/geo'
import type { VenueSummaryItem } from '@/types/booking'

interface VenueMapProps {
  venues: VenueSummaryItem[]
  selectedVenueId: number | null
  onSelectVenue: (venueId: number) => void
  userCoords?: { lat: number; lng: number } | null
  radiusMeters?: number
  centerOverride?: { lat: number; lng: number; zoom?: number } | null
  onSearchArea?: (center: { lat: number; lng: number }) => void
}

function createPinIcon(isSelected: boolean) {
  const size = isSelected ? 22 : 16
  const bg = isSelected ? '#065F46' : '#047857'
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
    html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${bg};border:2px solid #FFFFFF;box-shadow:0 2px 6px rgba(15,23,42,0.35);"></span>`,
  })
}

export function VenueMap({
  venues,
  selectedVenueId,
  onSelectVenue,
  userCoords,
  radiusMeters = 5000,
  centerOverride,
  onSearchArea,
}: VenueMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markersLayerRef = useRef<L.LayerGroup | null>(null)
  const markersByIdRef = useRef<Map<number, L.Marker>>(new Map())
  const userLayerRef = useRef<L.LayerGroup | null>(null)
  const onSelectVenueRef = useRef(onSelectVenue)
  const programMoveRef = useRef(false)
  const initialViewRef = useRef({
    lat: centerOverride?.lat ?? userCoords?.lat ?? VIETNAM_DEFAULT_CENTER.lat,
    lng: centerOverride?.lng ?? userCoords?.lng ?? VIETNAM_DEFAULT_CENTER.lng,
    zoom: centerOverride?.zoom ?? (userCoords ? 13 : VIETNAM_DEFAULT_CENTER.zoom),
  })
  const [showSearchArea, setShowSearchArea] = useState(false)

  useEffect(() => {
    onSelectVenueRef.current = onSelectVenue
  }, [onSelectVenue])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const { lat: initialLat, lng: initialLng, zoom: initialZoom } = initialViewRef.current

    const map = L.map(containerRef.current, {
      center: [initialLat, initialLng],
      zoom: initialZoom,
      zoomControl: true,
    })

    L.tileLayer(MAP_TILE_URL, {
      attribution: MAP_TILE_ATTRIBUTION,
      maxZoom: 19,
    }).addTo(map)

    markersLayerRef.current = L.layerGroup().addTo(map)
    userLayerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    map.on('moveend', () => {
      if (programMoveRef.current) {
        programMoveRef.current = false
        return
      }
      setShowSearchArea(true)
    })

    const markersMap = markersByIdRef.current

    return () => {
      map.remove()
      mapRef.current = null
      markersLayerRef.current = null
      userLayerRef.current = null
      markersMap.clear()
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const layer = markersLayerRef.current
    if (!map || !layer) return

    layer.clearLayers()
    markersByIdRef.current.clear()

    venues.forEach((venue) => {
      const lat = Number(venue.latitude)
      const lng = Number(venue.longitude)
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return

      const isSelected = venue.id === selectedVenueId
      const marker = L.marker([lat, lng], {
        icon: createPinIcon(isSelected),
      })

      marker.bindPopup(
        `<div style="min-width:180px;font-family:inherit;">
          <p style="margin:0 0 4px 0;font-weight:700;font-size:14px;color:#0F172A;">${venue.name}</p>
          <p style="margin:0 0 8px 0;font-size:12px;color:#475569;">${venue.district}, ${venue.province}</p>
          <a href="/san/${venue.slug}" style="display:inline-block;padding:6px 10px;border-radius:6px;background:#047857;color:#FFFFFF;font-size:12px;font-weight:700;text-decoration:none;">Xem lịch & Đặt sân</a>
        </div>`,
      )

      marker.on('click', () => {
        onSelectVenueRef.current(venue.id)
      })

      marker.addTo(layer)
      markersByIdRef.current.set(venue.id, marker)
    })
  }, [venues, selectedVenueId])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !selectedVenueId) return

    const targetVenue = venues.find((v) => v.id === selectedVenueId)
    if (!targetVenue) return

    const lat = Number(targetVenue.latitude)
    const lng = Number(targetVenue.longitude)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return

    programMoveRef.current = true
    map.setView([lat, lng], Math.max(map.getZoom(), 14), { animate: false })
    const marker = markersByIdRef.current.get(selectedVenueId)
    marker?.openPopup()
  }, [selectedVenueId, venues])

  useEffect(() => {
    const map = mapRef.current
    const userLayer = userLayerRef.current
    if (!map || !userLayer) return

    userLayer.clearLayers()

    if (userCoords) {
      L.circle([userCoords.lat, userCoords.lng], {
        radius: Math.min(radiusMeters, 30000),
        color: '#047857',
        fillColor: '#047857',
        fillOpacity: 0.08,
        weight: 1.5,
      }).addTo(userLayer)

      L.circleMarker([userCoords.lat, userCoords.lng], {
        radius: 7,
        color: '#FFFFFF',
        weight: 2,
        fillColor: '#0F172A',
        fillOpacity: 1,
      })
        .bindTooltip('Vị trí của bạn')
        .addTo(userLayer)

      programMoveRef.current = true
      map.setView([userCoords.lat, userCoords.lng], 13, { animate: false })
    }
  }, [userCoords, radiusMeters])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !centerOverride || userCoords) return
    programMoveRef.current = true
    map.setView([centerOverride.lat, centerOverride.lng], centerOverride.zoom ?? 12, {
      animate: false,
    })
  }, [centerOverride, userCoords])

  const handleSearchThisArea = () => {
    const map = mapRef.current
    if (!map || !onSearchArea) return
    const center = map.getCenter()
    setShowSearchArea(false)
    onSearchArea({ lat: center.lat, lng: center.lng })
  }

  return (
    <div className="relative h-[520px] w-full overflow-hidden rounded-lg bg-surface-muted">
      <div ref={containerRef} className="h-full w-full" />
      {showSearchArea && onSearchArea ? (
        <div className="absolute top-3 left-1/2 z-[400] -translate-x-1/2">
          <Button
            variant="booking"
            onClick={handleSearchThisArea}
            leftIcon={<Search className="h-4 w-4" strokeWidth={1.75} />}
          >
            Tìm trong khu vực này
          </Button>
        </div>
      ) : null}
    </div>
  )
}
