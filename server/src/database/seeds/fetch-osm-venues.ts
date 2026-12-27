import fs from 'node:fs/promises'
import path from 'node:path'
import {
  resolveVietnamProvince,
  VIETNAM_PROVINCES,
} from '@/common/constants/districts'

export interface OsmVenueRecord {
  osmId: string
  name: string
  sportType:
    | 'FOOTBALL'
    | 'BADMINTON'
    | 'PICKLEBALL'
    | 'TENNIS'
    | 'BASKETBALL'
    | 'VOLLEYBALL'
  province: string
  district: string
  fullAddress: string
  latitude: number
  longitude: number
  surfaceType: string
  isIndoor: boolean
  amenities: string[]
  source: 'OpenStreetMap (ODbL)'
}

interface NominatimItem {
  osm_type?: string
  osm_id?: number
  lat: string
  lon: string
  name?: string
  display_name: string
  class?: string
  type?: string
  address?: {
    road?: string
    suburb?: string
    quarter?: string
    city_district?: string
    district?: string
    county?: string
    town?: string
    city?: string
    state?: string
  }
}

const SEARCH_JOBS: Array<{
  keyword: string
  province: string
  sportType: OsmVenueRecord['sportType']
}> = [
  { keyword: 'sân bóng đá', province: 'TP. Hồ Chí Minh', sportType: 'FOOTBALL' },
  { keyword: 'sân bóng đá', province: 'TP. Hà Nội', sportType: 'FOOTBALL' },
  { keyword: 'sân bóng đá', province: 'TP. Đà Nẵng', sportType: 'FOOTBALL' },
  { keyword: 'sân bóng đá', province: 'TP. Hải Phòng', sportType: 'FOOTBALL' },
  { keyword: 'sân bóng đá', province: 'TP. Cần Thơ', sportType: 'FOOTBALL' },
  { keyword: 'sân bóng đá Bình Dương', province: 'TP. Hồ Chí Minh', sportType: 'FOOTBALL' },
  { keyword: 'sân bóng đá', province: 'Đồng Nai', sportType: 'FOOTBALL' },
  { keyword: 'sân bóng đá', province: 'Khánh Hòa', sportType: 'FOOTBALL' },
  { keyword: 'sân bóng đá', province: 'TP. Huế', sportType: 'FOOTBALL' },
  { keyword: 'sân bóng đá', province: 'Nghệ An', sportType: 'FOOTBALL' },
  { keyword: 'sân cầu lông', province: 'TP. Hồ Chí Minh', sportType: 'BADMINTON' },
  { keyword: 'sân cầu lông', province: 'TP. Hà Nội', sportType: 'BADMINTON' },
  { keyword: 'sân cầu lông', province: 'TP. Đà Nẵng', sportType: 'BADMINTON' },
  { keyword: 'sân cầu lông', province: 'TP. Cần Thơ', sportType: 'BADMINTON' },
  { keyword: 'sân tennis', province: 'TP. Hồ Chí Minh', sportType: 'TENNIS' },
  { keyword: 'sân tennis', province: 'TP. Hà Nội', sportType: 'TENNIS' },
  { keyword: 'sân tennis', province: 'TP. Đà Nẵng', sportType: 'TENNIS' },
  { keyword: 'pickleball', province: 'TP. Hồ Chí Minh', sportType: 'PICKLEBALL' },
  { keyword: 'pickleball', province: 'TP. Hà Nội', sportType: 'PICKLEBALL' },
  { keyword: 'sân bóng rổ', province: 'TP. Hồ Chí Minh', sportType: 'BASKETBALL' },
  { keyword: 'sân bóng rổ', province: 'TP. Hà Nội', sportType: 'BASKETBALL' },
  { keyword: 'sân bóng chuyền', province: 'TP. Hồ Chí Minh', sportType: 'VOLLEYBALL' },
  { keyword: 'sân bóng chuyền', province: 'TP. Hà Nội', sportType: 'VOLLEYBALL' },
]

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2)
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function resolveProvince(
  lat: number,
  lng: number,
  fallbackProvince: string,
  displayName?: string,
): string {
  if (displayName) {
    const lowerAddr = displayName.toLowerCase()
    for (const p of VIETNAM_PROVINCES) {
      const bare = p.name.replace(/^TP\.\s*/i, '').toLowerCase()
      if (lowerAddr.includes(p.name.toLowerCase()) || lowerAddr.includes(`thành phố ${bare}`) || lowerAddr.includes(`tỉnh ${bare}`)) {
        return p.name
      }
    }
  }
  const canonicalFallback =
    resolveVietnamProvince(fallbackProvince) ?? fallbackProvince
  const matched = VIETNAM_PROVINCES.find((p) => p.name === canonicalFallback)
  if (matched && haversineKm(lat, lng, matched.lat, matched.lng) <= 80) {
    return matched.name
  }
  let best = VIETNAM_PROVINCES[0]
  let bestDist = Infinity
  for (const p of VIETNAM_PROVINCES) {
    const dist = haversineKm(lat, lng, p.lat, p.lng)
    if (dist < bestDist) {
      bestDist = dist
      best = p
    }
  }
  return best.name
}

