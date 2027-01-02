import {
  ArticleStatus,
  BookingStatus,
  DiscountType,
  EventType,
  FulfillmentType,
  MatchStatus,
  OrderChannel,
  OrderItemType,
  OrderStatus,
  PaymentMode,
  PaymentProvider,
  PaymentStatus,
  Prisma,
  ProductStatus,
  ReferralStatus,
  ReturnMediaType,
  ReturnStatus,
  SecurityActionType,
  SeverityLevel,
  ShopStatus,
  SkillLevel,
  SportType,
  TeamSide,
  TimeSlotCategory,
  TransactionType,
  UserRole,
  UserStatus,
  VenueStatus,
  VoucherAppliesTo,
  VoucherCategory,
} from '@/generated/prisma/client'
import { generateQrCheckinToken } from '@/common/helpers/qr.helper'
import { hashPassword } from '@/modules/identity/auth/helpers/password'
import { calculateReturnRefundAmount } from '@/modules/marketplace/return/return-refund.helper'
import {
  buildCoverageProductReviews,
  buildCoverageVenueReviews,
  buildRatingSyncTargets,
  pickReviewComment,
  type SeedReviewRow,
} from './review-seed.helper'
import {
  SEED_PASSWORD,
  buildImageUrl,
  calculateCommission,
  createSeededRng,
  dateOnly,
  daysFromNow,
  formatIsoDateUtc,
  isVietnamWeekend,
  minutesFromNow,
  pickOne,
  pickWeighted,
  randInt,
  runInBatches,
  timeOfDay,
  type Prng,
  type SeedDbClient,
} from './helpers'

const VN_FIRST_NAMES = [
  'Nguyễn',
  'Trần',
  'Lê',
  'Phạm',
  'Hoàng',
  'Huỳnh',
  'Phan',
  'Vũ',
  'Võ',
  'Đặng',
  'Bùi',
  'Đỗ',
] as const

const VN_MIDDLE_NAMES = [
  'Minh',
  'Gia',
  'Hoàng',
  'Anh',
  'Quốc',
  'Đức',
  'Thảo',
  'Khánh',
  'Ngọc',
  'Thanh',
  'Tuấn',
  'Phương',
] as const

const VN_LAST_NAMES = [
  'Nam',
  'Huy',
  'Linh',
  'Bảo',
  'Khang',
  'Vy',
  'Trang',
  'Phúc',
  'An',
  'Duy',
  'Hùng',
  'Tâm',
  'Khoa',
  'Nhi',
  'Long',
] as const

const CITY_LOCATIONS = [
  { province: 'TP. Hồ Chí Minh', district: 'TP. Thủ Đức', lat: 10.8042, lng: 106.7345 },
  { province: 'TP. Hồ Chí Minh', district: 'Quận Bình Thạnh', lat: 10.8019, lng: 106.7102 },
  { province: 'TP. Hồ Chí Minh', district: 'Quận 1', lat: 10.7769, lng: 106.7009 },
  { province: 'TP. Hồ Chí Minh', district: 'Quận 7', lat: 10.734, lng: 106.7218 },
  { province: 'TP. Hà Nội', district: 'Quận Cầu Giấy', lat: 21.0308, lng: 105.7896 },
  { province: 'TP. Hà Nội', district: 'Quận Đống Đa', lat: 21.0181, lng: 105.8292 },
  { province: 'TP. Hà Nội', district: 'Quận Hoàn Kiếm', lat: 21.0285, lng: 105.8542 },
  { province: 'TP. Đà Nẵng', district: 'Quận Hải Châu', lat: 16.0612, lng: 108.2215 },
  { province: 'TP. Hải Phòng', district: 'Quận Hồng Bàng', lat: 20.8599, lng: 106.678 },
  { province: 'TP. Cần Thơ', district: 'Quận Ninh Kiều', lat: 10.0452, lng: 105.7469 },
] as const

const UTM_SOURCE_WEIGHTS = [
  { value: 'google', weight: 32 },
  { value: 'facebook', weight: 25 },
  { value: 'tiktok', weight: 18 },
  { value: 'referral', weight: 10 },
  { value: 'direct', weight: 15 },
] as const

const DEVICE_WEIGHTS = [
  { value: 'mobile', weight: 62 },
  { value: 'desktop', weight: 33 },
  { value: 'tablet', weight: 5 },
] as const

const PAYMENT_ERROR_CODES = [
  'UNDERPAID_AMOUNT',
  'BOOKING_STATE_CONFLICT',
  'ORDER_STATE_CONFLICT',
  'SHARE_STATE_CONFLICT',
  'CHECKSUM_ERR',
  'USER_ACCOUNT_BANNED',
] as const

const FRAUD_ATTACKER_IPS = [
  '45.134.10.99',
  '185.220.101.42',
  '91.240.118.17',
  '103.75.182.64',
] as const

function pickUtmMeta(rng: Prng) {
  const source = pickWeighted(rng, UTM_SOURCE_WEIGHTS)
  if (source === 'direct') {
    return { utmSource: 'direct', utmMedium: 'none', utmCampaign: null as string | null }
  }
  if (source === 'referral') {
    return { utmSource: 'referral', utmMedium: 'referral', utmCampaign: 'member-invite-2026' }
  }
  if (source === 'google') {
    return { utmSource: 'google', utmMedium: 'cpc', utmCampaign: rng() < 0.6 ? 'san-the-thao-sem' : 'dung-cu-shopping' }
  }
  if (source === 'facebook') {
    return { utmSource: 'facebook', utmMedium: 'paid_social', utmCampaign: rng() < 0.6 ? 'ghep-keo-hcm-hn' : 'flash-sale-phukien' }
  }
  return { utmSource: 'tiktok', utmMedium: 'video', utmCampaign: 'pickleball-viral-2026' }
}

/**
 * Picks a day offset in [-180, -1] with strong upward growth trend over 6 months
 * and ~2x higher traffic on Vietnam weekends (Fri/Sat/Sun).
 */
function pickHistoricalDayOffset(rng: Prng, baseDate: Date): number {
  const candidates: Array<{ value: number; weight: number }> = []
  for (let offset = -180; offset <= -1; offset++) {
    const progress = (offset + 180) / 180 // 0 (oldest) -> 1 (newest)
    const growthWeight = 0.65 + progress * 1.45 // ~2.1x growth across 6 months
    const weekendMultiplier = isVietnamWeekend(offset, baseDate) ? 1.95 : 1.0
    candidates.push({ value: offset, weight: growthWeight * weekendMultiplier })
  }
  return pickWeighted(rng, candidates)
}

function getSlotCategoryByHour(hour: number): TimeSlotCategory {
  if (hour >= 17 && hour < 22) return TimeSlotCategory.PEAK_HOUR
  if (hour >= 11 && hour < 17) return TimeSlotCategory.STANDARD
  return TimeSlotCategory.OFF_PEAK
}

function getHourlyPriceForSport(sport: SportType, hour: number): bigint {
  const cat = getSlotCategoryByHour(hour)
  switch (sport) {
    case SportType.FOOTBALL:
      return cat === TimeSlotCategory.PEAK_HOUR ? 450_000n : cat === TimeSlotCategory.STANDARD ? 340_000n : 250_000n
    case SportType.BADMINTON:
      return cat === TimeSlotCategory.PEAK_HOUR ? 140_000n : cat === TimeSlotCategory.STANDARD ? 105_000n : 80_000n
    case SportType.PICKLEBALL:
      return cat === TimeSlotCategory.PEAK_HOUR ? 210_000n : cat === TimeSlotCategory.STANDARD ? 160_000n : 120_000n
    case SportType.TENNIS:
      return cat === TimeSlotCategory.PEAK_HOUR ? 300_000n : cat === TimeSlotCategory.STANDARD ? 220_000n : 160_000n
    case SportType.BASKETBALL:
      return cat === TimeSlotCategory.PEAK_HOUR ? 260_000n : cat === TimeSlotCategory.STANDARD ? 190_000n : 140_000n
    case SportType.VOLLEYBALL:
      return cat === TimeSlotCategory.PEAK_HOUR ? 220_000n : cat === TimeSlotCategory.STANDARD ? 160_000n : 120_000n
  }
}

function hasIntervalOverlap(
  slotMap: Map<string, Array<[number, number]>>,
  courtId: number,
  dateIso: string,
  startMin: number,
  endMin: number,
): boolean {
  const key = `${courtId}|${dateIso}`
  const intervals = slotMap.get(key)
  if (!intervals) return false
  return intervals.some(([s, e]) => s < endMin && e > startMin)
}

function reserveInterval(
  slotMap: Map<string, Array<[number, number]>>,
  courtId: number,
  dateIso: string,
  startMin: number,
  endMin: number,
): void {
  const key = `${courtId}|${dateIso}`
  const intervals = slotMap.get(key)
  if (intervals) {
    intervals.push([startMin, endMin])
  } else {
    slotMap.set(key, [[startMin, endMin]])
  }
}

