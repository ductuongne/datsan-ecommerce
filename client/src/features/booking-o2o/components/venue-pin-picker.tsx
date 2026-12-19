'use client'

import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MAP_TILE_ATTRIBUTION, MAP_TILE_URL } from '@/lib/geo'

interface VenuePinPickerProps {
  latitude: number
  longitude: number
  onChange: (coords: { lat: number; lng: number; addressHint?: string }) => void
}

function createPinIcon() {
  return L.divIcon({
    className: '',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    html: '<span style="display:block;width:22px;height:22px;border-radius:9999px;background:#047857;border:2px solid #FFFFFF;box-shadow:0 2px 6px rgba(15,23,42,0.35);"></span>',
  })
}

export function VenuePinPicker({ latitude, longitude, onChange }: VenuePinPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markerRef = useRef<L.Marker | null>(null)
  const onChangeRef = useRef(onChange)
  const debounceRef = useRef<number | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const initialCoordsRef = useRef({ lat: latitude, lng: longitude })

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const { lat, lng } = initialCoordsRef.current
    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: 14,
      zoomControl: true,
    })

    L.tileLayer(MAP_TILE_URL, {
      attribution: MAP_TILE_ATTRIBUTION,
      maxZoom: 19,
    }).addTo(map)

    const marker = L.marker([lat, lng], { icon: createPinIcon() }).addTo(map)
    markerRef.current = marker
    mapRef.current = map

    map.on('click', (event: L.LeafletMouseEvent) => {
      const nextLat = Math.round(event.latlng.lat * 1_000_000) / 1_000_000
      const nextLng = Math.round(event.latlng.lng * 1_000_000) / 1_000_000
      marker.setLatLng([nextLat, nextLng])
      onChangeRef.current({ lat: nextLat, lng: nextLng })

      abortRef.current?.abort()
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current)
      }
      debounceRef.current = window.setTimeout(() => {
        const controller = new AbortController()
        abortRef.current = controller
        void fetch(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${nextLat}&lon=${nextLng}`,
          { headers: { 'Accept-Language': 'vi' }, signal: controller.signal },
        )
          .then((res) => (res.ok ? res.json() : null))
          .then((data: { display_name?: string } | null) => {
            if (!controller.signal.aborted && data?.display_name) {
              onChangeRef.current({
                lat: nextLat,
                lng: nextLng,
                addressHint: data.display_name,
              })
            }
          })
          .catch(() => {
            // Non-blocking reverse geocoding
          })
      }, 800)
    })

    return () => {
      abortRef.current?.abort()
      if (debounceRef.current) window.clearTimeout(debounceRef.current)
      map.remove()
      mapRef.current = null
      markerRef.current = null
    }
  }, [])

  useEffect(() => {
    const marker = markerRef.current
    const map = mapRef.current
    if (!marker || !map) return
    marker.setLatLng([latitude, longitude])
    map.setView([latitude, longitude], map.getZoom(), { animate: false })
  }, [latitude, longitude])

  return (
    <div className="flex flex-col gap-1.5">
      <div ref={containerRef} className="h-60 w-full overflow-hidden rounded-lg bg-surface-muted" />
      <p className="text-micro text-secondary">
        Nhấp lên bản đồ để ghim tọa độ chính xác ({latitude}, {longitude}).
      </p>
    </div>
  )
}