function titleCaseVi(str: string): string {
  return str
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ')
}

function normalizeVenueName(rawName: string, district: string): string {
  const trimmed = rawName.trim()
  const lower = trimmed.toLowerCase()
  const genericNames = new Set([
    'sân bóng đá',
    'sân bóng đá mini',
    'sân cầu lông',
    'sân tennis',
    'sân bóng rổ',
    'sân bóng chuyền',
  ])
  if (genericNames.has(lower)) {
    return `${titleCaseVi(trimmed)} - ${district}`
  }
  return trimmed === lower ? titleCaseVi(trimmed) : trimmed
}

function inferSurface(sportType: OsmVenueRecord['sportType']): string {
  if (sportType === 'FOOTBALL') return 'Cỏ nhân tạo'
  if (sportType === 'BADMINTON') return 'Thảm PVC'
  if (sportType === 'BASKETBALL') return 'Sân Acrylic'
  if (sportType === 'TENNIS') return 'Sân cứng Acrylic'
  return 'Sân tiêu chuẩn'
}

async function queryNominatim(keyword: string, province: string): Promise<NominatimItem[]> {
  const cleanProvince = province.replace(/^TP\.\s*/i, '')
  const q = `${keyword}, ${cleanProvince}, Việt Nam`
  const url = new URL('https://nominatim.openstreetmap.org/search')
  url.searchParams.set('q', q)
  url.searchParams.set('format', 'json')
  url.searchParams.set('limit', '40')
  url.searchParams.set('addressdetails', '1')
  url.searchParams.set('countrycodes', 'vn')
  url.searchParams.set('accept-language', 'vi')

  const response = await fetch(url.toString(), {
    headers: {
      'User-Agent': 'DatSanVN-OSM-Importer/1.0 (https://datsanvn.vn)',
    },
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} for "${q}"`)
  }
  return (await response.json()) as NominatimItem[]
}

async function main() {
  console.log('Fetching real sports venues in Vietnam from OpenStreetMap Nominatim...')
  const dedup = new Map<string, OsmVenueRecord>()

  for (const job of SEARCH_JOBS) {
    try {
      const items = await queryNominatim(job.keyword, job.province)
      let added = 0
      for (const item of items) {
        const lat = Number(item.lat)
        const lng = Number(item.lon)
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
        if (lat < 8 || lat > 24 || lng < 102 || lng > 110) continue

        const rawName = (item.name || item.display_name.split(',')[0] || '').trim()
        if (rawName.length < 4) continue

        const resolvedProvince = resolveProvince(
          lat,
          lng,
          job.province,
          item.display_name,
        )
        const addr = item.address
        const district = (
          addr?.city_district ||
          addr?.district ||
          addr?.county ||
          addr?.suburb ||
          addr?.town ||
          'Khu vực trung tâm'
        )
          .trim()
          .slice(0, 100)

        const normalizedName = normalizeVenueName(rawName, district)
        const key = `${normalizedName.toLowerCase()}:${lat.toFixed(3)}:${lng.toFixed(3)}`
        if (dedup.has(key)) continue

        dedup.set(key, {
          osmId: `${item.osm_type ?? 'node'}/${item.osm_id ?? Math.round(lat * 1e5)}`,
          name: normalizedName.slice(0, 180),
          sportType: job.sportType,
          province: resolvedProvince,
          district,
          fullAddress: item.display_name.slice(0, 300),
          latitude: Number(lat.toFixed(7)),
          longitude: Number(lng.toFixed(7)),
          surfaceType: inferSurface(job.sportType),
          isIndoor: job.sportType === 'BADMINTON' || job.sportType === 'BASKETBALL',
          amenities: ['Gửi xe', 'Đèn LED', 'Nước uống'],
          source: 'OpenStreetMap (ODbL)',
        })
        added += 1
      }
      console.log(`  - ${job.keyword} (${job.province}): +${added} venues`)
    } catch (err) {
      console.warn(`  - ${job.keyword} (${job.province}) failed:`, err)
    }
    await sleep(1_100)
  }

  const records = Array.from(dedup.values())
  const outPath = path.resolve(
    process.cwd(),
    'src/database/seeds/data/osm-venues-vn.json',
  )
  await fs.mkdir(path.dirname(outPath), { recursive: true })
  await fs.writeFile(outPath, JSON.stringify(records, null, 2), 'utf8')
  console.log(`Saved ${records.length} real OSM venues to ${outPath}`)
}

main().catch((err) => {
  console.error('Failed to fetch OSM venues:', err)
  process.exitCode = 1
})