export async function seedHistory(prisma: SeedDbClient): Promise<void> {
  const rng = createSeededRng(20260430)
  const baseDate = new Date()
  const passwordHash = await hashPassword(SEED_PASSWORD)

  // Load existing entities created by core seed modules
  const [adminUser, existingUsers, activeShops, activeVenues, allProducts, existingBookings] =
    await Promise.all([
      prisma.user.findFirstOrThrow({ where: { role: UserRole.ADMIN } }),
      prisma.user.findMany({ orderBy: { id: 'asc' } }),
      prisma.shop.findMany({ where: { status: ShopStatus.ACTIVE }, orderBy: { id: 'asc' } }),
      prisma.venue.findMany({
        where: { status: VenueStatus.ACTIVE },
        orderBy: { id: 'asc' },
        include: {
          courts: {
            select: { id: true, name: true, sportType: true, venueId: true },
          },
          venueProducts: {
            where: { isAvailable: true },
            include: {
              product: {
                select: { id: true, name: true, shopId: true, salePrice: true, businessType: true },
              },
            },
          },
        },
      }),
      prisma.product.findMany({
        where: { status: ProductStatus.ACTIVE, isSellOnline: true },
        orderBy: { id: 'asc' },
        select: { id: true, name: true, shopId: true, salePrice: true, sportType: true },
      }),
      prisma.booking.findMany({
        where: { status: { not: BookingStatus.CANCELLED } },
        select: { courtId: true, bookingDate: true, startTime: true, endTime: true },
      }),
    ])

  // Seed existing non-cancelled bookings into our overlap-prevention index
  const bookedSlotMap = new Map<string, Array<[number, number]>>()
  for (const b of existingBookings) {
    const startMin = b.startTime.getUTCHours() * 60 + b.startTime.getUTCMinutes()
    const endMin = b.endTime.getUTCHours() * 60 + b.endTime.getUTCMinutes()
    reserveInterval(bookedSlotMap, b.courtId, formatIsoDateUtc(b.bookingDate), startMin, endMin)
  }

  // 1. Extra Users (42 USER + 4 PARTNER, incl. 1 BANNED & 1 brute-force locked)
  const extraUserSpecs = Array.from({ length: 42 }, (_, idx) => {
    const i = idx + 1
    const loc = CITY_LOCATIONS[idx % CITY_LOCATIONS.length]
    const fullName = `${pickOne(rng, VN_FIRST_NAMES)} ${pickOne(rng, VN_MIDDLE_NAMES)} ${pickOne(rng, VN_LAST_NAMES)}`
    const email = `hist.user${String(i).padStart(2, '0')}@datsanvn.vn`
    const phoneNumber = `091${String(1000000 + i).slice(-7)}`
    const isBanned = i === 41
    const isLocked = i === 42
    return {
      loc,
      data: {
        role: UserRole.USER,
        fullName,
        email,
        phoneNumber,
        passwordHash,
        walletBalance: BigInt(randInt(rng, 2, 35) * 100_000),
        addresses: [
          {
            id: `addr-hist-u${i}`,
            label: 'Nhà riêng',
            recipientName: fullName,
            phoneNumber,
            street: `${randInt(rng, 10, 299)} Đường số ${randInt(rng, 1, 20)}`,
            ward: 'Phường trung tâm',
            district: loc.district,
            province: loc.province,
            isDefault: true,
          },
        ],
        status: isBanned ? UserStatus.BANNED : UserStatus.ACTIVE,
        failedLoginCount: isLocked ? 5 : 0,
        lockedUntil: isLocked ? daysFromNow(1, 0, 0, baseDate) : null,
        createdAt: daysFromNow(
          -randInt(rng, 15, 185),
          randInt(rng, 7, 21),
          randInt(rng, 0, 59),
          baseDate,
        ),
      } satisfies Prisma.UserCreateInput,
    }
  })

  const extraPartnerRows: Prisma.UserCreateManyInput[] = Array.from({ length: 4 }, (_, idx) => {
    const i = idx + 1
    const loc = CITY_LOCATIONS[i % CITY_LOCATIONS.length]
    const fullName = `${pickOne(rng, VN_FIRST_NAMES)} ${pickOne(rng, VN_MIDDLE_NAMES)} ${pickOne(rng, VN_LAST_NAMES)}`
    const phoneNumber = `092${String(1000000 + i).slice(-7)}`
    return {
      role: UserRole.PARTNER,
      fullName,
      email: `hist.partner${String(i).padStart(2, '0')}@datsanvn.vn`,
      phoneNumber,
      passwordHash,
      walletBalance: BigInt(randInt(rng, 5, 25) * 1_000_000),
      addresses: [
        {
          id: `addr-hist-p${i}`,
          label: 'Cơ sở sân',
          recipientName: fullName,
          phoneNumber,
          street: `${randInt(rng, 15, 180)} Đại lộ Thể thao`,
          ward: 'Phường trung tâm',
          district: loc.district,
          province: loc.province,
          isDefault: true,
        },
      ],
      status: UserStatus.ACTIVE,
      createdAt: daysFromNow(
        -randInt(rng, 60, 185),
        randInt(rng, 8, 17),
        randInt(rng, 0, 59),
        baseDate,
      ),
    }
  })

  const createdExtraUsers: Array<{
    id: number
    fullName: string
    email: string
    phoneNumber: string
    province: string
    district: string
  }> = new Array(extraUserSpecs.length)

  await Promise.all([
    runInBatches(extraUserSpecs, 10, async (spec, idx) => {
      const u = await prisma.user.create({
        data: spec.data,
        select: { id: true, fullName: true, email: true, phoneNumber: true },
      })
      createdExtraUsers[idx] = { ...u, province: spec.loc.province, district: spec.loc.district }
    }),
    prisma.user.createMany({ data: extraPartnerRows }),
  ])

  const customerPool = [
    ...existingUsers
      .filter((u) => u.role === UserRole.USER)
      .map((u, idx) => {
        const loc = CITY_LOCATIONS[idx % CITY_LOCATIONS.length]
        return {
          id: u.id,
          fullName: u.fullName,
          email: u.email,
          phoneNumber: u.phoneNumber,
          province: loc.province,
          district: loc.district,
        }
      }),
    ...createdExtraUsers.slice(0, 40),
  ]

  // 2. ReferralLinks (16) + ReferralRecords (24) with unique REFERRAL_REWARD vouchers
  const referralLinkSpecs = Array.from({ length: 16 }, (_, i) => ({
    userId: createdExtraUsers[i].id,
    code: `DSV-H${String(i + 1).padStart(3, '0')}`,
    clickCount: randInt(rng, 12, 48),
    createdAt: daysFromNow(-randInt(rng, 30, 175), randInt(rng, 8, 20), 0, baseDate),
  }))
  const referralLinks: Array<{ id: number; userId: number; code: string }> = new Array(
    referralLinkSpecs.length,
  )
  await runInBatches(referralLinkSpecs, 8, async (spec, idx) => {
    referralLinks[idx] = await prisma.referralLink.create({
      data: spec,
      select: { id: true, userId: true, code: true },
    })
  })

  const referredUsed = new Set<number>()
  const referralRecSpecs: Array<{
    referralLinkId: number
    referredUserId: number
    status: ReferralStatus
    createdAt: Date
    rewardVoucherData: Prisma.VoucherUncheckedCreateInput | null
  }> = []

  for (let i = 0; i < 24; i++) {
    const link = referralLinks[i % referralLinks.length]
    const candidate = createdExtraUsers[16 + i]
    if (!candidate || referredUsed.has(candidate.id) || candidate.id === link.userId) continue
    referredUsed.add(candidate.id)

    const status =
      i < 12
        ? ReferralStatus.REWARDED
        : i < 18
          ? ReferralStatus.FIRST_ORDER_PAID
          : ReferralStatus.REGISTERED

    const rewardVoucherData: Prisma.VoucherUncheckedCreateInput | null =
      status === ReferralStatus.REWARDED
        ? {
            ownerUserId: link.userId,
            code: `REF-H-${String(i + 1).padStart(3, '0')}`,
            voucherCategory: VoucherCategory.REFERRAL_REWARD,
            appliesTo: VoucherAppliesTo.BOTH,
            discountType: DiscountType.FIXED_AMOUNT,
            discountValue: 50_000n,
            minOrderValue: 100_000n,
            totalUsageLimit: 1,
            usedCount: 0,
            userUsageLimit: 1,
            startDate: daysFromNow(-randInt(rng, 20, 150), 0, 0, baseDate),
            endDate: daysFromNow(60, 23, 59, baseDate),
            isActive: true,
          }
        : null

    referralRecSpecs.push({
      referralLinkId: link.id,
      referredUserId: candidate.id,
      status,
      createdAt: daysFromNow(-randInt(rng, 10, 165), randInt(rng, 9, 21), randInt(rng, 0, 59), baseDate),
      rewardVoucherData,
    })
  }

  const rewardVoucherIds = new Map<number, number>()
  await runInBatches(
    referralRecSpecs
      .map((spec, idx) => ({ spec, idx }))
      .filter((entry) => entry.spec.rewardVoucherData !== null),
    8,
    async ({ spec, idx }) => {
      const rv = await prisma.voucher.create({
        data: spec.rewardVoucherData!,
        select: { id: true },
      })
      rewardVoucherIds.set(idx, rv.id)
    },
  )

  if (referralRecSpecs.length > 0) {
    await prisma.referralRecord.createMany({
      data: referralRecSpecs.map((spec, idx) => ({
        referralLinkId: spec.referralLinkId,
        referredUserId: spec.referredUserId,
        rewardVoucherId: rewardVoucherIds.get(idx) ?? null,
        status: spec.status,
        createdAt: spec.createdAt,
      })),
    })
  }

  // 3. Extra Vouchers covering all 6 VoucherCategory values
  interface TrackedVoucher {
    id: number
    code: string
    category: VoucherCategory
    appliesTo: VoucherAppliesTo
    discountType: DiscountType
    discountValue: bigint
    minOrderValue: bigint
    maxDiscountAmt: bigint | null
    shopId: number | null
    limit: number
    used: number
    startHour: number | null
    endHour: number | null
  }

  const extraVoucherSpecs = [
    { code: 'WELCOME20K', cat: VoucherCategory.NEW_USER, applies: VoucherAppliesTo.BOTH, type: DiscountType.FIXED_AMOUNT, val: 20_000n, min: 100_000n, max: null, shopId: null, limit: 300, sh: null, eh: null },
    { code: 'NEWMEMBER10', cat: VoucherCategory.NEW_USER, applies: VoucherAppliesTo.BOOKING, type: DiscountType.PERCENTAGE, val: 10n, min: 120_000n, max: 40_000n, shopId: null, limit: 300, sh: null, eh: null },
    { code: 'KEOMOIBAN', cat: VoucherCategory.MATCH_INVITE, applies: VoucherAppliesTo.BOOKING, type: DiscountType.FIXED_AMOUNT, val: 40_000n, min: 200_000n, max: null, shopId: null, limit: 250, sh: null, eh: null },
    { code: 'GIAOHUU15', cat: VoucherCategory.MATCH_INVITE, applies: VoucherAppliesTo.BOOKING, type: DiscountType.PERCENTAGE, val: 15n, min: 150_000n, max: 50_000n, shopId: null, limit: 250, sh: null, eh: null },
    { code: 'SANGSOM25', cat: VoucherCategory.OFF_PEAK, applies: VoucherAppliesTo.BOOKING, type: DiscountType.PERCENTAGE, val: 25n, min: 100_000n, max: 60_000n, shopId: null, limit: 300, sh: 6, eh: 11 },
    { code: 'TRUAVANG15', cat: VoucherCategory.OFF_PEAK, applies: VoucherAppliesTo.BOOKING, type: DiscountType.PERCENTAGE, val: 15n, min: 100_000n, max: 45_000n, shopId: null, limit: 300, sh: 13, eh: 16 },
    { code: 'CUOITUAN30K', cat: VoucherCategory.GENERAL, applies: VoucherAppliesTo.BOOKING, type: DiscountType.FIXED_AMOUNT, val: 30_000n, min: 180_000n, max: null, shopId: null, limit: 400, sh: null, eh: null },
    { code: 'DATSAN10', cat: VoucherCategory.GENERAL, applies: VoucherAppliesTo.BOTH, type: DiscountType.PERCENTAGE, val: 10n, min: 150_000n, max: 50_000n, shopId: null, limit: 500, sh: null, eh: null },
    { code: 'PHUKIEN25K', cat: VoucherCategory.GENERAL, applies: VoucherAppliesTo.ORDER, type: DiscountType.FIXED_AMOUNT, val: 25_000n, min: 150_000n, max: null, shopId: null, limit: 350, sh: null, eh: null },
    { code: 'SGSPORT10', cat: VoucherCategory.SHOP_ONLY, applies: VoucherAppliesTo.ORDER, type: DiscountType.PERCENTAGE, val: 10n, min: 200_000n, max: 60_000n, shopId: activeShops[0]?.id ?? null, limit: 250, sh: null, eh: null },
    { code: 'HNSPORT40K', cat: VoucherCategory.SHOP_ONLY, applies: VoucherAppliesTo.ORDER, type: DiscountType.FIXED_AMOUNT, val: 40_000n, min: 300_000n, max: null, shopId: activeShops[1]?.id ?? activeShops[0]?.id ?? null, limit: 250, sh: null, eh: null },
    { code: 'NUOCUONG10K', cat: VoucherCategory.GENERAL, applies: VoucherAppliesTo.ORDER, type: DiscountType.FIXED_AMOUNT, val: 10_000n, min: 50_000n, max: null, shopId: null, limit: 300, sh: null, eh: null },
  ]

  const createdVoucherRows = await Promise.all(
    extraVoucherSpecs.map((spec) =>
      prisma.voucher.create({
        data: {
          shopId: spec.shopId,
          code: spec.code,
          voucherCategory: spec.cat,
          appliesTo: spec.applies,
          discountType: spec.type,
          discountValue: spec.val,
          minOrderValue: spec.min,
          maxDiscountAmt: spec.max,
          applicableStartTime: spec.sh !== null ? timeOfDay(spec.sh, 0) : null,
          applicableEndTime: spec.eh !== null ? timeOfDay(spec.eh, 0) : null,
          totalUsageLimit: spec.limit,
          usedCount: 0,
          userUsageLimit: 100,
          startDate: daysFromNow(-185, 0, 0, baseDate),
          endDate: daysFromNow(90, 23, 59, baseDate),
          isActive: true,
        },
        select: { id: true },
      }),
    ),
  )
  const trackedVouchers: TrackedVoucher[] = extraVoucherSpecs.map((spec, idx) => ({
    id: createdVoucherRows[idx].id,
    code: spec.code,
    category: spec.cat,
    appliesTo: spec.applies,
    discountType: spec.type,
    discountValue: spec.val,
    minOrderValue: spec.min,
    maxDiscountAmt: spec.max,
    shopId: spec.shopId,
    limit: spec.limit,
    used: 0,
    startHour: spec.sh,
    endHour: spec.eh,
  }))

  function computeVoucherDiscount(v: TrackedVoucher, orderAmount: bigint): bigint {
    let raw =
      v.discountType === DiscountType.FIXED_AMOUNT
        ? v.discountValue
        : (orderAmount * v.discountValue) / 100n
    if (v.maxDiscountAmt !== null && raw > v.maxDiscountAmt) raw = v.maxDiscountAmt
    if (raw > orderAmount) raw = orderAmount
    return raw
  }

  // Group courts by SportType so heatmap has strong coverage across all 6 sports
  const allCourts = activeVenues.flatMap((v) =>
    v.courts.map((c) => ({
      id: c.id,
      name: c.name,
      sportType: c.sportType,
      venueId: v.id,
      venueSlug: v.slug,
      district: v.district,
      province: v.province,
      latitude: Number(v.latitude),
      longitude: Number(v.longitude),
      commissionRate: Number(v.commissionRate),
      hasVenueProducts: v.venueProducts.length > 0,
    })),
  )

  const courtsBySport = new Map<SportType, typeof allCourts>()
  for (const s of Object.values(SportType)) {
    courtsBySport.set(
      s,
      allCourts.filter((c) => c.sportType === s),
    )
  }

  // Prioritize venues that have VenueProducts so auxiliary orders reach ~45-48%
  const venuesWithProducts = activeVenues.filter((v) => v.venueProducts.length > 0)
  const preferredCourtsForSport = (sport: SportType) => {
    const bySport = courtsBySport.get(sport) ?? []
    const withProducts = bySport.filter((c) => c.hasVenueProducts)
    if (withProducts.length > 0 && rng() < 0.65) {
      return withProducts
    }
    const anyWithProducts = allCourts.filter((c) => c.hasVenueProducts)
    if (anyWithProducts.length > 0 && rng() < 0.55) {
      return anyWithProducts
    }
    return bySport.length > 0 ? bySport : allCourts
  }

  const SPORT_WEIGHTS = [
    { value: SportType.FOOTBALL, weight: 32 },
    { value: SportType.BADMINTON, weight: 26 },
    { value: SportType.PICKLEBALL, weight: 22 },
    { value: SportType.TENNIS, weight: 8 },
    { value: SportType.BASKETBALL, weight: 7 },
    { value: SportType.VOLLEYBALL, weight: 5 },
  ] as const

  const HOUR_WEIGHTS = [
    // Peak (17:00 - 21:00) ~58%
    { value: 17, weight: 12 },
    { value: 18, weight: 16 },
    { value: 19, weight: 16 },
    { value: 20, weight: 10 },
    { value: 21, weight: 4 },
    // Standard (11:00 - 16:00) ~20%
    { value: 11, weight: 3 },
    { value: 13, weight: 4 },
    { value: 14, weight: 4 },
    { value: 15, weight: 5 },
    { value: 16, weight: 4 },
    // Off-peak (06:00 - 10:00) ~22%
    { value: 6, weight: 4 },
    { value: 7, weight: 5 },
    { value: 8, weight: 5 },
    { value: 9, weight: 4 },
    { value: 10, weight: 4 },
  ] as const

  // 4. Bookings (420 records across -180..0 days)
  interface CreatedBookingMeta {
    id: number
    bookingCode: string
    userId: number
    venueId: number
    venueSlug: string
    courtName: string
    district: string
    latitude: number
    longitude: number
    status: BookingStatus
    paymentStatus: PaymentStatus
    finalAmount: bigint
    sessionId: string
    utmSource: string
    utmMedium: string
    utmCampaign: string | null
    deviceType: string
    ipAddress: string
    durationHours: number
    createdAt: Date
  }

  const createdBookings: CreatedBookingMeta[] = []
  const paymentTxBuffer: Array<{
    userId: number
    bookingId?: number | null
    orderId?: number | null
    splitShareId?: number | null
    transactionType: TransactionType
    provider: PaymentProvider
    providerTransId: string
    amount: bigint
    checksumSignature: string
    rawWebhookPayload: string
    status: PaymentStatus
    errorCode?: string | null
    createdAt: Date
  }> = []
  const voucherRedemptionsBuffer: Array<{
    voucherId: number
    userId: number
    bookingId?: number | null
    orderId?: number | null
    splitShareId?: number | null
    createdAt: Date
  }> = []
  const auditLogsBuffer: Array<{
    userId: number | null
    actionType: SecurityActionType
    ipAddress: string
    userAgent: string
    targetEntity: string
    targetId: number | null
    details: string
    severity: SeverityLevel
    createdAt: Date
  }> = []

  const TARGET_BOOKINGS = 420
  let bkSeq = 1
  const bookingJobSpecs: Array<{
    createData: Prisma.BookingUncheckedCreateInput
    appliedVoucherId: number | null
    provider: PaymentProvider | null
    meta: Omit<CreatedBookingMeta, 'id'>
  }> = []

  for (let i = 0; i < TARGET_BOOKINGS; i++) {
    const isFutureHold = i >= TARGET_BOOKINGS - 18
    const dayOffset = isFutureHold ? randInt(rng, 0, 2) : pickHistoricalDayOffset(rng, baseDate)
    const bookingDateObj = dateOnly(dayOffset, baseDate)
    const bookingDateIso = formatIsoDateUtc(bookingDateObj)

    const sport = pickWeighted(rng, SPORT_WEIGHTS)
    const courtPool = preferredCourtsForSport(sport)
    const user = pickOne(rng, customerPool)

    let chosenCourt = pickOne(rng, courtPool)
    let chosenHour = pickWeighted(rng, HOUR_WEIGHTS)
    let durationHours = rng() < 0.7 ? 1 : 2
    let reserved = false

    for (let attempt = 0; attempt < 25; attempt++) {
      const c = attempt < 15 ? pickOne(rng, courtPool) : pickOne(rng, allCourts)
      const h = attempt < 10 ? chosenHour : pickWeighted(rng, HOUR_WEIGHTS)
      const d = attempt < 18 ? durationHours : 1
      const sMin = h * 60
      const eMin = Math.min(23 * 60, (h + d) * 60)
      if (eMin <= sMin) continue
      if (!hasIntervalOverlap(bookedSlotMap, c.id, bookingDateIso, sMin, eMin)) {
        chosenCourt = c
        chosenHour = h
        durationHours = (eMin - sMin) / 60
        reserved = true
        break
      }
    }
    if (!reserved) continue

    const statusRoll = rng()
    let status: BookingStatus
    let paymentStatus: PaymentStatus
    if (isFutureHold) {
      status = BookingStatus.PENDING_HOLD
      paymentStatus = PaymentStatus.PENDING
    } else if (dayOffset >= -3 && statusRoll < 0.45) {
      status = rng() < 0.5 ? BookingStatus.CHECKED_IN : BookingStatus.CONFIRMED
      paymentStatus = PaymentStatus.PAID
    } else if (statusRoll < 0.78) {
      status = BookingStatus.COMPLETED
      paymentStatus = PaymentStatus.PAID
    } else if (statusRoll < 0.85) {
      status = BookingStatus.CONFIRMED
      paymentStatus = PaymentStatus.PAID
    } else {
      status = BookingStatus.CANCELLED
      paymentStatus = rng() < 0.55 ? PaymentStatus.REFUNDED : PaymentStatus.PENDING
    }

    if (status !== BookingStatus.CANCELLED) {
      reserveInterval(
        bookedSlotMap,
        chosenCourt.id,
        bookingDateIso,
        chosenHour * 60,
        (chosenHour + durationHours) * 60,
      )
    }

    const startTime = timeOfDay(chosenHour, 0)
    const endTime = timeOfDay(chosenHour + durationHours, 0)
    const slotCategory = getSlotCategoryByHour(chosenHour)
    const courtPrice = getHourlyPriceForSport(chosenCourt.sportType, chosenHour) * BigInt(durationHours)

    let voucherCode: string | null = null
    let voucherDiscount = 0n
    let appliedVoucher: TrackedVoucher | null = null

    if (status !== BookingStatus.CANCELLED && rng() < 0.25) {
      const eligible = trackedVouchers.filter(
        (v) =>
          v.category !== VoucherCategory.MATCH_INVITE &&
          (v.appliesTo === VoucherAppliesTo.BOOKING || v.appliesTo === VoucherAppliesTo.BOTH) &&
          v.used < v.limit &&
          courtPrice >= v.minOrderValue &&
          (v.startHour === null || (chosenHour >= v.startHour && chosenHour < (v.endHour ?? 24))),
      )
      if (eligible.length > 0) {
        const picked = pickOne(rng, eligible)
        appliedVoucher = picked
        appliedVoucher.used += 1
        voucherCode = picked.code
        voucherDiscount = computeVoucherDiscount(picked, courtPrice)
      }
    }

    const finalAmount = courtPrice - voucherDiscount
    const platformCommission = calculateCommission(courtPrice, chosenCourt.commissionRate)
    const utm = pickUtmMeta(rng)
    const deviceType = pickWeighted(rng, DEVICE_WEIGHTS)
    const ipAddress = `14.169.${randInt(rng, 10, 240)}.${randInt(rng, 10, 250)}`
    const bookingCode = `BK26H${String(bkSeq++).padStart(5, '0')}`
    const sessionId = `sess-bk-${bookingCode.toLowerCase()}`
    const createdAt =
      isFutureHold || dayOffset >= 0
        ? minutesFromNow(-randInt(rng, 1, 8), baseDate)
        : daysFromNow(dayOffset, Math.max(6, chosenHour - randInt(rng, 1, 4)), randInt(rng, 0, 55), baseDate)
    const provider =
      paymentStatus === PaymentStatus.PAID || paymentStatus === PaymentStatus.REFUNDED
        ? rng() < 0.72
          ? PaymentProvider.VIETQR
          : PaymentProvider.INTERNAL_WALLET
        : null

    bookingJobSpecs.push({
      createData: {
        bookingCode,
        userId: user.id,
        courtId: chosenCourt.id,
        voucherCode,
        district: chosenCourt.district,
        sportType: chosenCourt.sportType,
        bookingDate: bookingDateObj,
        startTime,
        endTime,
        slotCategory,
        courtPrice,
        voucherDiscount,
        platformCommission,
        finalAmount,
        paymentMode: PaymentMode.FULL_PAYMENT,
        paymentStatus,
        status,
        holdExpiresAt: status === BookingStatus.PENDING_HOLD ? daysFromNow(2, 23, 59, baseDate) : null,
        ticketInfo:
          paymentStatus === PaymentStatus.PAID
            ? {
                qrToken: generateQrCheckinToken(bookingCode, chosenCourt.id),
                issuedAt: createdAt.toISOString(),
              }
            : undefined,
        sessionId,
        utmSource: utm.utmSource,
        utmMedium: utm.utmMedium,
        utmCampaign: utm.utmCampaign,
        createdAt,
      },
      appliedVoucherId: appliedVoucher?.id ?? null,
      provider,
      meta: {
        bookingCode,
        userId: user.id,
        venueId: chosenCourt.venueId,
        venueSlug: chosenCourt.venueSlug,
        courtName: chosenCourt.name,
        district: chosenCourt.district,
        latitude: chosenCourt.latitude,
        longitude: chosenCourt.longitude,
        status,
        paymentStatus,
        finalAmount,
        sessionId,
        utmSource: utm.utmSource,
        utmMedium: utm.utmMedium,
        utmCampaign: utm.utmCampaign,
        deviceType,
        ipAddress,
        durationHours,
        createdAt,
      },
    })
  }

  await runInBatches(bookingJobSpecs, 8, async (job, idx) => {
    const created = await prisma.booking.create({ data: job.createData, select: { id: true } })
    createdBookings[idx] = { id: created.id, ...job.meta }
  })

  for (let idx = 0; idx < bookingJobSpecs.length; idx++) {
    const job = bookingJobSpecs[idx]
    const bk = createdBookings[idx]
    if (job.appliedVoucherId !== null) {
      voucherRedemptionsBuffer.push({
        voucherId: job.appliedVoucherId,
        userId: bk.userId,
        bookingId: bk.id,
        createdAt: bk.createdAt,
      })
    }
    if (
      job.provider !== null &&
      (bk.paymentStatus === PaymentStatus.PAID || bk.paymentStatus === PaymentStatus.REFUNDED)
    ) {
      paymentTxBuffer.push({
        userId: bk.userId,
        bookingId: bk.id,
        transactionType: TransactionType.PAYMENT,
        provider: job.provider,
        providerTransId: `HIST-BK-${bk.bookingCode}`,
        amount: bk.finalAmount,
        checksumSignature: `sig-bk-${bk.bookingCode}`,
        rawWebhookPayload: JSON.stringify({ code: bk.bookingCode, amount: bk.finalAmount.toString() }),
        status: PaymentStatus.PAID,
        createdAt: new Date(bk.createdAt.getTime() + 60_000),
      })
      if (bk.paymentStatus === PaymentStatus.REFUNDED) {
        const refundTs = new Date(bk.createdAt.getTime() + 30 * 60_000)
        paymentTxBuffer.push({
          userId: bk.userId,
          bookingId: bk.id,
          transactionType: TransactionType.WALLET_REFUND,
          provider: PaymentProvider.INTERNAL_WALLET,
          providerTransId: `REFUND-BK-${bk.bookingCode}`,
          amount: bk.finalAmount,
          checksumSignature: `sig-ref-bk-${bk.bookingCode}`,
          rawWebhookPayload: JSON.stringify({ reason: 'USER_CANCELLED_REFUND', code: bk.bookingCode }),
          status: PaymentStatus.PAID,
          createdAt: refundTs,
        })
        auditLogsBuffer.push({
          userId: bk.userId,
          actionType: SecurityActionType.WALLET_REFUND,
          ipAddress: bk.ipAddress,
          userAgent: 'system-seed-booking-refund',
          targetEntity: 'Booking',
          targetId: bk.id,
          details: `[BOOKING_REFUND] Refunded ${bk.finalAmount.toString()}đ to User #${bk.userId} wallet for cancelled Booking ${bk.bookingCode}`,
          severity: SeverityLevel.INFO,
          createdAt: refundTs,
        })
      }
    }
  }

  // 5. TeamMatches (24 rooms across 6 months) + Members + SplitPaymentShares
  for (let i = 1; i <= 24; i++) {
    const status =
      i <= 12
        ? MatchStatus.MATCHED
        : i <= 16
          ? MatchStatus.WAITING_OPPONENT
          : i <= 20
            ? MatchStatus.EXPIRED
            : MatchStatus.CANCELLED
    const dayOffset =
      status === MatchStatus.WAITING_OPPONENT
        ? randInt(rng, 2, 7)
        : -randInt(rng, 2, 165)
    const host = customerPool[i % customerPool.length]
    const guest = customerPool[(i + 5) % customerPool.length]
    const sport = pickWeighted(rng, SPORT_WEIGHTS)
    const court = pickOne(rng, preferredCourtsForSport(sport))
    const startHour = pickOne(rng, [17, 18, 19, 20])
    const bookingDateObj = dateOnly(dayOffset, baseDate)
    const bookingDateIso = formatIsoDateUtc(bookingDateObj)

    let linkedBookingId: number | null = null
    if (
      status === MatchStatus.MATCHED &&
      !hasIntervalOverlap(bookedSlotMap, court.id, bookingDateIso, startHour * 60, (startHour + 1) * 60)
    ) {
      const courtPrice = getHourlyPriceForSport(court.sportType, startHour)
      const bkCode = `BK26TM${String(i).padStart(4, '0')}`
      const bk = await prisma.booking.create({
        data: {
          bookingCode: bkCode,
          userId: host.id,
          courtId: court.id,
          district: court.district,
          sportType: court.sportType,
          bookingDate: bookingDateObj,
          startTime: timeOfDay(startHour, 0),
          endTime: timeOfDay(startHour + 1, 0),
          slotCategory: TimeSlotCategory.PEAK_HOUR,
          courtPrice,
          voucherDiscount: 0n,
          platformCommission: calculateCommission(courtPrice, court.commissionRate),
          finalAmount: courtPrice,
          paymentMode: PaymentMode.SPLIT_MATCH,
          paymentStatus: PaymentStatus.PAID,
          status: BookingStatus.COMPLETED,
          ticketInfo: {
            qrToken: generateQrCheckinToken(bkCode, court.id),
            issuedAt: daysFromNow(dayOffset, startHour - 3, 0, baseDate).toISOString(),
          },
          sessionId: `sess-tm-${i}`,
          utmSource: 'facebook',
          utmMedium: 'paid_social',
          createdAt: daysFromNow(dayOffset, startHour - 3, 0, baseDate),
        },
        select: { id: true },
      })
      reserveInterval(bookedSlotMap, court.id, bookingDateIso, startHour * 60, (startHour + 1) * 60)
      linkedBookingId = bk.id
    }

    const match = await prisma.teamMatch.create({
      data: {
        bookingId: linkedBookingId,
        hostUserId: host.id,
        hostTeamName: `Team ${host.fullName.split(' ').pop() ?? 'Pro'} ${i}`,
        sportType: court.sportType,
        skillLevel: pickOne(rng, Object.values(SkillLevel)),
        province: court.province,
        district: court.district,
        matchDate: bookingDateObj,
        preferredStartTime: timeOfDay(startHour, 0),
        preferredEndTime: timeOfDay(startHour + 1, 0),
        hostSlots: 1,
        targetSlots: 2,
        currentSlots: status === MatchStatus.MATCHED ? 2 : 1,
        inviteCode: `KEO-H${String(i).padStart(4, '0')}`,
        isPublic: true,
        matchDeadline: daysFromNow(dayOffset, startHour - 1, 0, baseDate),
        status,
        createdAt:
          status === MatchStatus.WAITING_OPPONENT
            ? daysFromNow(-randInt(rng, 0, 2), randInt(rng, 8, 12), 0, baseDate)
            : daysFromNow(dayOffset - 1, 12, 0, baseDate),
      },
      select: { id: true },
    })

    if (status === MatchStatus.MATCHED) {
      await prisma.teamMatchMember.create({
        data: {
          teamMatchId: match.id,
          userId: guest.id,
          slots: 1,
          joinedAt: daysFromNow(dayOffset, startHour - 2, 30, baseDate),
        },
      })
    }

    if (linkedBookingId !== null) {
      const hex4 = i.toString(16).toUpperCase().padStart(4, '0')
      const courtPrice = getHourlyPriceForSport(court.sportType, startHour)
      const guestAmt = courtPrice / 2n
      const hostAmt = courtPrice - guestAmt // remainder strictly goes to HOST_TEAM

      const hostShare = await prisma.splitPaymentShare.create({
        data: {
          teamMatchId: match.id,
          bookingId: linkedBookingId,
          userId: host.id,
          slots: 1,
          discountAmount: 0n,
          teamSide: TeamSide.HOST_TEAM,
          shareAmount: hostAmt,
          transferContent: `SPS${linkedBookingId}U${host.id}${hex4}`,
          status: PaymentStatus.PAID,
          paidAt: daysFromNow(dayOffset, startHour - 2, 0, baseDate),
          expiresAt: daysFromNow(dayOffset, startHour - 1, 0, baseDate),
        },
        select: { id: true },
      })
      const guestShare = await prisma.splitPaymentShare.create({
        data: {
          teamMatchId: match.id,
          bookingId: linkedBookingId,
          userId: guest.id,
          slots: 1,
          discountAmount: 0n,
          teamSide: TeamSide.GUEST_TEAM,
          shareAmount: guestAmt,
          transferContent: `SPS${linkedBookingId}U${guest.id}${hex4}`,
          status: PaymentStatus.PAID,
          paidAt: daysFromNow(dayOffset, startHour - 2, 5, baseDate),
          expiresAt: daysFromNow(dayOffset, startHour - 1, 0, baseDate),
        },
        select: { id: true },
      })
      paymentTxBuffer.push(
        {
          userId: host.id,
          bookingId: linkedBookingId,
          splitShareId: hostShare.id,
          transactionType: TransactionType.PAYMENT,
          provider: PaymentProvider.VIETQR,
          providerTransId: `HIST-SPS-${hostShare.id}`,
          amount: hostAmt,
          checksumSignature: `sig-sps-${hostShare.id}`,
          rawWebhookPayload: JSON.stringify({ shareId: hostShare.id }),
          status: PaymentStatus.PAID,
          createdAt: daysFromNow(dayOffset, startHour - 2, 0, baseDate),
        },
        {
          userId: guest.id,
          bookingId: linkedBookingId,
          splitShareId: guestShare.id,
          transactionType: TransactionType.PAYMENT,
          provider: PaymentProvider.INTERNAL_WALLET,
          providerTransId: `HIST-SPS-${guestShare.id}`,
          amount: guestAmt,
          checksumSignature: `sig-sps-${guestShare.id}`,
          rawWebhookPayload: JSON.stringify({ shareId: guestShare.id }),
          status: PaymentStatus.PAID,
          createdAt: daysFromNow(dayOffset, startHour - 2, 5, baseDate),
        },
      )
    }
  }

  // 6. Orders & OrderItems (240 records across 6 months)
  // ~48% VENUE_PAGE/PICKUP_AT_VENUE (auxiliary venue revenue), ~52% MARKETPLACE/DELIVERY
  interface CreatedOrderMeta {
    id: number
    orderCode: string
    userId: number
    status: OrderStatus
    paymentStatus: PaymentStatus
    sessionId: string
    utmSource: string
    utmMedium: string
    utmCampaign: string | null
    deviceType: string
    ipAddress: string
    district: string
    createdAt: Date
    items: Array<{ id: number; productId: number }>
  }

  const paidBookingsWithProducts = createdBookings.filter(
    (b) =>
      b.paymentStatus === PaymentStatus.PAID &&
      b.status !== BookingStatus.CANCELLED &&
      venuesWithProducts.some((v) => v.id === b.venueId),
  )
  const usedAuxBookingIds = new Set<number>()
  const createdOrders: CreatedOrderMeta[] = []
  const TARGET_ORDERS = 240

  const orderJobSpecs: Array<{
    createData: Prisma.OrderUncheckedCreateInput
    appliedVoucherId: number | null
    provider: PaymentProvider | null
    paymentStatus: PaymentStatus
    finalTotal: bigint
    meta: Omit<CreatedOrderMeta, 'id' | 'items'>
  }> = []

  for (let i = 1; i <= TARGET_ORDERS; i++) {
    const wantAux = i <= Math.floor(TARGET_ORDERS * 0.48)
    const matchingBooking = wantAux
      ? paidBookingsWithProducts.find((b) => !usedAuxBookingIds.has(b.id))
      : undefined
    const isPickup = Boolean(matchingBooking)

    const orderCode = `DH26H${String(i).padStart(5, '0')}`
    const dayOffset = matchingBooking ? 0 : pickHistoricalDayOffset(rng, baseDate)
    const createdAt = matchingBooking
      ? new Date(matchingBooking.createdAt.getTime() + 5 * 60_000)
      : daysFromNow(dayOffset, randInt(rng, 8, 22), randInt(rng, 0, 55), baseDate)
    const utm = matchingBooking
      ? {
          utmSource: matchingBooking.utmSource,
          utmMedium: matchingBooking.utmMedium,
          utmCampaign: matchingBooking.utmCampaign,
        }
      : pickUtmMeta(rng)
    const deviceType = matchingBooking ? matchingBooking.deviceType : pickWeighted(rng, DEVICE_WEIGHTS)
    const ipAddress = matchingBooking
      ? matchingBooking.ipAddress
      : `27.72.${randInt(rng, 10, 240)}.${randInt(rng, 10, 250)}`
    const sessionId = matchingBooking ? matchingBooking.sessionId : `sess-ord-${orderCode.toLowerCase()}`

    const statusRoll = rng()
    let status: OrderStatus
    let paymentStatus: PaymentStatus
    if (statusRoll < 0.75) {
      status = OrderStatus.COMPLETED
      paymentStatus = PaymentStatus.PAID
    } else if (statusRoll < 0.83) {
      status = pickOne(rng, [OrderStatus.CONFIRMED, OrderStatus.PREPARING, OrderStatus.SHIPPING])
      paymentStatus = PaymentStatus.PAID
    } else if (statusRoll < 0.95) {
      status = OrderStatus.CANCELLED
      paymentStatus = rng() < 0.5 ? PaymentStatus.REFUNDED : PaymentStatus.PENDING
    } else {
      status = OrderStatus.PENDING
      paymentStatus = PaymentStatus.PENDING
    }

    let userId: number
    let shopId: number
    let venueId: number | null = null
    let bookingId: number | null = null
    let shippingProvince = 'TP. Hồ Chí Minh'
    let shippingDistrict: string | null = null
    let shippingFee: bigint
    const itemRows: Array<{
      productId: number
      itemType: OrderItemType
      productName: string
      unitPrice: bigint
      quantity: number
      rentalSlots: number
    }> = []

    if (matchingBooking) {
      usedAuxBookingIds.add(matchingBooking.id)
      const venueObj = venuesWithProducts.find((v) => v.id === matchingBooking.venueId)!
      userId = matchingBooking.userId
      venueId = venueObj.id
      bookingId = matchingBooking.id
      shopId = venueObj.venueProducts[0].product.shopId
      shippingFee = 0n

      const itemCount = randInt(rng, 1, Math.min(2, venueObj.venueProducts.length))
      const lowPriceSaleProducts = venueObj.venueProducts.filter(
        (vp) => (vp.venueSalePrice ?? vp.product.salePrice) < 300_000n && vp.venueStockQty > 0,
      )
      for (let k = 0; k < itemCount; k++) {
        let vp = venueObj.venueProducts[(i + k) % venueObj.venueProducts.length]
        const canRent = vp.rentalStockQty > 0 && vp.rentalPricePerSlot !== null
        const asRental = canRent && (vp.venueStockQty === 0 || rng() < 0.5)
        if (!asRental && (vp.venueSalePrice ?? vp.product.salePrice) >= 500_000n && lowPriceSaleProducts.length > 0 && rng() < 0.85) {
          vp = lowPriceSaleProducts[(i + k) % lowPriceSaleProducts.length]
        }
        const itemType = asRental ? OrderItemType.RENTAL : OrderItemType.SALE
        const unitPrice = asRental
          ? vp.rentalPricePerSlot!
          : vp.venueSalePrice ?? vp.product.salePrice
        const quantity = asRental
          ? randInt(rng, 1, 2)
          : unitPrice >= 500_000n
            ? 1
            : randInt(rng, 1, 3)
        const maxSlots = Math.max(1, matchingBooking.durationHours)
        const rentalSlots = asRental ? randInt(rng, 1, Math.min(2, maxSlots)) : 1
        itemRows.push({
          productId: vp.product.id,
          itemType,
          productName: vp.product.name,
          unitPrice,
          quantity,
          rentalSlots,
        })
      }
    } else {
      const cust = pickOne(rng, customerPool)
      const shop = pickOne(rng, activeShops)
      const shopProducts = allProducts.filter((p) => p.shopId === shop.id)
      const pool = shopProducts.length > 0 ? shopProducts : allProducts
      userId = cust.id
      shopId = shop.id
      shippingProvince = cust.province
      shippingDistrict = cust.district
      shippingFee = 30_000n

      const itemCount = randInt(rng, 1, 2)
      for (let k = 0; k < itemCount; k++) {
        const prod = pickOne(rng, pool)
        itemRows.push({
          productId: prod.id,
          itemType: OrderItemType.SALE,
          productName: prod.name,
          unitPrice: prod.salePrice,
          quantity: randInt(rng, 1, 2),
          rentalSlots: 1,
        })
      }
    }

    const itemsSubTotal = itemRows.reduce(
      (sum, it) => sum + it.unitPrice * BigInt(it.quantity) * BigInt(it.rentalSlots),
      0n,
    )

    let voucherCode: string | null = null
    let voucherDiscount = 0n
    let appliedVoucher: TrackedVoucher | null = null
    if (status !== OrderStatus.CANCELLED && rng() < 0.22) {
      const eligible = trackedVouchers.filter(
        (v) =>
          (v.appliesTo === VoucherAppliesTo.ORDER || v.appliesTo === VoucherAppliesTo.BOTH) &&
          (v.shopId === null || v.shopId === shopId) &&
          v.used < v.limit &&
          itemsSubTotal >= v.minOrderValue,
      )
      if (eligible.length > 0) {
        const picked = pickOne(rng, eligible)
        appliedVoucher = picked
        appliedVoucher.used += 1
        voucherCode = picked.code
        voucherDiscount = computeVoucherDiscount(picked, itemsSubTotal)
      }
    }

    const finalTotal = itemsSubTotal + shippingFee - voucherDiscount
    const netForCommission = itemsSubTotal > voucherDiscount ? itemsSubTotal - voucherDiscount : 0n
    const matchedShopForComm = activeShops.find((s) => s.id === shopId)
    const platformCommission = calculateCommission(
      netForCommission,
      matchedShopForComm ? Number(matchedShopForComm.commissionRate) : 8,
    )
    const matchedCustInfo = customerPool.find((u) => u.id === userId)
    const provider =
      paymentStatus === PaymentStatus.PAID || paymentStatus === PaymentStatus.REFUNDED
        ? rng() < 0.7
          ? PaymentProvider.VIETQR
          : PaymentProvider.INTERNAL_WALLET
        : null

    orderJobSpecs.push({
      createData: {
        orderCode,
        userId,
        shopId,
        venueId,
        bookingId,
        channel: isPickup ? OrderChannel.VENUE_PAGE : OrderChannel.MARKETPLACE,
        voucherCode,
        fulfillmentType: isPickup ? FulfillmentType.PICKUP_AT_VENUE : FulfillmentType.DELIVERY,
        shippingDistrict,
        itemsSubTotal,
        shippingFee,
        voucherDiscount,
        platformCommission,
        finalTotal,
        paymentStatus,
        status,
        deliveryInfo: isPickup
          ? undefined
          : {
              receiverName: matchedCustInfo?.fullName ?? 'Khách hàng DatSanVN',
              phoneNumber: matchedCustInfo?.phoneNumber ?? '0912345678',
              province: shippingProvince,
              district: shippingDistrict ?? 'Quận 1',
              fullAddress: `Địa chỉ giao hàng tại ${shippingDistrict ?? 'Quận 1'}`,
            },
        pickupInfo: isPickup
          ? {
              receiverName: matchedCustInfo?.fullName ?? 'Khách đặt sân',
              phoneNumber: matchedCustInfo?.phoneNumber ?? '0912345678',
              pickupNote: 'Nhận nước và dụng cụ tại quầy sân',
            }
          : undefined,
        sessionId,
        utmSource: utm.utmSource,
        utmMedium: utm.utmMedium,
        utmCampaign: utm.utmCampaign,
        createdAt,
        items: { create: itemRows },
      },
      appliedVoucherId: appliedVoucher?.id ?? null,
      provider,
      paymentStatus,
      finalTotal,
      meta: {
        orderCode,
        userId,
        status,
        paymentStatus,
        sessionId,
        utmSource: utm.utmSource,
        utmMedium: utm.utmMedium,
        utmCampaign: utm.utmCampaign,
        deviceType,
        ipAddress,
        district: matchingBooking?.district ?? shippingDistrict ?? 'Quận 1',
        createdAt,
      },
    })
  }

  await runInBatches(orderJobSpecs, 10, async (job, idx) => {
    const order = await prisma.order.create({
      data: job.createData,
      include: { items: { select: { id: true, productId: true } } },
    })
    createdOrders[idx] = { id: order.id, ...job.meta, items: order.items }
  })

  for (let idx = 0; idx < orderJobSpecs.length; idx++) {
    const job = orderJobSpecs[idx]
    const order = createdOrders[idx]
    if (job.appliedVoucherId !== null) {
      voucherRedemptionsBuffer.push({
        voucherId: job.appliedVoucherId,
        userId: order.userId,
        orderId: order.id,
        createdAt: order.createdAt,
      })
    }
    if (
      job.provider !== null &&
      (job.paymentStatus === PaymentStatus.PAID || job.paymentStatus === PaymentStatus.REFUNDED)
    ) {
      paymentTxBuffer.push({
        userId: order.userId,
        orderId: order.id,
        transactionType: TransactionType.PAYMENT,
        provider: job.provider,
        providerTransId: `HIST-ORD-${order.orderCode}`,
        amount: job.finalTotal,
        checksumSignature: `sig-ord-${order.orderCode}`,
        rawWebhookPayload: JSON.stringify({ code: order.orderCode, amount: job.finalTotal.toString() }),
        status: PaymentStatus.PAID,
        createdAt: new Date(order.createdAt.getTime() + 60_000),
      })
      if (job.paymentStatus === PaymentStatus.REFUNDED) {
        const refundTs = new Date(order.createdAt.getTime() + 25 * 60_000)
        paymentTxBuffer.push({
          userId: order.userId,
          orderId: order.id,
          transactionType: TransactionType.WALLET_REFUND,
          provider: PaymentProvider.INTERNAL_WALLET,
          providerTransId: `REFUND-ORD-${order.orderCode}`,
          amount: job.finalTotal,
          checksumSignature: `sig-ref-ord-${order.orderCode}`,
          rawWebhookPayload: JSON.stringify({ reason: 'ORDER_CANCELLED_REFUND', code: order.orderCode }),
          status: PaymentStatus.PAID,
          createdAt: refundTs,
        })
        auditLogsBuffer.push({
          userId: order.userId,
          actionType: SecurityActionType.WALLET_REFUND,
          ipAddress: order.ipAddress,
          userAgent: 'system-seed-order-refund',
          targetEntity: 'Order',
          targetId: order.id,
          details: `[ORDER_REFUND] Refunded ${job.finalTotal.toString()}đ to User #${order.userId} wallet for cancelled Order ${order.orderCode}`,
          severity: SeverityLevel.INFO,
          createdAt: refundTs,
        })
      }
    }
  }

  // Sync final usedCount on extra vouchers
  await runInBatches(
    trackedVouchers.filter((v) => v.used > 0),
    15,
    (v) =>
      prisma.voucher.update({
        where: { id: v.id },
        data: { usedCount: v.used },
      }),
  )

  if (voucherRedemptionsBuffer.length > 0) {
    await prisma.voucherRedemption.createMany({ data: voucherRedemptionsBuffer })
  }

  // 7. Extra FAILED PaymentTransactions (32) + WALLET_TOPUP (20)
  for (let i = 1; i <= 32; i++) {
    const cust = pickOne(rng, customerPool)
    const errCode = PAYMENT_ERROR_CODES[(i - 1) % PAYMENT_ERROR_CODES.length]
    const dayOffset = -randInt(rng, 1, 178)
    paymentTxBuffer.push({
      userId: cust.id,
      transactionType: TransactionType.PAYMENT,
      provider: PaymentProvider.VIETQR,
      providerTransId: `HIST-FAIL-${String(i).padStart(4, '0')}`,
      amount: BigInt(randInt(rng, 1, 8) * 100_000),
      checksumSignature: `sig-fail-${i}`,
      rawWebhookPayload: JSON.stringify({ error: errCode, attempt: i }),
      status: PaymentStatus.FAILED,
      errorCode: errCode,
      createdAt: daysFromNow(dayOffset, randInt(rng, 7, 22), randInt(rng, 0, 59), baseDate),
    })
  }

  for (let i = 1; i <= 20; i++) {
    const cust = pickOne(rng, customerPool)
    const amt = BigInt(pickOne(rng, [200_000, 500_000, 1_000_000, 2_000_000]))
    const dayOffset = -randInt(rng, 2, 175)
    const ts = daysFromNow(dayOffset, randInt(rng, 8, 21), randInt(rng, 0, 59), baseDate)
    paymentTxBuffer.push({
      userId: cust.id,
      transactionType: TransactionType.WALLET_TOPUP,
      provider: PaymentProvider.VIETQR,
      providerTransId: `HIST-TOPUP-${String(i).padStart(4, '0')}`,
      amount: amt,
      checksumSignature: `sig-topup-${i}`,
      rawWebhookPayload: JSON.stringify({ content: `NAPVI${cust.id}`, amount: amt.toString() }),
      status: PaymentStatus.PAID,
      createdAt: ts,
    })
    auditLogsBuffer.push({
      userId: cust.id,
      actionType: SecurityActionType.WALLET_TOPUP,
      ipAddress: `14.169.${randInt(rng, 10, 200)}.${randInt(rng, 10, 200)}`,
      userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/131.0.0.0 Mobile',
      targetEntity: 'User',
      targetId: cust.id,
      details: `Wallet top-up ${amt.toString()} VND via VietQR`,
      severity: SeverityLevel.INFO,
      createdAt: ts,
    })
  }

  await prisma.paymentTransaction.createMany({ data: paymentTxBuffer })

  // 8. Reviews (linked booking/order reviews + full product & active venue coverage)
  const completedBookings = createdBookings.filter(
    (b) => b.status === BookingStatus.COMPLETED || b.status === BookingStatus.CHECKED_IN,
  )
  const completedOrderItems = createdOrders
    .filter((o) => o.status === OrderStatus.COMPLETED)
    .flatMap((o) =>
      o.items.map((it) => ({
        orderItemId: it.id,
        productId: it.productId,
        userId: o.userId,
        createdAt: o.createdAt,
      })),
    )

  const reviewsBuffer: SeedReviewRow[] = []

  const venueReviewCount = Math.min(50, completedBookings.length)
  for (let i = 0; i < venueReviewCount; i++) {
    const bk = completedBookings[i]
    const rating = pickWeighted(rng, [
      { value: 5, weight: 52 },
      { value: 4, weight: 28 },
      { value: 3, weight: 12 },
      { value: 2, weight: 5 },
      { value: 1, weight: 3 },
    ])
    reviewsBuffer.push({
      userId: bk.userId,
      venueId: bk.venueId,
      bookingId: bk.id,
      rating,
      content: pickReviewComment('venue', rating, rng),
      courtName: bk.courtName,
      partnerReply: rng() < 0.45 ? 'Cảm ơn bạn đã đặt sân và đánh giá! Hẹn gặp lại bạn ở trận tiếp theo.' : null,
      isHidden: i === 48 || i === 49,
      createdAt: new Date(bk.createdAt.getTime() + 24 * 60 * 60_000),
    })
  }

  const productReviewCount = Math.min(30, completedOrderItems.length)
  for (let i = 0; i < productReviewCount; i++) {
    const oi = completedOrderItems[i]
    const rating = pickWeighted(rng, [
      { value: 5, weight: 56 },
      { value: 4, weight: 30 },
      { value: 3, weight: 9 },
      { value: 2, weight: 3 },
      { value: 1, weight: 2 },
    ])
    reviewsBuffer.push({
      userId: oi.userId,
      productId: oi.productId,
      orderItemId: oi.orderItemId,
      rating,
      content: pickReviewComment('product', rating, rng),
      partnerReply: rng() < 0.4 ? 'Cảm ơn bạn đã ủng hộ cửa hàng DatSanVN!' : null,
      isHidden: i === 29,
      createdAt: new Date(oi.createdAt.getTime() + 48 * 60 * 60_000),
    })
  }

  const [existingVenueReviews, existingProductReviews, visibleProductsForReview] =
    await Promise.all([
      prisma.review.groupBy({
        by: ['venueId'],
        where: { venueId: { not: null }, isHidden: false },
        _count: { _all: true },
      }),
      prisma.review.groupBy({
        by: ['productId'],
        where: { productId: { not: null }, isHidden: false },
        _count: { _all: true },
      }),
      prisma.product.findMany({
        where: { status: { not: ProductStatus.HIDDEN } },
        orderBy: { id: 'asc' },
        select: { id: true },
      }),
    ])

  const visibleCountByVenueId = new Map<number, number>(
    existingVenueReviews.map((r) => [r.venueId!, r._count._all]),
  )
  const visibleCountByProductId = new Map<number, number>(
    existingProductReviews.map((r) => [r.productId!, r._count._all]),
  )
  for (const rev of reviewsBuffer) {
    if (rev.isHidden) continue
    if (rev.venueId != null) {
      visibleCountByVenueId.set(rev.venueId, (visibleCountByVenueId.get(rev.venueId) ?? 0) + 1)
    }
    if (rev.productId != null) {
      visibleCountByProductId.set(
        rev.productId,
        (visibleCountByProductId.get(rev.productId) ?? 0) + 1,
      )
    }
  }

  const customerIds = customerPool.map((u) => u.id)
  reviewsBuffer.push(
    ...buildCoverageProductReviews({
      productIds: visibleProductsForReview.map((p) => p.id),
      existingVisibleCountByProductId: visibleCountByProductId,
      customerIds,
      minVisiblePerProduct: 2,
      maxVisiblePerProduct: 4,
      baseDate,
      rng,
    }),
    ...buildCoverageVenueReviews({
      venues: activeVenues.map((v) => ({
        id: v.id,
        courtNames: v.courts.map((c) => c.name),
      })),
      existingVisibleCountByVenueId: visibleCountByVenueId,
      customerIds,
      minVisiblePerVenue: 1,
      maxVisiblePerVenue: 3,
      baseDate,
      rng,
    }),
  )

  if (reviewsBuffer.length > 0) {
    await prisma.review.createMany({ data: reviewsBuffer })
  }

  // Recompute averageRating & reviewCount for EVERY Venue and Product from visible reviews
  const [venueStats, productStats, allVenueIds, allProdIds] = await Promise.all([
    prisma.review.groupBy({
      by: ['venueId'],
      where: { venueId: { not: null }, isHidden: false },
      _avg: { rating: true },
      _count: { _all: true },
    }),
    prisma.review.groupBy({
      by: ['productId'],
      where: { productId: { not: null }, isHidden: false },
      _avg: { rating: true },
      _count: { _all: true },
    }),
    prisma.venue.findMany({ select: { id: true } }),
    prisma.product.findMany({ select: { id: true } }),
  ])

  const venueStatMap = new Map(
    venueStats.map((s) => [s.venueId!, { avg: s._avg.rating ?? 0, count: s._count._all }]),
  )
  await runInBatches(
    buildRatingSyncTargets(
      allVenueIds.map((v) => v.id),
      venueStatMap,
    ),
    15,
    (target) =>
      prisma.venue.update({
        where: { id: target.id },
        data: { averageRating: target.averageRating, reviewCount: target.reviewCount },
      }),
  )

  const productStatMap = new Map(
    productStats.map((s) => [s.productId!, { avg: s._avg.rating ?? 0, count: s._count._all }]),
  )
  await runInBatches(
    buildRatingSyncTargets(
      allProdIds.map((p) => p.id),
      productStatMap,
    ),
    15,
    (target) =>
      prisma.product.update({
        where: { id: target.id },
        data: { averageRating: target.averageRating, reviewCount: target.reviewCount },
      }),
  )

  // 9. Extra SEO Articles (10 articles covering 8+ districts & all 6 sports)
  const seoSeeds: Array<{
    district: string
    sport: SportType
    title: string
    slug: string
    img: string
    daysAgo: number
  }> = [
    { district: 'Quận 1', sport: SportType.FOOTBALL, title: 'Cẩm nang thuê sân bóng đá mini gần trung tâm Quận 1', slug: 'cam-nang-thue-san-bong-da-quan-1', img: 'venue-football.png', daysAgo: 155 },
    { district: 'Quận 7', sport: SportType.PICKLEBALL, title: 'Review các cụm sân Pickleball có mái che tại Quận 7', slug: 'review-san-pickleball-mai-che-quan-7', img: 'venue-pickleball.png', daysAgo: 138 },
    { district: 'Quận Đống Đa', sport: SportType.BADMINTON, title: 'Tổng hợp sân cầu lông đẹp giá tốt khu vực Đống Đa', slug: 'tong-hop-san-cau-long-dong-da', img: 'venue-badminton.png', daysAgo: 120 },
    { district: 'Quận Hoàn Kiếm', sport: SportType.TENNIS, title: 'Địa điểm chơi Tennis buổi sáng lý tưởng quanh Hoàn Kiếm', slug: 'dia-diem-choi-tennis-hoan-kiem', img: 'hero-sports.png', daysAgo: 105 },
    { district: 'TP. Thủ Đức', sport: SportType.BASKETBALL, title: 'Top sân bóng rổ phong trào nổi bật tại TP. Thủ Đức', slug: 'top-san-bong-ro-tp-thu-duc', img: 'hero-sports.png', daysAgo: 90 },
    { district: 'Quận Bình Thạnh', sport: SportType.VOLLEYBALL, title: 'Sân bóng chuyền phong trào cuối tuần tại Bình Thạnh', slug: 'san-bong-chuyen-binh-thanh', img: 'hero-sports.png', daysAgo: 74 },
    { district: 'Quận Cầu Giấy', sport: SportType.FOOTBALL, title: 'Bí kíp săn giờ vàng đặt sân bóng đá 7 người Cầu Giấy', slug: 'san-gio-vang-san-bong-da-cau-giay', img: 'venue-football.png', daysAgo: 58 },
    { district: 'Quận Hải Châu', sport: SportType.BADMINTON, title: 'Danh sách nhà thi đấu cầu lông mát mẻ tại Hải Châu, Đà Nẵng', slug: 'nha-thi-dau-cau-long-hai-chau', img: 'venue-badminton.png', daysAgo: 42 },
    { district: 'Quận 7', sport: SportType.FOOTBALL, title: 'Kinh nghiệm ghép kèo chia tiền VietQR không lo hủy kèo phút chót', slug: 'kinh-nghiem-ghep-keo-chia-tien-vietqr', img: 'hero-sports.png', daysAgo: 28 },
    { district: 'TP. Thủ Đức', sport: SportType.PICKLEBALL, title: 'Hướng dẫn chọn vợt Pickleball Carbon cho người mới chơi', slug: 'huong-dan-chon-vot-pickleball-carbon', img: 'product-pickleball.png', daysAgo: 16 },
  ]

  await prisma.seoArticle.createMany({
    data: seoSeeds.map((a) => ({
      authorId: adminUser.id,
      targetDistrict: a.district,
      sportType: a.sport,
      title: a.title,
      slug: a.slug,
      content: `# ${a.title}\n\nBài viết tổng hợp thông tin thực tế tại **${a.district}**, giúp người chơi dễ dàng so sánh giá thuê theo khung giờ và đặt sân giữ chỗ nhanh qua VietQR trên **DatSanVN**.\n\n## Mẹo tiết kiệm chi phí\n- Tận dụng mã **GIOVANG20** hoặc **SANGSOM25** cho khung giờ sáng 06:00–11:00.\n- Thuê vợt, bóng và đặt nước điện giải ngay tại quầy để tiết kiệm thời gian chuẩn bị.`,
      thumbnailUrl: buildImageUrl(a.img),
      seoMetadata: {
        metaTitle: `${a.title} | DatSanVN`,
        metaDescription: `Thông tin đặt sân và kinh nghiệm chơi tại ${a.district}.`,
      },
      viewCount: randInt(rng, 220, 2400),
      status: ArticleStatus.PUBLISHED,
      publishedAt: daysFromNow(-a.daysAgo, randInt(rng, 8, 17), 0, baseDate),
    })),
  })

  // 10. TrafficEventLog (session-based 5-step funnel: strictly decreasing!)
  const trafficBuffer: Array<{
    userId: number | null
    sessionId: string
    eventType: EventType
    pageUrl: string
    targetEntityType: string | null
    targetEntityId: number | null
    utmSource: string | null
    utmMedium: string | null
    utmCampaign: string | null
    deviceType: string | null
    ipAddress: string
    userLatitude: number | null
    userLongitude: number | null
    searchDistrict: string | null
    isSuspiciousClick: boolean
    createdAt: Date
  }> = []

  // A) Conversion sessions matching every created Booking
  const emittedBookingSessions = new Set<string>()
  for (const bk of createdBookings) {
    emittedBookingSessions.add(bk.sessionId)
    const baseMs = bk.createdAt.getTime()
    const baseFields = {
      userId: bk.userId,
      sessionId: bk.sessionId,
      utmSource: bk.utmSource,
      utmMedium: bk.utmMedium,
      utmCampaign: bk.utmCampaign,
      deviceType: bk.deviceType,
      ipAddress: bk.ipAddress,
      userLatitude: bk.latitude,
      userLongitude: bk.longitude,
      searchDistrict: bk.district,
      isSuspiciousClick: false,
    }
    trafficBuffer.push(
      { ...baseFields, eventType: EventType.PAGE_VIEW, pageUrl: '/', targetEntityType: null, targetEntityId: null, createdAt: new Date(baseMs - 8 * 60_000) },
      { ...baseFields, eventType: EventType.SEARCH_VENUE, pageUrl: `/san?district=${encodeURIComponent(bk.district)}`, targetEntityType: null, targetEntityId: null, createdAt: new Date(baseMs - 7 * 60_000) },
      { ...baseFields, eventType: EventType.VIEW_VENUE, pageUrl: `/san/${bk.venueSlug}`, targetEntityType: 'Venue', targetEntityId: bk.venueId, createdAt: new Date(baseMs - 5 * 60_000) },
      { ...baseFields, eventType: EventType.ADD_TO_CART, pageUrl: `/san/${bk.venueSlug}`, targetEntityType: 'Venue', targetEntityId: bk.venueId, createdAt: new Date(baseMs - 3 * 60_000) },
      { ...baseFields, eventType: EventType.BEGIN_CHECKOUT, pageUrl: '/shop/checkout', targetEntityType: 'Venue', targetEntityId: bk.venueId, createdAt: new Date(baseMs - 1 * 60_000) },
    )
    if (bk.paymentStatus === PaymentStatus.PAID && bk.status !== BookingStatus.CANCELLED) {
      trafficBuffer.push({
        ...baseFields,
        eventType: EventType.BOOKING_CREATED,
        pageUrl: `/tai-khoan/bookings/${bk.bookingCode}`,
        targetEntityType: 'Booking',
        targetEntityId: bk.id,
        createdAt: bk.createdAt,
      })
    }
  }

  // B) Conversion sessions matching standalone Orders
  for (const ord of createdOrders) {
    const isPaidOrder =
      ord.paymentStatus === PaymentStatus.PAID && ord.status !== OrderStatus.CANCELLED
    const matchedLoc =
      CITY_LOCATIONS.find(
        (c) => c.district.toLowerCase() === ord.district.toLowerCase(),
      ) ?? CITY_LOCATIONS[0]
    if (emittedBookingSessions.has(ord.sessionId)) {
      if (isPaidOrder) {
        trafficBuffer.push({
          userId: ord.userId,
          sessionId: ord.sessionId,
          eventType: EventType.PURCHASE,
          pageUrl: `/tai-khoan/orders`,
          targetEntityType: 'Order',
          targetEntityId: ord.id,
          utmSource: ord.utmSource,
          utmMedium: ord.utmMedium,
          utmCampaign: ord.utmCampaign,
          deviceType: ord.deviceType,
          ipAddress: ord.ipAddress,
          userLatitude: matchedLoc.lat,
          userLongitude: matchedLoc.lng,
          searchDistrict: ord.district,
          isSuspiciousClick: false,
          createdAt: ord.createdAt,
        })
      }
      continue
    }
    const baseMs = ord.createdAt.getTime()
    const prodId = ord.items[0]?.productId ?? allProducts[0]?.id ?? null
    const baseFields = {
      userId: ord.userId,
      sessionId: ord.sessionId,
      utmSource: ord.utmSource,
      utmMedium: ord.utmMedium,
      utmCampaign: ord.utmCampaign,
      deviceType: ord.deviceType,
      ipAddress: ord.ipAddress,
      userLatitude: matchedLoc.lat,
      userLongitude: matchedLoc.lng,
      searchDistrict: ord.district,
      isSuspiciousClick: false,
    }
    trafficBuffer.push(
      { ...baseFields, eventType: EventType.PAGE_VIEW, pageUrl: '/shop', targetEntityType: null, targetEntityId: null, createdAt: new Date(baseMs - 9 * 60_000) },
      { ...baseFields, eventType: EventType.VIEW_PRODUCT, pageUrl: '/shop', targetEntityType: 'Product', targetEntityId: prodId, createdAt: new Date(baseMs - 6 * 60_000) },
      { ...baseFields, eventType: EventType.ADD_TO_CART, pageUrl: '/shop/cart', targetEntityType: 'Product', targetEntityId: prodId, createdAt: new Date(baseMs - 4 * 60_000) },
      { ...baseFields, eventType: EventType.BEGIN_CHECKOUT, pageUrl: '/shop/checkout', targetEntityType: 'Order', targetEntityId: ord.id, createdAt: new Date(baseMs - 2 * 60_000) },
    )
    if (isPaidOrder) {
      trafficBuffer.push({
        ...baseFields,
        eventType: EventType.PURCHASE,
        pageUrl: '/tai-khoan/orders',
        targetEntityType: 'Order',
        targetEntityId: ord.id,
        createdAt: ord.createdAt,
      })
    }
  }

  // C) Non-converting browsing sessions (funnel drop-off!)
  const BROWSING_SESSIONS = 950
  for (let i = 1; i <= BROWSING_SESSIONS; i++) {
    const dayOffset = pickHistoricalDayOffset(rng, baseDate)
    const startTs = daysFromNow(dayOffset, randInt(rng, 7, 22), randInt(rng, 0, 50), baseDate)
    const baseMs = startTs.getTime()
    const utm = pickUtmMeta(rng)
    const loc = pickOne(rng, CITY_LOCATIONS)
    const deviceType = pickWeighted(rng, DEVICE_WEIGHTS)
    const ipAddress = `113.161.${randInt(rng, 10, 240)}.${randInt(rng, 10, 250)}`
    const sessionId = `sess-browse-${String(i).padStart(4, '0')}`
    const userId = rng() < 0.4 ? pickOne(rng, customerPool).id : null
    const baseFields = {
      userId,
      sessionId,
      utmSource: utm.utmSource,
      utmMedium: utm.utmMedium,
      utmCampaign: utm.utmCampaign,
      deviceType,
      ipAddress,
      userLatitude: loc.lat,
      userLongitude: loc.lng,
      searchDistrict: loc.district,
      isSuspiciousClick: false,
    }

    trafficBuffer.push({
      ...baseFields,
      eventType: EventType.PAGE_VIEW,
      pageUrl: '/',
      targetEntityType: null,
      targetEntityId: null,
      createdAt: startTs,
    })

    if (rng() < 0.6) {
      trafficBuffer.push({
        ...baseFields,
        eventType: EventType.SEARCH_VENUE,
        pageUrl: `/san?district=${encodeURIComponent(loc.district)}`,
        targetEntityType: null,
        targetEntityId: null,
        createdAt: new Date(baseMs + 60_000),
      })
    }

    const dropRoll = rng()
    if (dropRoll < 0.42) {
      // Bounce at PAGE_VIEW
      continue
    }

    const viewVenue = rng() < 0.65
    if (viewVenue) {
      const v = pickOne(rng, activeVenues)
      trafficBuffer.push({
        ...baseFields,
        eventType: EventType.VIEW_VENUE,
        pageUrl: `/san/${v.slug}`,
        targetEntityType: 'Venue',
        targetEntityId: v.id,
        createdAt: new Date(baseMs + 2 * 60_000),
      })
    } else {
      const p = pickOne(rng, allProducts)
      trafficBuffer.push({
        ...baseFields,
        eventType: EventType.VIEW_PRODUCT,
        pageUrl: '/shop',
        targetEntityType: 'Product',
        targetEntityId: p.id,
        createdAt: new Date(baseMs + 2 * 60_000),
      })
    }

    if (dropRoll < 0.72) {
      // Stop after VIEW_VENUE / VIEW_PRODUCT
      continue
    }

    trafficBuffer.push({
      ...baseFields,
      eventType: EventType.ADD_TO_CART,
      pageUrl: viewVenue ? '/san' : '/shop/cart',
      targetEntityType: null,
      targetEntityId: null,
      createdAt: new Date(baseMs + 4 * 60_000),
    })

    if (dropRoll < 0.88) {
      // Stop at ADD_TO_CART
      continue
    }

    // Abandoned checkout
    trafficBuffer.push({
      ...baseFields,
      eventType: EventType.BEGIN_CHECKOUT,
      pageUrl: '/shop/checkout',
      targetEntityType: null,
      targetEntityId: null,
      createdAt: new Date(baseMs + 6 * 60_000),
    })
  }

  // D) CLICK_REFERRAL events (110 events)
  for (let i = 1; i <= 110; i++) {
    const link = pickOne(rng, referralLinks)
    const loc = pickOne(rng, CITY_LOCATIONS)
    const dayOffset = -randInt(rng, 1, 170)
    trafficBuffer.push({
      userId: null,
      sessionId: `sess-ref-${String(i).padStart(4, '0')}`,
      eventType: EventType.CLICK_REFERRAL,
      pageUrl: `/register?ref=${link.code}`,
      targetEntityType: 'ReferralLink',
      targetEntityId: link.id,
      utmSource: 'referral',
      utmMedium: 'referral',
      utmCampaign: 'member-invite-2026',
      deviceType: pickWeighted(rng, DEVICE_WEIGHTS),
      ipAddress: `171.244.${randInt(rng, 10, 220)}.${randInt(rng, 10, 240)}`,
      userLatitude: loc.lat,
      userLongitude: loc.lng,
      searchDistrict: loc.district,
      isSuspiciousClick: false,
      createdAt: daysFromNow(dayOffset, randInt(rng, 8, 22), randInt(rng, 0, 59), baseDate),
    })
  }

  // E) Click Fraud bursts (4 attacker IPs, ~55 events each = ~220 suspicious clicks)
  const fraudSources = ['tiktok', 'facebook', 'google'] as const
  for (let ipIdx = 0; ipIdx < FRAUD_ATTACKER_IPS.length; ipIdx++) {
    const fraudIp = FRAUD_ATTACKER_IPS[ipIdx]
    const burstCount = 50 + ipIdx * 7
    const dayOffset = -randInt(rng, 3, 90)
    const startTs = daysFromNow(dayOffset, randInt(rng, 1, 4), 10, baseDate)
    for (let k = 0; k < burstCount; k++) {
      trafficBuffer.push({
        userId: null,
        sessionId: `sess-fraud-${ipIdx + 1}-${k + 1}`,
        eventType: EventType.PAGE_VIEW,
        pageUrl: '/san',
        targetEntityType: null,
        targetEntityId: null,
        utmSource: fraudSources[(ipIdx + k) % fraudSources.length],
        utmMedium: 'cpc',
        utmCampaign: 'click-fraud-test',
        deviceType: 'mobile',
        ipAddress: fraudIp,
        userLatitude: 10.7769,
        userLongitude: 106.7009,
        searchDistrict: 'Quận 1',
        isSuspiciousClick: true,
        createdAt: new Date(startTs.getTime() + k * 2_000),
      })
    }
  }

  // E2) Blog read logs linked to 50 historical bookings for /analytics/seo-performance
  const publishedArticles = await prisma.seoArticle.findMany({
    where: { status: ArticleStatus.PUBLISHED },
    select: { id: true, slug: true },
  })
  if (publishedArticles.length > 0) {
    const blogCandidates = createdBookings
      .filter(
        (b) => b.paymentStatus === PaymentStatus.PAID && b.status !== BookingStatus.CANCELLED,
      )
      .slice(0, 50)
    for (let i = 0; i < blogCandidates.length; i++) {
      const bk = blogCandidates[i]
      const art = publishedArticles[i % publishedArticles.length]
      trafficBuffer.push({
        userId: bk.userId,
        sessionId: bk.sessionId,
        eventType: EventType.PAGE_VIEW,
        pageUrl: `/blog/${art.slug}`,
        targetEntityType: 'SeoArticle',
        targetEntityId: art.id,
        utmSource: 'google',
        utmMedium: 'organic',
        utmCampaign: null,
        deviceType: bk.deviceType,
        ipAddress: bk.ipAddress,
        userLatitude: bk.latitude,
        userLongitude: bk.longitude,
        searchDistrict: bk.district,
        isSuspiciousClick: false,
        createdAt: new Date(bk.createdAt.getTime() - 10 * 60_000),
      })
    }
  }

  // Insert traffic logs in parallel chunks to stay memory-friendly
  const TRAFFIC_CHUNK_SIZE = 500
  const trafficChunks: (typeof trafficBuffer)[] = []
  for (let i = 0; i < trafficBuffer.length; i += TRAFFIC_CHUNK_SIZE) {
    trafficChunks.push(trafficBuffer.slice(i, i + TRAFFIC_CHUNK_SIZE))
  }
  await runInBatches(trafficChunks, 4, (chunk) =>
    prisma.trafficEventLog.createMany({ data: chunk }),
  )

  // 11. SecurityAuditLog (~150 entries across 6 months)
  // NOTE: Operational safety events MUST NOT start with "[ADMIN_"!
  for (let i = 0; i < 45; i++) {
    const cust = pickOne(rng, customerPool)
    auditLogsBuffer.push({
      userId: cust.id,
      actionType: SecurityActionType.LOGIN_SUCCESS,
      ipAddress: `14.169.${randInt(rng, 10, 200)}.${randInt(rng, 10, 200)}`,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0',
      targetEntity: 'User',
      targetId: cust.id,
      details: 'User logged in successfully',
      severity: SeverityLevel.INFO,
      createdAt: daysFromNow(-randInt(rng, 1, 178), randInt(rng, 7, 22), randInt(rng, 0, 59), baseDate),
    })
  }
  for (let i = 0; i < 38; i++) {
    const fraudIp = pickOne(rng, FRAUD_ATTACKER_IPS)
    auditLogsBuffer.push({
      userId: null,
      actionType: SecurityActionType.LOGIN_FAILED,
      ipAddress: fraudIp,
      userAgent: 'python-requests/2.32.3',
      targetEntity: 'Auth',
      targetId: null,
      details: `Failed login attempt from suspicious IP (${(i % 5) + 1}/5)`,
      severity: SeverityLevel.WARNING,
      createdAt: daysFromNow(-randInt(rng, 1, 175), randInt(rng, 0, 23), randInt(rng, 0, 59), baseDate),
    })
  }
  for (let i = 0; i < 14; i++) {
    const fraudIp = pickOne(rng, FRAUD_ATTACKER_IPS)
    auditLogsBuffer.push({
      userId: createdExtraUsers[41]?.id ?? null,
      actionType: SecurityActionType.ACCOUNT_LOCKED,
      ipAddress: fraudIp,
      userAgent: 'python-requests/2.32.3',
      targetEntity: 'Auth',
      targetId: createdExtraUsers[41]?.id ?? null,
      details: 'Account temporarily locked after 5 consecutive failed login attempts',
      severity: SeverityLevel.CRITICAL,
      createdAt: daysFromNow(-randInt(rng, 2, 160), randInt(rng, 0, 23), randInt(rng, 0, 59), baseDate),
    })
  }
  for (let i = 0; i < 18; i++) {
    const cust = pickOne(rng, customerPool)
    auditLogsBuffer.push({
      userId: cust.id,
      actionType: SecurityActionType.ABAC_DENIED,
      ipAddress: `171.244.${randInt(rng, 10, 200)}.${randInt(rng, 10, 200)}`,
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0.0.0',
      targetEntity: 'Booking',
      targetId: createdBookings[i % createdBookings.length]?.id ?? null,
      details: 'Unauthorized attempt to access booking belonging to another user',
      severity: SeverityLevel.WARNING,
      createdAt: daysFromNow(-randInt(rng, 1, 170), randInt(rng, 7, 23), randInt(rng, 0, 59), baseDate),
    })
  }
  for (let i = 0; i < 15; i++) {
    auditLogsBuffer.push({
      userId: adminUser.id,
      actionType: pickOne(rng, [
        SecurityActionType.APPROVE_VENUE,
        SecurityActionType.APPROVE_SHOP,
        SecurityActionType.UPDATE_COMMISSION,
        SecurityActionType.HIDE_REVIEW,
      ]),
      ipAddress: '113.161.72.14',
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0',
      targetEntity: 'System',
      targetId: i + 1,
      details: `[ADMIN_AUDIT] Routine admin moderation action #${i + 1}`,
      severity: SeverityLevel.INFO,
      createdAt: daysFromNow(-randInt(rng, 2, 170), randInt(rng, 9, 17), randInt(rng, 0, 59), baseDate),
    })
  }
  await prisma.securityAuditLog.createMany({ data: auditLogsBuffer })

  // 12. Abandoned Carts (4 ACTIVE users, updatedAt > 3h ago, abandonedReminderSentAt: null)
  const threeHoursAgo = new Date(baseDate.getTime() - 4 * 60 * 60 * 1000)
  await Promise.all(
    [0, 1, 2, 3].map((i) => {
      const user = createdExtraUsers[i]
      const prod = allProducts[i % allProducts.length]
      if (!user || !prod) return Promise.resolve()
      const cartPayload = {
        items: [{ productId: prod.id, type: OrderItemType.SALE, quantity: 1 + (i % 2), rentalSlots: 1 }],
        abandonedReminderSentAt: null,
        updatedAt: new Date(threeHoursAgo.getTime() - i * 30 * 60_000),
      }
      return prisma.cart.upsert({
        where: { userId: user.id },
        update: cartPayload,
        create: { userId: user.id, ...cartPayload },
      })
    }),
  )

  // 13. Order lifecycle timestamps (deliveredAt/completedAt), DELIVERED demo orders & ReturnRequests
  const lifecycleRng = createSeededRng(20260431)
  const nowMs = baseDate.getTime()

  const RETURN_REASONS = [
    'Sản phẩm bị lỗi kỹ thuật từ nhà sản xuất',
    'Giao nhầm mẫu mã hoặc màu sắc so với đơn đặt',
    'Sản phẩm bị hư hỏng, móp méo trong quá trình vận chuyển',
    'Kích thước không đúng với mô tả trên trang sản phẩm',
    'Thiếu phụ kiện đi kèm trong hộp hàng',
  ] as const

  const RETURN_DESCRIPTIONS = [
    'Khi mở hộp kiểm tra tôi phát hiện sản phẩm bị trầy xước và có vết nứt nhẹ ở phần viền. Đính kèm ảnh chụp thực tế để shop hỗ trợ kiểm tra.',
    'Shop giao khác màu và thông số so với đơn tôi đã thanh toán. Sản phẩm vẫn còn nguyên tem mác, chưa qua sử dụng.',
    'Hộp đựng bị bóp méo khi giao tới nơi làm ảnh hưởng tới sản phẩm bên trong. Nhờ shop và sàn hỗ trợ hoàn trả giúp tôi.',
    'Hàng nhận về bị sai phiên bản so với ảnh đăng tải trên hệ thống. Tôi đã giữ nguyên bao bì gốc để gửi lại.',
    'Kiểm tra ngay lúc nhận hàng thì thiếu phụ kiện tặng kèm như đã ghi chú trong mô tả sản phẩm.',
  ] as const

  const REJECT_REASONS = [
    'Sản phẩm đã qua sử dụng, không còn tem mác và bao bì gốc theo chính sách đổi trả.',
    'Hình ảnh minh chứng chưa thể hiện rõ lỗi sản phẩm từ phía nhà sản xuất hoặc vận chuyển.',
    'Yêu cầu không kèm bằng chứng thiếu phụ kiện tại thời điểm mở hộp nhận hàng.',
    'Hư hỏng phát sinh do tác động ngoại lực trong quá trình sử dụng sau khi nhận hàng.',
  ] as const

  const RETURN_IMAGE_POOL = [
    buildImageUrl('product-racket.png'),
    buildImageUrl('product-shoes.png'),
    buildImageUrl('product-shuttlecock.png'),
    buildImageUrl('product-pickleball.png'),
  ] as const

  const RETURN_VIDEO_POOL = [
    'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
    'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
  ] as const

  const buildReturnMedia = (useVideo: boolean) => {
    const imgCount = randInt(lifecycleRng, 1, useVideo ? 2 : 3)
    const items: Array<{ mediaUrl: string; mediaType: ReturnMediaType; createdAt?: Date }> = []
    for (let m = 0; m < imgCount; m++) {
      items.push({
        mediaUrl: pickOne(lifecycleRng, RETURN_IMAGE_POOL),
        mediaType: ReturnMediaType.IMAGE,
      })
    }
    if (useVideo) {
      items.push({
        mediaUrl: pickOne(lifecycleRng, RETURN_VIDEO_POOL),
        mediaType: ReturnMediaType.VIDEO,
      })
    }
    return items
  }

  // 13a. Backfill deliveredAt & completedAt for historical COMPLETED + PAID orders
  const historicalCompletedOrders = await prisma.order.findMany({
    where: {
      paymentStatus: PaymentStatus.PAID,
      status: OrderStatus.COMPLETED,
      completedAt: null,
    },
    include: {
      items: {
        orderBy: { id: 'asc' },
        select: {
          id: true,
          itemType: true,
          unitPrice: true,
          quantity: true,
          productName: true,
        },
      },
      shop: { select: { commissionRate: true } },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })

  const updatedHistoricalMeta = new Map<
    number,
    { deliveredAt: Date | null; completedAt: Date }
  >()

  await runInBatches(historicalCompletedOrders, 12, async (order) => {
    const createdMs = order.createdAt.getTime()
    const hasSaleItem = order.items.some((it) => it.itemType === OrderItemType.SALE)

    if (!hasSaleItem) {
      const rentalMs = randInt(lifecycleRng, 2, 5) * 3_600_000
      const completedMs = Math.min(
        Math.max(createdMs, nowMs - 60_000),
        createdMs + rentalMs,
      )
      const completedAt = new Date(completedMs)
      updatedHistoricalMeta.set(order.id, { deliveredAt: null, completedAt })
      await prisma.order.update({
        where: { id: order.id },
        data: { deliveredAt: null, completedAt },
      })
      return
    }

    const cycleHours =
      order.fulfillmentType === FulfillmentType.DELIVERY
        ? randInt(lifecycleRng, 12, 72)
        : randInt(lifecycleRng, 1, 6)
    const maxSafeDeliveredMs = Math.max(createdMs, nowMs - 2 * 60_000)
    const availMs = maxSafeDeliveredMs - createdMs
    const deliveredMs =
      availMs >= 2 * 3_600_000
        ? Math.min(maxSafeDeliveredMs, createdMs + cycleHours * 3_600_000)
        : createdMs + Math.floor(availMs * 0.5)

    const confirmDaysMs = randInt(lifecycleRng, 1, 10) * 24 * 3_600_000
    const maxSafeCompletedMs = Math.max(deliveredMs, nowMs - 60_000)
    const completedMs =
      maxSafeCompletedMs - deliveredMs >= 24 * 3_600_000
        ? Math.min(maxSafeCompletedMs, deliveredMs + confirmDaysMs)
        : deliveredMs + Math.floor((maxSafeCompletedMs - deliveredMs) * 0.8)

    const deliveredAt = new Date(deliveredMs)
    const completedAt = new Date(completedMs)
    updatedHistoricalMeta.set(order.id, { deliveredAt, completedAt })
    await prisma.order.update({
      where: { id: order.id },
      data: { deliveredAt, completedAt },
    })
  })

  // 13b. Create 16 dedicated DELIVERED demo orders (1..8 days ago, within 10-day return window)
  const demoUsers = existingUsers.filter((u) => u.role === UserRole.USER)
  const demoCustomerPool = demoUsers.length > 0 ? demoUsers : customerPool
  const deliveredOrderCount = 16
  const venuesWithSaleProducts = venuesWithProducts.filter((v) =>
    v.venueProducts.some((vp) => vp.venueStockQty > 0),
  )

  interface DeliveredOrderRecord {
    id: number
    orderCode: string
    userId: number
    shopId: number
    commissionRate: number
    fulfillmentType: FulfillmentType
    itemsSubTotal: bigint
    voucherDiscount: bigint
    deliveredAt: Date
    items: Array<{
      id: number
      itemType: OrderItemType
      unitPrice: bigint
      quantity: number
      productName: string
    }>
  }

  const deliveredOrders: DeliveredOrderRecord[] = []
  const dlvPaymentRows: Prisma.PaymentTransactionCreateManyInput[] = []
  const dlvRedemptionRows: Prisma.VoucherRedemptionCreateManyInput[] = []

  for (let i = 1; i <= deliveredOrderCount; i++) {
    const orderCode = `DH26DLV${String(i).padStart(2, '0')}`
    const customer = demoCustomerPool[(i - 1) % demoCustomerPool.length]
    const shop = activeShops[(i - 1) % Math.min(2, activeShops.length)] ?? activeShops[0]
    const isPickup = i >= 13 && venuesWithSaleProducts.length > 0
    const venueObj = isPickup
      ? venuesWithSaleProducts[(i - 13) % venuesWithSaleProducts.length]
      : null

    const daysAgo = 1 + ((i - 1) % 8)
    const deliveredAt = daysFromNow(
      -daysAgo,
      randInt(lifecycleRng, 9, 19),
      randInt(lifecycleRng, 0, 50),
      baseDate,
    )
    const cycleHours = isPickup
      ? randInt(lifecycleRng, 1, 5)
      : randInt(lifecycleRng, 14, 56)
    const createdAt = new Date(deliveredAt.getTime() - cycleHours * 3_600_000)

    const itemRows: Array<{
      productId: number
      itemType: OrderItemType
      productName: string
      unitPrice: bigint
      quantity: number
      rentalSlots: number
    }> = []

    let resolvedShopId = shop.id
    let resolvedCommissionRate = Number(shop.commissionRate)
    if (venueObj) {
      const saleVps = venueObj.venueProducts.filter((vp) => vp.venueStockQty > 0)
      const pickedVp = saleVps[(i - 1) % saleVps.length]
      resolvedShopId = pickedVp.product.shopId
      const matchedShop = activeShops.find((s) => s.id === resolvedShopId)
      if (matchedShop) resolvedCommissionRate = Number(matchedShop.commissionRate)
      itemRows.push({
        productId: pickedVp.product.id,
        itemType: OrderItemType.SALE,
        productName: pickedVp.product.name,
        unitPrice: pickedVp.venueSalePrice ?? pickedVp.product.salePrice,
        quantity: 2,
        rentalSlots: 1,
      })
      if (saleVps.length >= 2) {
        const secondVp = saleVps[i % saleVps.length]
        if (secondVp.product.id !== pickedVp.product.id) {
          itemRows.push({
            productId: secondVp.product.id,
            itemType: OrderItemType.SALE,
            productName: secondVp.product.name,
            unitPrice: secondVp.venueSalePrice ?? secondVp.product.salePrice,
            quantity: 1,
            rentalSlots: 1,
          })
        }
      }
    } else {
      const shopProds = allProducts.filter((p) => p.shopId === resolvedShopId)
      const pool = shopProds.length > 0 ? shopProds : allProducts
      const prodA = pool[(i - 1) % pool.length]
      itemRows.push({
        productId: prodA.id,
        itemType: OrderItemType.SALE,
        productName: prodA.name,
        unitPrice: prodA.salePrice,
        quantity: i % 3 === 0 ? 1 : i % 2 === 0 ? 2 : 3,
        rentalSlots: 1,
      })
      if (i % 2 === 0 && pool.length >= 2) {
        const prodB = pool[i % pool.length]
        if (prodB.id !== prodA.id) {
          itemRows.push({
            productId: prodB.id,
            itemType: OrderItemType.SALE,
            productName: prodB.name,
            unitPrice: prodB.salePrice,
            quantity: 2,
            rentalSlots: 1,
          })
        }
      }
    }

    const itemsSubTotal = itemRows.reduce(
      (sum, it) => sum + it.unitPrice * BigInt(it.quantity),
      0n,
    )
    const shippingFee = isPickup ? 0n : 30_000n

    let voucherCode: string | null = null
    let voucherDiscount = 0n
    let appliedVoucher: TrackedVoucher | null = null
    if (i % 2 === 1) {
      const eligible = trackedVouchers.filter(
        (v) =>
          (v.appliesTo === VoucherAppliesTo.ORDER || v.appliesTo === VoucherAppliesTo.BOTH) &&
          (v.shopId === null || v.shopId === resolvedShopId) &&
          v.used < v.limit &&
          itemsSubTotal >= v.minOrderValue,
      )
      if (eligible.length > 0) {
        const picked = pickOne(lifecycleRng, eligible)
        picked.used += 1
        appliedVoucher = picked
        voucherCode = picked.code
        voucherDiscount = computeVoucherDiscount(picked, itemsSubTotal)
      }
    }

    const finalTotal = itemsSubTotal + shippingFee - voucherDiscount
    const netOriginal = itemsSubTotal > voucherDiscount ? itemsSubTotal - voucherDiscount : 0n
    const platformCommission = calculateCommission(netOriginal, resolvedCommissionRate)
    const loc = CITY_LOCATIONS[(i - 1) % CITY_LOCATIONS.length]
    const utm = pickUtmMeta(lifecycleRng)
    const provider = i % 3 === 0 ? PaymentProvider.INTERNAL_WALLET : PaymentProvider.VIETQR

    const createdOrder = await prisma.order.create({
      data: {
        orderCode,
        userId: customer.id,
        shopId: resolvedShopId,
        venueId: venueObj ? venueObj.id : null,
        bookingId: null,
        channel: isPickup ? OrderChannel.VENUE_PAGE : OrderChannel.MARKETPLACE,
        voucherCode,
        fulfillmentType: isPickup ? FulfillmentType.PICKUP_AT_VENUE : FulfillmentType.DELIVERY,
        shippingDistrict: isPickup ? null : loc.district,
        itemsSubTotal,
        shippingFee,
        voucherDiscount,
        platformCommission,
        finalTotal,
        paymentStatus: PaymentStatus.PAID,
        status: OrderStatus.DELIVERED,
        deliveryInfo: isPickup
          ? undefined
          : {
              receiverName: customer.fullName,
              phoneNumber: customer.phoneNumber,
              province: loc.province,
              district: loc.district,
              fullAddress: `Số ${10 + i * 3} Đường Thể thao, ${loc.district}, ${loc.province}`,
            },
        pickupInfo: isPickup
          ? {
              receiverName: customer.fullName,
              phoneNumber: customer.phoneNumber,
              pickupNote: 'Đã nhận sản phẩm mua tại quầy sân',
            }
          : undefined,
        sessionId: `sess-dlv-${orderCode.toLowerCase()}`,
        utmSource: utm.utmSource,
        utmMedium: utm.utmMedium,
        utmCampaign: utm.utmCampaign,
        deliveredAt,
        completedAt: null,
        createdAt,
        items: { create: itemRows },
      },
      include: {
        items: {
          select: {
            id: true,
            itemType: true,
            unitPrice: true,
            quantity: true,
            productName: true,
          },
        },
      },
    })

    deliveredOrders.push({
      id: createdOrder.id,
      orderCode: createdOrder.orderCode,
      userId: createdOrder.userId,
      shopId: createdOrder.shopId,
      commissionRate: resolvedCommissionRate,
      fulfillmentType: createdOrder.fulfillmentType,
      itemsSubTotal: createdOrder.itemsSubTotal,
      voucherDiscount: createdOrder.voucherDiscount,
      deliveredAt,
      items: createdOrder.items,
    })

    if (appliedVoucher) {
      dlvRedemptionRows.push({
        voucherId: appliedVoucher.id,
        userId: createdOrder.userId,
        orderId: createdOrder.id,
        createdAt,
      })
    }

    dlvPaymentRows.push({
      userId: createdOrder.userId,
      orderId: createdOrder.id,
      transactionType: TransactionType.PAYMENT,
      provider,
      providerTransId: `HIST-DLV-${createdOrder.orderCode}`,
      amount: finalTotal,
      checksumSignature: `sig-dlv-${createdOrder.orderCode}`,
      rawWebhookPayload: JSON.stringify({
        code: createdOrder.orderCode,
        amount: finalTotal.toString(),
      }),
      status: PaymentStatus.PAID,
      createdAt: new Date(createdAt.getTime() + 60_000),
    })
  }

  if (dlvPaymentRows.length > 0) {
    await prisma.paymentTransaction.createMany({ data: dlvPaymentRows })
  }
  if (dlvRedemptionRows.length > 0) {
    await prisma.voucherRedemption.createMany({ data: dlvRedemptionRows })
    await runInBatches(
      trackedVouchers.filter((v) => v.used > 0),
      15,
      (v) => prisma.voucher.update({ where: { id: v.id }, data: { usedCount: v.used } }),
    )
  }

  // 13c. Create 27 ReturnRequests (7 PENDING, 12 REFUNDED, 5 REJECTED, 3 CANCELLED)
  const reviewedRows = await prisma.review.findMany({
    where: { orderItemId: { not: null } },
    select: { orderItemId: true },
  })
  const reviewedOrderItemIds = new Set(
    reviewedRows.map((r) => r.orderItemId).filter((id): id is number => id !== null),
  )

  const activeQtyByItemId = new Map<number, number>()
  const refundedGrossByOrderId = new Map<number, bigint>()
  const refundedAmtByOrderId = new Map<number, bigint>()
  const refundPaymentRows: Prisma.PaymentTransactionCreateManyInput[] = []
  const refundAuditRows: Prisma.SecurityAuditLogCreateManyInput[] = []

  const getSafeTimestampBetween = (startMs: number, endMs: number, offsetMs: number): Date => {
    const safeEnd = Math.max(startMs, Math.min(endMs, nowMs - 60_000))
    return new Date(Math.min(safeEnd, startMs + Math.max(0, offsetMs)))
  }

  const recordRefundSideEffects = (params: {
    returnRequestId: number
    orderId: number
    orderCode: string
    userId: number
    refundAmount: bigint
    reason: string
    resolvedAt: Date
  }) => {
    if (params.refundAmount <= 0n) return
    refundPaymentRows.push({
      userId: params.userId,
      orderId: params.orderId,
      transactionType: TransactionType.WALLET_REFUND,
      provider: PaymentProvider.INTERNAL_WALLET,
      providerTransId: `REFUND-RET-${params.returnRequestId}`,
      amount: params.refundAmount,
      checksumSignature: 'system-internal-return-refund',
      rawWebhookPayload: JSON.stringify({
        event: 'RETURN_REFUND',
        returnRequestId: params.returnRequestId,
        orderId: params.orderId,
        orderCode: params.orderCode,
        reason: params.reason,
      }),
      status: PaymentStatus.PAID,
      createdAt: params.resolvedAt,
    })
    refundAuditRows.push({
      userId: params.userId,
      actionType: SecurityActionType.WALLET_REFUND,
      ipAddress: '127.0.0.1',
      userAgent: 'system-seed-return-refund',
      targetEntity: 'ReturnRequest',
      targetId: params.returnRequestId,
      details: `[RETURN_REFUND] Refunded ${params.refundAmount.toString()}đ to User #${params.userId} wallet for ReturnRequest #${params.returnRequestId} (Order ${params.orderCode})`,
      severity: SeverityLevel.INFO,
      createdAt: params.resolvedAt,
    })
  }

  const syncOrderCommission = async (
    orderId: number,
    itemsSubTotal: bigint,
    voucherDiscount: bigint,
    commissionRate: number,
  ) => {
    const refundedAmt = refundedAmtByOrderId.get(orderId) ?? 0n
    const netOriginal = itemsSubTotal > voucherDiscount ? itemsSubTotal - voucherDiscount : 0n
    const remainingNet = netOriginal > refundedAmt ? netOriginal - refundedAmt : 0n
    const nextCommission =
      remainingNet > 0n ? calculateCommission(remainingNet, commissionRate) : 0n
    await prisma.order.update({
      where: { id: orderId },
      data: { platformCommission: nextCommission },
    })
  }

  // (i) 7 PENDING requests on DELIVERED demo orders (1..7)
  for (let i = 0; i < 7 && i < deliveredOrders.length; i++) {
    const ord = deliveredOrders[i]
    const item = ord.items[0]
    const returnQty = i % 2 === 0 && item.quantity > 1 ? 1 : item.quantity
    const alreadyGross = refundedGrossByOrderId.get(ord.id) ?? 0n
    const alreadyRefunded = refundedAmtByOrderId.get(ord.id) ?? 0n
    const estimatedRefund = calculateReturnRefundAmount({
      itemsSubTotal: ord.itemsSubTotal,
      voucherDiscount: ord.voucherDiscount,
      grossReturn: item.unitPrice * BigInt(returnQty),
      alreadyReturnedGross: alreadyGross,
      alreadyRefunded,
    })
    const reqCreatedAt = getSafeTimestampBetween(
      ord.deliveredAt.getTime(),
      nowMs - 30 * 60_000,
      randInt(lifecycleRng, 2, 18) * 3_600_000,
    )
    const mediaList = buildReturnMedia(i === 0 || i === 3).map((m) => ({
      ...m,
      createdAt: reqCreatedAt,
    }))
    await prisma.returnRequest.create({
      data: {
        orderItemId: item.id,
        quantity: returnQty,
        reason: RETURN_REASONS[i % RETURN_REASONS.length],
        description: RETURN_DESCRIPTIONS[i % RETURN_DESCRIPTIONS.length],
        status: ReturnStatus.PENDING,
        refundAmount: estimatedRefund,
        restock: false,
        createdAt: reqCreatedAt,
        media: { create: mediaList },
      },
    })
    activeQtyByItemId.set(item.id, (activeQtyByItemId.get(item.id) ?? 0) + returnQty)
  }

  // (ii) 3 REFUNDED partial requests on DELIVERED orders (indices 7, 8, 9 -> orders stay DELIVERED)
  for (let j = 0; j < 3; j++) {
    const ord = deliveredOrders[7 + j]
    if (!ord) continue
    const item = ord.items[0]
    const availQty = item.quantity - (activeQtyByItemId.get(item.id) ?? 0)
    if (availQty <= 0) continue
    const returnQty = availQty > 1 ? 1 : availQty
    const grossReturn = item.unitPrice * BigInt(returnQty)
    const alreadyGross = refundedGrossByOrderId.get(ord.id) ?? 0n
    const alreadyRefunded = refundedAmtByOrderId.get(ord.id) ?? 0n
    const refundAmount = calculateReturnRefundAmount({
      itemsSubTotal: ord.itemsSubTotal,
      voucherDiscount: ord.voucherDiscount,
      grossReturn,
      alreadyReturnedGross: alreadyGross,
      alreadyRefunded,
    })
    const reqCreatedAt = getSafeTimestampBetween(
      ord.deliveredAt.getTime(),
      nowMs - 10 * 60_000,
      randInt(lifecycleRng, 2, 12) * 3_600_000,
    )
    const resolvedAt = getSafeTimestampBetween(
      reqCreatedAt.getTime(),
      nowMs - 60_000,
      randInt(lifecycleRng, 1, 8) * 3_600_000,
    )
    const reason = RETURN_REASONS[(j + 1) % RETURN_REASONS.length]
    const rr = await prisma.$transaction(async (tx) => {
      const created = await tx.returnRequest.create({
        data: {
          orderItemId: item.id,
          quantity: returnQty,
          reason,
          description: RETURN_DESCRIPTIONS[(j + 1) % RETURN_DESCRIPTIONS.length],
          status: ReturnStatus.REFUNDED,
          refundAmount,
          restock: j % 2 === 0,
          createdAt: reqCreatedAt,
          resolvedAt,
          media: {
            create: buildReturnMedia(j === 1).map((m) => ({
              ...m,
              createdAt: reqCreatedAt,
            })),
          },
        },
      })
      if (refundAmount > 0n) {
        await tx.user.update({
          where: { id: ord.userId },
          data: { walletBalance: { increment: refundAmount } },
        })
      }
      return created
    })
    activeQtyByItemId.set(item.id, (activeQtyByItemId.get(item.id) ?? 0) + returnQty)
    refundedGrossByOrderId.set(ord.id, alreadyGross + grossReturn)
    refundedAmtByOrderId.set(ord.id, alreadyRefunded + refundAmount)
    await syncOrderCommission(
      ord.id,
      ord.itemsSubTotal,
      ord.voucherDiscount,
      ord.commissionRate,
    )
    recordRefundSideEffects({
      returnRequestId: rr.id,
      orderId: ord.id,
      orderCode: ord.orderCode,
      userId: ord.userId,
      refundAmount,
      reason,
      resolvedAt,
    })
  }

  // (iii) 9 REFUNDED requests on historical COMPLETED orders spread across 6 months
  // Strictly follow trigger order: DELIVERED -> INSERT ReturnRequest (REFUNDED) -> COMPLETED
  const histSaleCandidates = historicalCompletedOrders.filter((ord) => {
    const meta = updatedHistoricalMeta.get(ord.id)
    if (!meta?.deliveredAt) return false
    return ord.items.some(
      (it) =>
        it.itemType === OrderItemType.SALE && !reviewedOrderItemIds.has(it.id),
    )
  })
  const pickEvenly = <T,>(arr: T[], count: number): T[] => {
    if (arr.length <= count) return arr
    const step = arr.length / count
    return Array.from({ length: count }, (_, idx) => arr[Math.floor(idx * step)])
  }
  const histRefundTargets = pickEvenly(histSaleCandidates, 9)
  const usedHistOrderIds = new Set<number>()

  for (let idx = 0; idx < histRefundTargets.length; idx++) {
    const ord = histRefundTargets[idx]
    usedHistOrderIds.add(ord.id)
    const meta = updatedHistoricalMeta.get(ord.id)!
    const deliveredAt = meta.deliveredAt!
    const completedAt = meta.completedAt
    const item = ord.items.find(
      (it) =>
        it.itemType === OrderItemType.SALE && !reviewedOrderItemIds.has(it.id),
    )
    if (!item) continue
    const returnQty = idx % 2 === 0 && item.quantity > 1 ? 1 : item.quantity
    const grossReturn = item.unitPrice * BigInt(returnQty)
    const alreadyGross = refundedGrossByOrderId.get(ord.id) ?? 0n
    const alreadyRefunded = refundedAmtByOrderId.get(ord.id) ?? 0n
    const refundAmount = calculateReturnRefundAmount({
      itemsSubTotal: ord.itemsSubTotal,
      voucherDiscount: ord.voucherDiscount,
      grossReturn,
      alreadyReturnedGross: alreadyGross,
      alreadyRefunded,
    })

    const windowSpanMs = Math.max(0, completedAt.getTime() - deliveredAt.getTime())
    const reqCreatedAt = getSafeTimestampBetween(
      deliveredAt.getTime(),
      completedAt.getTime(),
      Math.floor(windowSpanMs * 0.25),
    )
    const resolvedAt = getSafeTimestampBetween(
      reqCreatedAt.getTime(),
      completedAt.getTime(),
      Math.floor(windowSpanMs * 0.45),
    )
    const reason = RETURN_REASONS[idx % RETURN_REASONS.length]

    // Execute A -> B -> C atomically so a failure never leaves the order stuck in DELIVERED
    const rr = await prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: ord.id },
        data: { status: OrderStatus.DELIVERED, deliveredAt, completedAt: null },
      })

      const createdReturn = await tx.returnRequest.create({
        data: {
          orderItemId: item.id,
          quantity: returnQty,
          reason,
          description: RETURN_DESCRIPTIONS[idx % RETURN_DESCRIPTIONS.length],
          status: ReturnStatus.REFUNDED,
          refundAmount,
          restock: idx % 2 === 0,
          createdAt: reqCreatedAt,
          resolvedAt,
          media: {
            create: buildReturnMedia(idx === 2 || idx === 6).map((m) => ({
              ...m,
              createdAt: reqCreatedAt,
            })),
          },
        },
      })

      const netOriginal =
        ord.itemsSubTotal > ord.voucherDiscount ? ord.itemsSubTotal - ord.voucherDiscount : 0n
      const totalRefunded = alreadyRefunded + refundAmount
      const remainingNet = netOriginal > totalRefunded ? netOriginal - totalRefunded : 0n
      const nextCommission =
        remainingNet > 0n
          ? calculateCommission(remainingNet, Number(ord.shop.commissionRate))
          : 0n
      await tx.order.update({
        where: { id: ord.id },
        data: {
          status: OrderStatus.COMPLETED,
          deliveredAt,
          completedAt,
          platformCommission: nextCommission,
        },
      })

      if (refundAmount > 0n) {
        await tx.user.update({
          where: { id: ord.userId },
          data: { walletBalance: { increment: refundAmount } },
        })
      }

      return createdReturn
    })

    activeQtyByItemId.set(item.id, (activeQtyByItemId.get(item.id) ?? 0) + returnQty)
    refundedGrossByOrderId.set(ord.id, alreadyGross + grossReturn)
    refundedAmtByOrderId.set(ord.id, alreadyRefunded + refundAmount)

    recordRefundSideEffects({
      returnRequestId: rr.id,
      orderId: ord.id,
      orderCode: ord.orderCode,
      userId: ord.userId,
      refundAmount,
      reason,
      resolvedAt,
    })
  }

  // (iv) 5 REJECTED requests (2 on DELIVERED demo orders, 3 on historical COMPLETED orders)
  const remainingHistCandidates = histSaleCandidates.filter(
    (ord) => !usedHistOrderIds.has(ord.id),
  )
  const rejHistTargets = pickEvenly(remainingHistCandidates, 3)

  for (let i = 0; i < 2; i++) {
    const ord = deliveredOrders[10 + i]
    if (!ord) continue
    const item = ord.items[0]
    const reqCreatedAt = getSafeTimestampBetween(
      ord.deliveredAt.getTime(),
      nowMs - 10 * 60_000,
      randInt(lifecycleRng, 2, 12) * 3_600_000,
    )
    const resolvedAt = getSafeTimestampBetween(
      reqCreatedAt.getTime(),
      nowMs - 60_000,
      randInt(lifecycleRng, 2, 10) * 3_600_000,
    )
    await prisma.returnRequest.create({
      data: {
        orderItemId: item.id,
        quantity: 1,
        reason: RETURN_REASONS[(i + 2) % RETURN_REASONS.length],
        description: RETURN_DESCRIPTIONS[(i + 2) % RETURN_DESCRIPTIONS.length],
        status: ReturnStatus.REJECTED,
        refundAmount: 0n,
        rejectReason: REJECT_REASONS[i % REJECT_REASONS.length],
        restock: false,
        createdAt: reqCreatedAt,
        resolvedAt,
        media: {
          create: buildReturnMedia(false).map((m) => ({
            ...m,
            createdAt: reqCreatedAt,
          })),
        },
      },
    })
  }

  for (let i = 0; i < rejHistTargets.length; i++) {
    const ord = rejHistTargets[i]
    usedHistOrderIds.add(ord.id)
    const meta = updatedHistoricalMeta.get(ord.id)!
    const deliveredAt = meta.deliveredAt!
    const completedAt = meta.completedAt
    const item = ord.items.find(
      (it) => it.itemType === OrderItemType.SALE && !reviewedOrderItemIds.has(it.id),
    )
    if (!item) continue
    const windowSpanMs = Math.max(0, completedAt.getTime() - deliveredAt.getTime())
    const reqCreatedAt = getSafeTimestampBetween(
      deliveredAt.getTime(),
      completedAt.getTime(),
      Math.floor(windowSpanMs * 0.2),
    )
    const resolvedAt = getSafeTimestampBetween(
      reqCreatedAt.getTime(),
      completedAt.getTime(),
      Math.floor(windowSpanMs * 0.5),
    )
    await prisma.returnRequest.create({
      data: {
        orderItemId: item.id,
        quantity: 1,
        reason: RETURN_REASONS[(i + 3) % RETURN_REASONS.length],
        description: RETURN_DESCRIPTIONS[(i + 3) % RETURN_DESCRIPTIONS.length],
        status: ReturnStatus.REJECTED,
        refundAmount: 0n,
        rejectReason: REJECT_REASONS[(i + 2) % REJECT_REASONS.length],
        restock: false,
        createdAt: reqCreatedAt,
        resolvedAt,
        media: {
          create: buildReturnMedia(false).map((m) => ({
            ...m,
            createdAt: reqCreatedAt,
          })),
        },
      },
    })
  }

  // (v) 3 CANCELLED requests (2 on DELIVERED demo orders, 1 on historical COMPLETED order)
  for (let i = 0; i < 2; i++) {
    const ord = deliveredOrders[12 + i]
    if (!ord) continue
    const item = ord.items[0]
    const reqCreatedAt = getSafeTimestampBetween(
      ord.deliveredAt.getTime(),
      nowMs - 10 * 60_000,
      randInt(lifecycleRng, 2, 10) * 3_600_000,
    )
    const resolvedAt = getSafeTimestampBetween(
      reqCreatedAt.getTime(),
      nowMs - 60_000,
      randInt(lifecycleRng, 1, 6) * 3_600_000,
    )
    await prisma.returnRequest.create({
      data: {
        orderItemId: item.id,
        quantity: 1,
        reason: RETURN_REASONS[(i + 4) % RETURN_REASONS.length],
        description: RETURN_DESCRIPTIONS[(i + 4) % RETURN_DESCRIPTIONS.length],
        status: ReturnStatus.CANCELLED,
        refundAmount: 0n,
        restock: false,
        createdAt: reqCreatedAt,
        resolvedAt,
        media: {
          create: buildReturnMedia(false).map((m) => ({
            ...m,
            createdAt: reqCreatedAt,
          })),
        },
      },
    })
  }

  const cancelHistOrd = remainingHistCandidates.find(
    (ord) => !usedHistOrderIds.has(ord.id),
  )
  if (cancelHistOrd) {
    const meta = updatedHistoricalMeta.get(cancelHistOrd.id)!
    const deliveredAt = meta.deliveredAt!
    const completedAt = meta.completedAt
    const item = cancelHistOrd.items.find(
      (it) => it.itemType === OrderItemType.SALE && !reviewedOrderItemIds.has(it.id),
    )
    if (item) {
      const windowSpanMs = Math.max(0, completedAt.getTime() - deliveredAt.getTime())
      const reqCreatedAt = getSafeTimestampBetween(
        deliveredAt.getTime(),
        completedAt.getTime(),
        Math.floor(windowSpanMs * 0.2),
      )
      const resolvedAt = getSafeTimestampBetween(
        reqCreatedAt.getTime(),
        completedAt.getTime(),
        Math.floor(windowSpanMs * 0.4),
      )
      await prisma.returnRequest.create({
        data: {
          orderItemId: item.id,
          quantity: 1,
          reason: RETURN_REASONS[0],
          description: RETURN_DESCRIPTIONS[0],
          status: ReturnStatus.CANCELLED,
          refundAmount: 0n,
          restock: false,
          createdAt: reqCreatedAt,
          resolvedAt,
          media: {
            create: buildReturnMedia(false).map((m) => ({
              ...m,
              createdAt: reqCreatedAt,
            })),
          },
        },
      })
    }
  }

  if (refundPaymentRows.length > 0) {
    await prisma.paymentTransaction.createMany({ data: refundPaymentRows })
  }
  if (refundAuditRows.length > 0) {
    await prisma.securityAuditLog.createMany({ data: refundAuditRows })
  }
}
