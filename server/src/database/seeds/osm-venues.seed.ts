import fs from 'node:fs/promises'
import path from 'node:path'
import {
  CourtStatus,
  Prisma,
  SportType,
  TimeSlotCategory,
  VenueStatus,
} from '@/generated/prisma/client'
import { resolveVietnamProvince } from '@/common/constants/districts'
import { toSlug } from '@/common/helpers'
import {
  buildImageUrl,
  normalizeSeedDistrict,
  runInBatches,
  timeOfDay,
  type SeedDbClient,
} from './helpers'
import type { SeedUsersResult } from './users.seed'
import type { OsmVenueRecord } from './fetch-osm-venues'

const SPORT_PRICING_CONFIG: Record<
  SportType,
  {
    offPeak: bigint
    standard: bigint
    peak: bigint
    courtPrefix: string
    imageFile: string
  }
> = {
  FOOTBALL: {
    offPeak: 220_000n,
    standard: 300_000n,
    peak: 420_000n,
    courtPrefix: 'Sân 5-7',
    imageFile: 'venue-football.png',
  },
  BADMINTON: {
    offPeak: 70_000n,
    standard: 90_000n,
    peak: 130_000n,
    courtPrefix: 'Sân Cầu Lông',
    imageFile: 'venue-badminton.png',
  },
  PICKLEBALL: {
    offPeak: 110_000n,
    standard: 150_000n,
    peak: 210_000n,
    courtPrefix: 'Sân Pickleball',
    imageFile: 'venue-pickleball.png',
  },
  TENNIS: {
    offPeak: 160_000n,
    standard: 220_000n,
    peak: 300_000n,
    courtPrefix: 'Sân Tennis',
    imageFile: 'hero-sports.png',
  },
  BASKETBALL: {
    offPeak: 150_000n,
    standard: 200_000n,
    peak: 280_000n,
    courtPrefix: 'Sân Bóng Rổ',
    imageFile: 'hero-sports.png',
  },
  VOLLEYBALL: {
    offPeak: 120_000n,
    standard: 160_000n,
    peak: 220_000n,
    courtPrefix: 'Sân Bóng Chuyền',
    imageFile: 'hero-sports.png',
  },
}

function buildPricingRules(offPeak: bigint, standard: bigint, peak: bigint) {
  return [
    {
      category: TimeSlotCategory.OFF_PEAK,
      startTime: '06:00',
      endTime: '11:00',
      pricePerHour: offPeak.toString(),
    },
    {
      category: TimeSlotCategory.STANDARD,
      startTime: '11:00',
      endTime: '17:00',
      pricePerHour: standard.toString(),
    },
    {
      category: TimeSlotCategory.PEAK_HOUR,
      startTime: '17:00',
      endTime: '22:00',
      pricePerHour: peak.toString(),
    },
  ]
}

export async function seedOsmVenues(
  prisma: SeedDbClient,
  users: SeedUsersResult,
): Promise<number> {
  const dataPath = path.resolve(__dirname, 'data/osm-venues-vn.json')
  let records: OsmVenueRecord[]
  try {
    const raw = await fs.readFile(dataPath, 'utf8')
    records = JSON.parse(raw) as OsmVenueRecord[]
  } catch {
    console.warn('OSM venues snapshot not found, skipping OSM import.')
    return 0
  }

  const existingVenues = await prisma.venue.findMany({ select: { slug: true } })
  const existingSlugs = new Set(existingVenues.map((v) => v.slug))
  const owners = [users.partner1.id, users.partner2.id]
  const venuesToCreate: Prisma.VenueUncheckedCreateInput[] = []

  for (let i = 0; i < records.length; i++) {
    const rec = records[i]
    const baseSlug = toSlug(rec.name) || `osm-venue-${i + 1}`
    const slug = `${baseSlug.slice(0, 180)}-osm-${i + 1}`
    if (existingSlugs.has(slug)) continue
    existingSlugs.add(slug)

    const sport = rec.sportType as SportType
    const cfg = SPORT_PRICING_CONFIG[sport]
    const courtTotal = (i % 3) + 2 // 2 to 4 courts per venue
    const rating = (4.2 + ((i * 7) % 8) * 0.1).toFixed(2)
    const reviewCount = 3 + ((i * 5) % 35)

    const courtsData = Array.from({ length: courtTotal }, (_, cIdx) => {
      const priceOffset = BigInt((cIdx % 2) * 10_000)
      return {
        sportType: sport,
        name: `${cfg.courtPrefix} ${cIdx + 1}`,
        surfaceType: rec.surfaceType,
        isIndoor: rec.isIndoor,
        basePricePerHour: cfg.standard + priceOffset,
        pricingRules: buildPricingRules(
          cfg.offPeak + priceOffset,
          cfg.standard + priceOffset,
          cfg.peak + priceOffset,
        ),
        status: CourtStatus.AVAILABLE,
      }
    })

    const normalizedProvince = resolveVietnamProvince(rec.province) ?? rec.province
    const normalizedDistrict = normalizeSeedDistrict(
      rec.district,
      rec.fullAddress,
      normalizedProvince,
    )

    venuesToCreate.push({
      ownerId: owners[i % owners.length],
      name: rec.name,
      slug,
      description: `${rec.name} tại ${normalizedDistrict}, ${normalizedProvince}. Dữ liệu tọa độ thực tế từ ${rec.source}.`,
      phoneNumber: `090${String(1000000 + i).slice(-7)}`,
      province: normalizedProvince,
      district: normalizedDistrict,
      fullAddress: rec.fullAddress,
      latitude: rec.latitude,
      longitude: rec.longitude,
      openTime: timeOfDay(6, 0),
      closeTime: timeOfDay(22, 30),
      amenities: rec.amenities,
      imageUrls: [buildImageUrl(cfg.imageFile)],
      commissionRate: 10.0,
      averageRating: rating,
      reviewCount,
      seoMetadata: {
        metaTitle: `${rec.name} - Đặt sân ${normalizedProvince}`,
        metaDescription: `Đặt sân trực tuyến tại ${rec.name}, ${normalizedDistrict}, ${normalizedProvince}.`,
      },
      status: VenueStatus.ACTIVE,
      courts: {
        create: courtsData,
      },
    })
  }

  await runInBatches(venuesToCreate, 10, (data) => prisma.venue.create({ data }))
  return venuesToCreate.length
}

if (require.main === module) {
  import('@/database/prisma')
    .then(async ({ prisma, pgPool }) => {
      try {
        const p1 = await prisma.user.findFirstOrThrow({
          where: { email: 'partner1@datsanvn.vn' },
        })
        const p2 = await prisma.user.findFirstOrThrow({
          where: { email: 'partner2@datsanvn.vn' },
        })
        const count = await seedOsmVenues(prisma, {
          partner1: p1,
          partner2: p2,
        } as SeedUsersResult)
        console.log(`Imported ${count} real OpenStreetMap venues.`)
      } finally {
        await prisma.$disconnect()
        await pgPool.end()
      }
    })
    .catch((err) => {
      console.error('OSM seed failed:', err)
      process.exitCode = 1
    })
}
