import { ArticleStatus, EventType, SportType } from '@/generated/prisma/client'
import { buildImageUrl, daysFromNow, type SeedDbClient } from './helpers'
import type { SeedMarketplaceResult } from './marketplace.seed'
import type { SeedUsersResult } from './users.seed'
import type { SeedVenuesResult } from './venues.seed'

export async function seedAnalytics(
  prisma: SeedDbClient,
  users: SeedUsersResult,
  venues: SeedVenuesResult,
  market: SeedMarketplaceResult,
): Promise<void> {
  await prisma.seoArticle.createMany({
    data: [
      {
        authorId: users.admin.id,
        targetDistrict: 'TP. Thủ Đức',
        sportType: SportType.FOOTBALL,
        title: 'Top sân bóng đá cỏ nhân tạo chất lượng tại Thảo Điền, TP. Thủ Đức',
        slug: 'top-san-bong-da-co-nhan-tao-thao-dien-thu-duc',
        content: `# Top sân bóng đá cỏ nhân tạo tại Thảo Điền, TP. Thủ Đức

Khu vực Thảo Điền (TP. Thủ Đức) tập trung nhiều cụm sân 5 người và 7 người đạt chuẩn FIFA với hệ thống đèn LED hiện đại.

## 1. Sân bóng Thảo Điền Arena
- **Địa chỉ:** 88 Nguyễn Văn Hưởng, Phường Thảo Điền, TP. Thủ Đức
- **Mặt sân:** Cỏ nhân tạo FIFA Quality, thoát nước nhanh
- **Tiện ích:** Bãi đỗ xe hơi, cho thuê áo bib & bóng tại sân, thanh toán VietQR giữ chỗ 10 phút.`,
        thumbnailUrl: buildImageUrl('venue-football.png'),
        seoMetadata: {
          title: 'Top sân bóng đá cỏ nhân tạo Thảo Điền, TP. Thủ Đức | DatSanVN',
          description: 'Tổng hợp sân bóng 5 và 7 người đẹp nhất Thảo Điền kèm giá thuê giờ vàng.',
        },
        viewCount: 1240,
        status: ArticleStatus.PUBLISHED,
        publishedAt: daysFromNow(-12, 9, 0),
      },
      {
        authorId: users.admin.id,
        targetDistrict: 'Quận Bình Thạnh',
        sportType: SportType.BADMINTON,
        title: 'Kinh nghiệm đặt sân cầu lông thảm Yonex tại Quận Bình Thạnh',
        slug: 'kinh-nghiem-dat-san-cau-long-binh-thanh',
        content: `# Kinh nghiệm đặt sân cầu lông thảm Yonex tại Bình Thạnh

Đặt sân cầu lông khung giờ 17:00 - 21:00 thường kín lịch rất nhanh. Bạn nên đặt trước 2–3 ngày hoặc tận dụng voucher **GIOVANG20** cho khung giờ sáng.

## Gợi ý nổi bật
- **CLB Cầu Lông Bình Thạnh Pro:** Trần cao, thảm PVC chuẩn thi đấu, hỗ trợ thuê vợt Lining tại quầy.`,
        thumbnailUrl: buildImageUrl('venue-badminton.png'),
        seoMetadata: {
          title: 'Đặt sân cầu lông Bình Thạnh thảm Yonex | DatSanVN',
          description: 'Hướng dẫn chọn sân cầu lông đẹp, giá tốt tại Quận Bình Thạnh.',
        },
        viewCount: 890,
        status: ArticleStatus.PUBLISHED,
        publishedAt: daysFromNow(-8, 10, 30),
      },
      {
        authorId: users.admin.id,
        targetDistrict: 'Quận Cầu Giấy',
        sportType: SportType.PICKLEBALL,
        title: 'Phong trào Pickleball tại Cầu Giấy: Địa điểm chơi và chọn vợt chuẩn',
        slug: 'phong-trao-pickleball-cau-giay-dia-diem-va-chon-vot',
        content: `# Pickleball Cầu Giấy: Chơi ở đâu và chọn vợt gì?

Pickleball đang bùng nổ tại Hà Nội nhờ luật chơi dễ tiếp cận. Nếu bạn mới bắt đầu, hãy chọn vợt mặt Carbon 16mm để kiểm soát bóng tốt hơn.

## Sân gợi ý
- **Hà Nội Pickleball Club Cầu Giấy:** Có mái che toàn phần, cho thuê vợt thử ngay tại sân.`,
        thumbnailUrl: buildImageUrl('venue-pickleball.png'),
        seoMetadata: {
          title: 'Sân Pickleball Cầu Giấy Hà Nội & cách chọn vợt | DatSanVN',
          description: 'Khám phá cụm sân Pickleball mái che tại Cầu Giấy và phụ kiện chính hãng.',
        },
        viewCount: 650,
        status: ArticleStatus.PUBLISHED,
        publishedAt: daysFromNow(-4, 14, 0),
      },
      {
        authorId: users.admin.id,
        targetDistrict: 'Quận Hải Châu',
        sportType: SportType.PICKLEBALL,
        title: 'Bản nháp: Cẩm nang đặt sân thể thao ven sông Hàn Đà Nẵng',
        slug: 'cam-nang-dat-san-the-thao-hai-chau-da-nang',
        content: `# Cẩm nang đặt sân thể thao Hải Châu, Đà Nẵng\n\nBài viết đang được biên tập.`,
        thumbnailUrl: buildImageUrl('hero-sports.png'),
        seoMetadata: {},
        viewCount: 0,
        status: ArticleStatus.DRAFT,
        publishedAt: null,
      },
    ],
  })

  const sources = ['google', 'facebook', 'tiktok', 'direct', 'referral'] as const
  const districts = ['TP. Thủ Đức', 'Quận Bình Thạnh', 'Quận Cầu Giấy', 'Quận Hải Châu'] as const
  const events = [
    EventType.PAGE_VIEW,
    EventType.SEARCH_VENUE,
    EventType.VIEW_VENUE,
    EventType.VIEW_PRODUCT,
    EventType.CLICK_REFERRAL,
    EventType.ADD_TO_CART,
    EventType.BEGIN_CHECKOUT,
    EventType.BOOKING_CREATED,
    EventType.PURCHASE,
  ] as const

  const trafficLogs = Array.from({ length: 36 }, (_, index) => {
    const dayOffset = -(index % 14)
    const eventType = events[index % events.length]
    const utmSource = sources[index % sources.length]
    const district = districts[index % districts.length]
    const isSuspiciousClick = index === 7 || index === 23

    const targetEntityType =
      eventType === EventType.VIEW_VENUE || eventType === EventType.BOOKING_CREATED
        ? 'Venue'
        : eventType === EventType.VIEW_PRODUCT || eventType === EventType.ADD_TO_CART
          ? 'Product'
          : null

    const targetEntityId =
      targetEntityType === 'Venue'
        ? venues.venueHcmFootball.id
        : targetEntityType === 'Product'
          ? market.prodRacketYonex.id
          : null

    return {
      userId: index % 3 === 0 ? users.user1.id : index % 3 === 1 ? users.user2.id : null,
      sessionId: `sess-traffic-${String(index + 1).padStart(2, '0')}`,
      eventType,
      pageUrl:
        targetEntityType === 'Venue'
          ? `/san/${venues.venueHcmFootball.slug}`
          : targetEntityType === 'Product'
            ? `/shop/product/${market.prodRacketYonex.slug}`
            : '/san',
      targetEntityType,
      targetEntityId,
      utmSource,
      utmMedium: utmSource === 'direct' ? 'none' : 'cpc',
      utmCampaign: utmSource === 'direct' ? null : 'datsan-growth-2026',
      deviceType: index % 2 === 0 ? 'desktop' : 'mobile',
      ipAddress: isSuspiciousClick ? '45.134.10.99' : `14.169.45.${10 + index}`,
      userLatitude: district === 'Quận Cầu Giấy' ? 21.0308 : district === 'Quận Hải Châu' ? 16.0612 : 10.8042,
      userLongitude: district === 'Quận Cầu Giấy' ? 105.7896 : district === 'Quận Hải Châu' ? 108.2215 : 106.7345,
      searchDistrict: district,
      isSuspiciousClick,
      createdAt: daysFromNow(dayOffset, 9 + (index % 10), (index * 7) % 60),
    }
  })

  await prisma.trafficEventLog.createMany({ data: trafficLogs })
}
