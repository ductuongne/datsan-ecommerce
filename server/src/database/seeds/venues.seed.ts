import {
  CourtStatus,
  SportType,
  TimeSlotCategory,
  VenueStatus,
  type Court,
  type Venue,
} from '@/generated/prisma/client'
import { buildImageUrl, timeOfDay, type SeedDbClient } from './helpers'
import type { SeedUsersResult } from './users.seed'

export interface SeedVenuesResult {
  venueHcmFootball: Venue
  venueHcmBadminton: Venue
  venueHanoiPickleball: Venue
  venueDanangMulti: Venue
  venuePending: Venue
  courtFootballA1: Court
  courtFootballB1: Court
  courtBadminton1: Court
  courtBadminton2: Court
  courtBadminton3Maint: Court
  courtPickleball1: Court
  courtPickleball2: Court
  courtDanangPick: Court
  courtDanangBasket: Court
  courtPendingTennis: Court
}

function buildStandardPricingRules(
  offPeakPrice: bigint,
  standardPrice: bigint,
  peakPrice: bigint,
) {
  return [
    {
      category: TimeSlotCategory.OFF_PEAK,
      startTime: '06:00',
      endTime: '11:00',
      pricePerHour: offPeakPrice.toString(),
    },
    {
      category: TimeSlotCategory.STANDARD,
      startTime: '11:00',
      endTime: '17:00',
      pricePerHour: standardPrice.toString(),
    },
    {
      category: TimeSlotCategory.PEAK_HOUR,
      startTime: '17:00',
      endTime: '22:00',
      pricePerHour: peakPrice.toString(),
    },
  ]
}

