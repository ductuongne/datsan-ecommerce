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
import {
  buildImageUrl,
  normalizeSeedDistrict,
  runInBatches,
  timeOfDay,
  type SeedDbClient,
} from './helpers'
import type { SeedUsersResult } from './users.seed'

interface MergedCourtRecord {
  name: string
  sportType: SportType
  surfaceType: string
  isIndoor: boolean
}

interface MergedVenueRecord {
  source: 'osm' | 'distilled'
  slug: string
  name: string
  province: string
  district: string
  fullAddress: string
  phoneNumber: string
  latitude: number
  longitude: number
  openTime: string
  closeTime: string
  imageUrl: string | null
  amenities: string[]
  courts: MergedCourtRecord[]
}

const SPORT_PRICING_CONFIG: Record<
  SportType,
  { offPeak: bigint; standard: bigint; peak: bigint }
> = {
  FOOTBALL: { offPeak: 220_000n, standard: 300_000n, peak: 420_000n },
  BADMINTON: { offPeak: 70_000n, standard: 90_000n, peak: 130_000n },
  PICKLEBALL: { offPeak: 110_000n, standard: 150_000n, peak: 210_000n },
  TENNIS: { offPeak: 160_000n, standard: 220_000n, peak: 300_000n },
  BASKETBALL: { offPeak: 150_000n, standard: 200_000n, peak: 280_000n },
  VOLLEYBALL: { offPeak: 120_000n, standard: 160_000n, peak: 220_000n },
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

const KNOWN_BROKEN_IMAGE_PATTERNS = [
  'photo-1558618666-fcd25c85f82e',
  'photo-1613918431703-aa50889e3be4',
  'media.sanbong.vn',
  'crlf2697.example',
]

function resolveMergedVenueImageUrl(
  rawUrl: string | null,
  primarySport?: SportType,
): string {
  const fallbackFile =
    primarySport === SportType.FOOTBALL
      ? 'venue-football.png'
      : primarySport === SportType.BADMINTON
        ? 'venue-badminton.png'
        : primarySport === SportType.PICKLEBALL
          ? 'venue-pickleball.png'
          : 'hero-sports.png'
  if (!rawUrl || /[\r\n\t]/.test(rawUrl)) {
    return buildImageUrl(fallbackFile)
  }
  if (KNOWN_BROKEN_IMAGE_PATTERNS.some((pat) => rawUrl.includes(pat))) {
    return buildImageUrl(fallbackFile)
  }
  return rawUrl
}

function parseTimeOfDay(timeStr: string, fallbackHour: number, fallbackMin: number): Date {
  const match = /^(\d{1,2}):(\d{2})/.exec(timeStr.trim())
  if (!match) return timeOfDay(fallbackHour, fallbackMin)
  const h = Math.min(23, Math.max(0, Number(match[1])))
  const m = Math.min(59, Math.max(0, Number(match[2])))
  return timeOfDay(h, m)
}

export async function seedMergedVenues(
  prisma: SeedDbClient,
  users: SeedUsersResult,
): Promise<{ created: number; skippedExisting: number; totalInFile: number }> {
  const dataPath = path.resolve(__dirname, 'data/venues-merged.local.json')
  let records: MergedVenueRecord[]
  try {
    const raw = await fs.readFile(dataPath, 'utf8')
    records = JSON.parse(raw) as MergedVenueRecord[]
  } catch {
    console.warn('Merged local venues file not found, skipping.')
    return { created: 0, skippedExisting: 0, totalInFile: 0 }
  }

  const existingVenues = await prisma.venue.findMany({
    select: { slug: true },
  })
  const existingSlugs = new Set(existingVenues.map((v) => v.slug))

  const owners = [users.partner1.id, users.partner2.id]
  const venuesToCreate: Prisma.VenueUncheckedCreateInput[] = []
  let skippedExisting = 0

  for (let i = 0; i < records.length; i++) {
    const rec = records[i]
    if (existingSlugs.has(rec.slug)) {
      skippedExisting += 1
      continue
    }
    existingSlugs.add(rec.slug)

    const openTime = parseTimeOfDay(rec.openTime, 6, 0)
    let closeTime = parseTimeOfDay(rec.closeTime, 22, 30)
    if (closeTime <= openTime) {
      closeTime = timeOfDay(23, 0)
    }

    const rating = (4.2 + ((i * 7) % 8) * 0.1).toFixed(2)
    const reviewCount = 3 + ((i * 5) % 35)
    const imageUrl = resolveMergedVenueImageUrl(rec.imageUrl, rec.courts[0]?.sportType)

    const courtsData = rec.courts.map((c, cIdx) => {
      const cfg = SPORT_PRICING_CONFIG[c.sportType] ?? SPORT_PRICING_CONFIG.FOOTBALL
      const priceOffset = BigInt((cIdx % 2) * 10_000)
      return {
        sportType: c.sportType,
        name: c.name,
        surfaceType: c.surfaceType,
        isIndoor: c.isIndoor,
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
      slug: rec.slug,
      description: `${rec.name} tại ${normalizedDistrict}, ${normalizedProvince}.`,
      phoneNumber: rec.phoneNumber,
      province: normalizedProvince,
      district: normalizedDistrict,
      fullAddress: rec.fullAddress,
      latitude: rec.latitude,
      longitude: rec.longitude,
      openTime,
      closeTime,
      amenities: rec.amenities,
      imageUrls: [imageUrl],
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
  return { created: venuesToCreate.length, skippedExisting, totalInFile: records.length }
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
        const res = await seedMergedVenues(prisma, {
          partner1: p1,
          partner2: p2,
        } as SeedUsersResult)
        const totalInDb = await prisma.venue.count({ where: { status: VenueStatus.ACTIVE } })
        console.log('Merged seed result:', res)
        console.log('Total ACTIVE venues in DB:', totalInDb)
      } finally {
        await prisma.$disconnect()
        await pgPool.end()
      }
    })
    .catch((err) => {
      console.error('Merged seed failed:', err)
      process.exitCode = 1
    })
}