export async function seedVenues(
  prisma: SeedDbClient,
  users: SeedUsersResult,
): Promise<SeedVenuesResult> {
  const [
    venueHcmFootball,
    venueHcmBadminton,
    venueHanoiPickleball,
    venueDanangMulti,
    venuePending,
  ] = await Promise.all([
    prisma.venue.create({
      data: {
        ownerId: users.partner1.id,
        name: 'Sân bóng Thảo Điền Arena',
        slug: 'san-bong-thao-dien-arena',
        description:
          'Cụm sân cỏ nhân tạo chuẩn FIFA tại trung tâm Thảo Điền, hệ thống đèn LED chống chói, bãi đỗ xe hơi rộng rãi và dịch vụ cho thuê áo tập, bóng thi đấu.',
        phoneNumber: '0902111222',
        province: 'TP. Hồ Chí Minh',
        district: 'TP. Thủ Đức',
        fullAddress: '88 Nguyễn Văn Hưởng, Phường Thảo Điền, TP. Thủ Đức, TP. Hồ Chí Minh',
        latitude: 10.8042,
        longitude: 106.7345,
        openTime: timeOfDay(5, 30),
        closeTime: timeOfDay(23, 0),
        amenities: ['Bãi đỗ xe hơi', 'Phòng thay đồ', 'Căn tin', 'Đèn LED chuẩn FIFA', 'Cho thuê áo tập'],
        imageUrls: [buildImageUrl('venue-football.png'), buildImageUrl('hero-sports.png')],
        commissionRate: 10.0,
        averageRating: 5.0,
        reviewCount: 1,
        seoMetadata: {
          metaTitle: 'Sân bóng Thảo Điền Arena - Đặt sân 5 & 7 người TP. Thủ Đức',
          metaDescription: 'Đặt sân bóng đá cỏ nhân tạo Thảo Điền Arena nhanh chóng, giữ chỗ 10 phút, thanh toán VietQR.',
        },
        status: VenueStatus.ACTIVE,
      },
    }),
    prisma.venue.create({
      data: {
        ownerId: users.partner1.id,
        name: 'CLB Cầu Lông Bình Thạnh Pro',
        slug: 'clb-cau-long-binh-thanh-pro',
        description:
          'Nhà thi đấu cầu lông thảm PVC Yonex đạt chuẩn, trần cao 11m thoáng mát, hỗ trợ thuê vợt và mua cầu lông chính hãng ngay tại quầy.',
        phoneNumber: '0902333444',
        province: 'TP. Hồ Chí Minh',
        district: 'Quận Bình Thạnh',
        fullAddress: '210 Điện Biên Phủ, Phường 17, Quận Bình Thạnh, TP. Hồ Chí Minh',
        latitude: 10.8019,
        longitude: 106.7102,
        openTime: timeOfDay(5, 0),
        closeTime: timeOfDay(23, 0),
        amenities: ['Thảm Yonex', 'Điều hòa', 'Wifi miễn phí', 'Thuê vợt tại sân', 'Căng vợt lấy liền'],
        imageUrls: [buildImageUrl('venue-badminton.png')],
        commissionRate: 10.0,
        averageRating: 5.0,
        reviewCount: 1,
        seoMetadata: {
          metaTitle: 'CLB Cầu Lông Bình Thạnh Pro - Sân thảm chuẩn thi đấu',
          metaDescription: 'Đặt sân cầu lông Bình Thạnh Pro với giá ưu đãi giờ vàng và dịch vụ thuê vợt chuyên nghiệp.',
        },
        status: VenueStatus.ACTIVE,
      },
    }),
    prisma.venue.create({
      data: {
        ownerId: users.partner2.id,
        name: 'Hà Nội Pickleball Club Cầu Giấy',
        slug: 'ha-noi-pickleball-club-cau-giay',
        description:
          'Cụm sân Pickleball có mái che tiêu chuẩn USAPA tại Cầu Giấy, mặt sân Acrylic êm ái, phù hợp cả người mới chơi lẫn thi đấu phong trào.',
        phoneNumber: '0902555666',
        province: 'TP. Hà Nội',
        district: 'Quận Cầu Giấy',
        fullAddress: '102 Trần Thái Tông, Phường Dịch Vọng Hậu, Quận Cầu Giấy, TP. Hà Nội',
        latitude: 21.0308,
        longitude: 105.7896,
        openTime: timeOfDay(6, 0),
        closeTime: timeOfDay(22, 30),
        amenities: ['Mái che toàn phần', 'Mặt sân Acrylic', 'Thuê vợt Carbon', 'Tủ locker'],
        imageUrls: [buildImageUrl('venue-pickleball.png')],
        commissionRate: 10.0,
        averageRating: 0,
        reviewCount: 0,
        seoMetadata: {
          metaTitle: 'Hà Nội Pickleball Club Cầu Giấy - Đặt sân Pickleball mái che',
          metaDescription: 'Đặt sân Pickleball tại Cầu Giấy, Hà Nội. Hỗ trợ ghép kèo và thuê vợt tại sân.',
        },
        status: VenueStatus.ACTIVE,
      },
    }),
    prisma.venue.create({
      data: {
        ownerId: users.partner1.id,
        name: 'Đà Nẵng Sports Hub Hải Châu',
        slug: 'da-nang-sports-hub-hai-chau',
        description:
          'Tổ hợp thể thao đa năng trung tâm Đà Nẵng gồm sân Pickleball và sân Bóng rổ ngoài trời view sông Hàn thoáng mát.',
        phoneNumber: '0902777888',
        province: 'TP. Đà Nẵng',
        district: 'Quận Hải Châu',
        fullAddress: '18 Bạch Đằng, Phường Thạch Thang, Quận Hải Châu, TP. Đà Nẵng',
        latitude: 16.0612,
        longitude: 108.2215,
        openTime: timeOfDay(5, 30),
        closeTime: timeOfDay(22, 30),
        amenities: ['View sông Hàn', 'Nước uống miễn phí', 'Bãi giữ xe', 'Khu vực nghỉ ngơi'],
        imageUrls: [buildImageUrl('hero-sports.png'), buildImageUrl('venue-pickleball.png')],
        commissionRate: 12.0,
        averageRating: 0,
        reviewCount: 0,
        seoMetadata: {
          metaTitle: 'Đà Nẵng Sports Hub Hải Châu - Sân Pickleball & Bóng rổ',
          metaDescription: 'Đặt sân Pickleball và bóng rổ tại trung tâm Hải Châu, Đà Nẵng.',
        },
        status: VenueStatus.ACTIVE,
      },
    }),
    prisma.venue.create({
      data: {
        ownerId: users.partner2.id,
        name: 'Sân Tennis Tây Hồ View',
        slug: 'san-tennis-tay-ho-view',
        description:
          'Cụm sân Tennis mặt cứng tiêu chuẩn quốc tế gần Hồ Tây, đang chờ Admin phê duyệt để mở đặt lịch trực tuyến.',
        phoneNumber: '0902999000',
        province: 'TP. Hà Nội',
        district: 'Quận Tây Hồ',
        fullAddress: '55 Quảng An, Phường Quảng An, Quận Tây Hồ, TP. Hà Nội',
        latitude: 21.0695,
        longitude: 105.8184,
        openTime: timeOfDay(6, 0),
        closeTime: timeOfDay(22, 0),
        amenities: ['Mặt sân cứng US Open', 'Đèn cao áp', 'Phòng tắm nóng lạnh'],
        imageUrls: [buildImageUrl('hero-sports.png')],
        commissionRate: 10.0,
        averageRating: 0,
        reviewCount: 0,
        seoMetadata: {},
        status: VenueStatus.PENDING,
      },
    }),
  ])

  const [
    courtFootballA1,
    courtFootballB1,
    courtBadminton1,
    courtBadminton2,
    courtBadminton3Maint,
    courtPickleball1,
    courtPickleball2,
    courtDanangPick,
    courtDanangBasket,
    courtPendingTennis,
  ] = await Promise.all([
    prisma.court.create({
      data: {
        venueId: venueHcmFootball.id,
        sportType: SportType.FOOTBALL,
        name: 'Sân 7 người A1',
        surfaceType: 'Cỏ nhân tạo FIFA Quality',
        isIndoor: false,
        basePricePerHour: 450_000n,
        pricingRules: buildStandardPricingRules(320_000n, 400_000n, 450_000n),
        status: CourtStatus.AVAILABLE,
      },
    }),
    prisma.court.create({
      data: {
        venueId: venueHcmFootball.id,
        sportType: SportType.FOOTBALL,
        name: 'Sân 5 người B1',
        surfaceType: 'Cỏ nhân tạo cao cấp',
        isIndoor: false,
        basePricePerHour: 300_000n,
        pricingRules: buildStandardPricingRules(220_000n, 280_000n, 320_000n),
        status: CourtStatus.AVAILABLE,
      },
    }),
    prisma.court.create({
      data: {
        venueId: venueHcmBadminton.id,
        sportType: SportType.BADMINTON,
        name: 'Sân thảm Yonex #1',
        surfaceType: 'Thảm PVC Yonex',
        isIndoor: true,
        basePricePerHour: 120_000n,
        pricingRules: buildStandardPricingRules(90_000n, 120_000n, 150_000n),
        status: CourtStatus.AVAILABLE,
      },
    }),
    prisma.court.create({
      data: {
        venueId: venueHcmBadminton.id,
        sportType: SportType.BADMINTON,
        name: 'Sân thảm Yonex #2',
        surfaceType: 'Thảm PVC Yonex',
        isIndoor: true,
        basePricePerHour: 120_000n,
        pricingRules: buildStandardPricingRules(90_000n, 120_000n, 150_000n),
        status: CourtStatus.AVAILABLE,
      },
    }),
    prisma.court.create({
      data: {
        venueId: venueHcmBadminton.id,
        sportType: SportType.BADMINTON,
        name: 'Sân thảm Yonex #3',
        surfaceType: 'Thảm PVC Yonex',
        isIndoor: true,
        basePricePerHour: 120_000n,
        pricingRules: buildStandardPricingRules(90_000n, 120_000n, 150_000n),
        status: CourtStatus.MAINTENANCE,
      },
    }),
    prisma.court.create({
      data: {
        venueId: venueHanoiPickleball.id,
        sportType: SportType.PICKLEBALL,
        name: 'Court Pickleball #1',
        surfaceType: 'Acrylic đa lớp có mái che',
        isIndoor: true,
        basePricePerHour: 180_000n,
        pricingRules: buildStandardPricingRules(140_000n, 180_000n, 220_000n),
        status: CourtStatus.AVAILABLE,
      },
    }),
    prisma.court.create({
      data: {
        venueId: venueHanoiPickleball.id,
        sportType: SportType.PICKLEBALL,
        name: 'Court Pickleball #2',
        surfaceType: 'Acrylic đa lớp có mái che',
        isIndoor: true,
        basePricePerHour: 180_000n,
        pricingRules: buildStandardPricingRules(140_000n, 180_000n, 220_000n),
        status: CourtStatus.AVAILABLE,
      },
    }),
    prisma.court.create({
      data: {
        venueId: venueDanangMulti.id,
        sportType: SportType.PICKLEBALL,
        name: 'Sân Pickleball Sông Hàn #1',
        surfaceType: 'Acrylic ngoài trời',
        isIndoor: false,
        basePricePerHour: 150_000n,
        pricingRules: buildStandardPricingRules(110_000n, 150_000n, 180_000n),
        status: CourtStatus.AVAILABLE,
      },
    }),
    prisma.court.create({
      data: {
        venueId: venueDanangMulti.id,
        sportType: SportType.BASKETBALL,
        name: 'Sân Bóng rổ 3x3',
        surfaceType: 'Sàn nhựa PP interlock',
        isIndoor: false,
        basePricePerHour: 200_000n,
        pricingRules: buildStandardPricingRules(150_000n, 200_000n, 240_000n),
        status: CourtStatus.AVAILABLE,
      },
    }),
    prisma.court.create({
      data: {
        venueId: venuePending.id,
        sportType: SportType.TENNIS,
        name: 'Sân Tennis #1',
        surfaceType: 'Hard Court',
        isIndoor: false,
        basePricePerHour: 250_000n,
        pricingRules: buildStandardPricingRules(180_000n, 240_000n, 300_000n),
        status: CourtStatus.AVAILABLE,
      },
    }),
  ])

  return {
    venueHcmFootball,
    venueHcmBadminton,
    venueHanoiPickleball,
    venueDanangMulti,
    venuePending,
    courtFootballA1,
    courtFootballB1,
    courtBadminton1,
    courtBadminton2,
    courtBadminton3Maint,
    courtPickleball1,
    courtPickleball2,
    courtDanangPick,
    courtDanangBasket,
    courtPendingTennis,
  }
}
