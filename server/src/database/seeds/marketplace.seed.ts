import {
  OrderItemType,
  ProductBusinessType,
  ProductStatus,
  ShopStatus,
  SportType,
  type Category,
  type Product,
  type Shop,
  type VenueProduct,
} from '@/generated/prisma/client'
import { buildImageUrl, timeOfDay, type SeedDbClient } from './helpers'
import type { SeedUsersResult } from './users.seed'
import type { SeedVenuesResult } from './venues.seed'

export interface SeedMarketplaceResult {
  shopSaigon: Shop
  shopHanoi: Shop
  catBadminton: Category
  catFootball: Category
  catPickleball: Category
  catRacket: Category
  catShuttle: Category
  catShoes: Category
  prodRacketYonex: Product
  prodShuttlecock: Product
  prodFootballShoes: Product
  prodRentalRacket: Product
  prodRentalBibs: Product
  prodPickleballPaddle: Product
  prodPickleballBalls: Product
  prodHiddenDraft: Product
  vpBadmintonRacket: VenueProduct
  vpBadmintonShuttle: VenueProduct
  vpBadmintonRentalRacket: VenueProduct
  vpFootballRentalBibs: VenueProduct
  vpHanoiPickleballPaddle: VenueProduct
  vpDanangShuttle: VenueProduct
}

export async function seedMarketplace(
  prisma: SeedDbClient,
  users: SeedUsersResult,
  venues: SeedVenuesResult,
): Promise<SeedMarketplaceResult> {
  const [shopSaigon, shopHanoi] = await Promise.all([
    prisma.shop.create({
      data: {
        ownerId: users.partner1.id,
        name: 'Saigon Pro Sport Gear',
        slug: 'saigon-pro-sport-gear',
        commissionRate: 8.0,
        allowDelivery: true,
        phoneNumber: '0902111333',
        province: 'TP. Hồ Chí Minh',
        district: 'Quận Bình Thạnh',
        fullAddress: '210 Điện Biên Phủ, Phường 17, Quận Bình Thạnh, TP. Hồ Chí Minh',
        latitude: 10.8019,
        longitude: 106.7102,
        openTime: timeOfDay(7, 0),
        closeTime: timeOfDay(22, 0),
        logoUrl: buildImageUrl('product-racket.png'),
        seoMetadata: {
          title: 'Saigon Pro Sport Gear - Dụng cụ cầu lông & bóng đá chính hãng',
        },
        status: ShopStatus.ACTIVE,
      },
    }),
    prisma.shop.create({
      data: {
        ownerId: users.partner2.id,
        name: 'Hanoi Racket & Pickleball Store',
        slug: 'hanoi-racket-pickleball-store',
        commissionRate: 8.0,
        allowDelivery: true,
        phoneNumber: '0902555777',
        province: 'TP. Hà Nội',
        district: 'Quận Cầu Giấy',
        fullAddress: '102 Trần Thái Tông, Phường Dịch Vọng Hậu, Quận Cầu Giấy, TP. Hà Nội',
        latitude: 21.0308,
        longitude: 105.7896,
        openTime: timeOfDay(7, 30),
        closeTime: timeOfDay(21, 30),
        logoUrl: buildImageUrl('product-pickleball.png'),
        seoMetadata: {
          title: 'Hanoi Racket & Pickleball Store - Vợt & bóng Pickleball chính hãng',
        },
        status: ShopStatus.ACTIVE,
      },
    }),
  ])

  const [catBadminton, catFootball, catPickleball] = await Promise.all([
    prisma.category.create({
      data: {
        name: 'Cầu lông',
        slug: 'cau-long',
        iconUrl: buildImageUrl('product-racket.png'),
        isVisible: true,
      },
    }),
    prisma.category.create({
      data: {
        name: 'Bóng đá',
        slug: 'bong-da',
        iconUrl: buildImageUrl('product-shoes.png'),
        isVisible: true,
      },
    }),
    prisma.category.create({
      data: {
        name: 'Pickleball',
        slug: 'pickleball',
        iconUrl: buildImageUrl('product-pickleball.png'),
        isVisible: true,
      },
    }),
  ])

  const [catRacket, catShuttle, catShoes] = await Promise.all([
    prisma.category.create({
      data: {
        parentId: catBadminton.id,
        name: 'Vợt cầu lông',
        slug: 'vot-cau-long',
        iconUrl: buildImageUrl('product-racket.png'),
        isVisible: true,
      },
    }),
    prisma.category.create({
      data: {
        parentId: catBadminton.id,
        name: 'Cầu & Phụ kiện',
        slug: 'cau-va-phu-kien',
        iconUrl: buildImageUrl('product-shuttlecock.png'),
        isVisible: true,
      },
    }),
    prisma.category.create({
      data: {
        parentId: catFootball.id,
        name: 'Giày bóng đá',
        slug: 'giay-bong-da',
        iconUrl: buildImageUrl('product-shoes.png'),
        isVisible: true,
      },
    }),
  ])

  const [
    prodRacketYonex,
    prodShuttlecock,
    prodFootballShoes,
    prodRentalRacket,
    prodRentalBibs,
    prodPickleballPaddle,
    prodPickleballBalls,
    prodHiddenDraft,
  ] = await Promise.all([
    prisma.product.create({
      data: {
        shopId: shopSaigon.id,
        categoryId: catRacket.id,
        brandName: 'Yonex',
        sportType: SportType.BADMINTON,
        name: 'Vợt Cầu Lông Yonex Astrox 77 Play',
        slug: 'vot-cau-long-yonex-astrox-77-play',
        specs: '4U G5 • Điểm cân bằng nặng đầu • Căng sẵn 10.5kg',
        businessType: ProductBusinessType.BOTH,
        salePrice: 1_850_000n,
        onlineStockQty: 25,
        isSellOnline: true,
        description:
          'Vợt cầu lông Yonex Astrox 77 Play phù hợp người chơi phong trào nâng cao, hỗ trợ đập cầu uy lực và kiểm soát cầu ổn định.',
        thumbnailUrl: buildImageUrl('product-racket.png'),
        imageUrls: [buildImageUrl('product-racket.png')],
        averageRating: 5.0,
        reviewCount: 1,
        status: ProductStatus.ACTIVE,
      },
    }),
    prisma.product.create({
      data: {
        shopId: shopSaigon.id,
        categoryId: catShuttle.id,
        brandName: 'VinaStar',
        sportType: SportType.BADMINTON,
        name: 'Ống Cầu Lông VinaStar 12 Quả',
        slug: 'ong-cau-long-vinastar-12-qua',
        specs: 'Tốc độ 77 • Lông ngỗng tự nhiên • 12 quả/ống',
        businessType: ProductBusinessType.SALE_ONLY,
        salePrice: 245_000n,
        onlineStockQty: 120,
        isSellOnline: true,
        description:
          'Ống cầu lông VinaStar độ bền cao, đường bay ổn định, phù hợp tập luyện và thi đấu phong trào tại sân.',
        thumbnailUrl: buildImageUrl('product-shuttlecock.png'),
        imageUrls: [buildImageUrl('product-shuttlecock.png')],
        averageRating: 4.0,
        reviewCount: 1,
        status: ProductStatus.ACTIVE,
      },
    }),
    prisma.product.create({
      data: {
        shopId: shopSaigon.id,
        categoryId: catShoes.id,
        brandName: 'Mizuno',
        sportType: SportType.FOOTBALL,
        name: 'Giày Đá Bóng Sân Cỏ Nhân Tạo Mizuno Morelia Sala',
        slug: 'giay-da-bong-mizuno-morelia-sala-tf',
        specs: 'Đế TF bám sân • Size 39 - 43 • Da tổng hợp mềm',
        businessType: ProductBusinessType.SALE_ONLY,
        salePrice: 980_000n,
        onlineStockQty: 40,
        isSellOnline: true,
        description:
          'Giày đinh TF chuyên dụng cho sân cỏ nhân tạo 5 và 7 người, cảm giác bóng thật chân và chống trơn trượt khi trời mưa.',
        thumbnailUrl: buildImageUrl('product-shoes.png'),
        imageUrls: [buildImageUrl('product-shoes.png')],
        status: ProductStatus.ACTIVE,
      },
    }),
    prisma.product.create({
      data: {
        shopId: shopSaigon.id,
        categoryId: catRacket.id,
        brandName: 'Lining',
        sportType: SportType.BADMINTON,
        name: 'Vợt Cầu Lông Thuê Tại Sân Lining Windstorm',
        slug: 'vot-cau-long-thue-tai-san-lining-windstorm',
        specs: '5U siêu nhẹ • Chỉ cho thuê tại sân',
        businessType: ProductBusinessType.RENTAL_ONLY,
        salePrice: 0n,
        onlineStockQty: 0,
        isSellOnline: false,
        description:
          'Vợt cầu lông trọng lượng nhẹ dành cho khách thuê theo khung giờ tại CLB Cầu Lông Bình Thạnh Pro.',
        thumbnailUrl: buildImageUrl('product-racket.png'),
        imageUrls: [buildImageUrl('product-racket.png')],
        status: ProductStatus.ACTIVE,
      },
    }),
    prisma.product.create({
      data: {
        shopId: shopSaigon.id,
        categoryId: catFootball.id,
        brandName: 'DatSanVN',
        sportType: SportType.FOOTBALL,
        name: 'Bộ Áo Tập Chia Đội & Bóng Động Lực (Thuê Tại Sân)',
        slug: 'bo-ao-tap-va-bong-dong-luc-thue-tai-san',
        specs: '10 áo bib + 1 bóng số 5 • Chỉ cho thuê tại sân',
        businessType: ProductBusinessType.RENTAL_ONLY,
        salePrice: 0n,
        onlineStockQty: 0,
        isSellOnline: false,
        description:
          'Combo áo bib chia 2 đội và bóng thi đấu chuẩn FIFA dành cho các trận giao hữu tại Sân bóng Thảo Điền Arena.',
        thumbnailUrl: buildImageUrl('hero-sports.png'),
        imageUrls: [buildImageUrl('hero-sports.png')],
        status: ProductStatus.ACTIVE,
      },
    }),
    prisma.product.create({
      data: {
        shopId: shopHanoi.id,
        categoryId: catPickleball.id,
        brandName: 'Joola',
        sportType: SportType.PICKLEBALL,
        name: 'Vợt Pickleball Carbon T700 Pro',
        slug: 'vot-pickleball-carbon-t700-pro',
        specs: 'Mặt Carbon T700 nhám • Độ dày 16mm • Trọng lượng 225g',
        businessType: ProductBusinessType.BOTH,
        salePrice: 2_390_000n,
        onlineStockQty: 18,
        isSellOnline: true,
        description:
          'Vợt Pickleball Carbon T700 cho độ xoáy cao và khả năng kiểm soát bóng chính xác, phù hợp đánh đơn và đánh đôi.',
        thumbnailUrl: buildImageUrl('product-pickleball.png'),
        imageUrls: [buildImageUrl('product-pickleball.png')],
        status: ProductStatus.ACTIVE,
      },
    }),
    prisma.product.create({
      data: {
        shopId: shopHanoi.id,
        categoryId: catPickleball.id,
        brandName: 'Franklin',
        sportType: SportType.PICKLEBALL,
        name: 'Hộp 3 Bóng Pickleball Thi Đấu 40 Lỗ',
        slug: 'hop-3-bong-pickleball-thi-dau-40-lo',
        specs: 'Chuẩn USAPA • 40 lỗ • Màu vàng neon dễ quan sát',
        businessType: ProductBusinessType.SALE_ONLY,
        salePrice: 180_000n,
        onlineStockQty: 80,
        isSellOnline: true,
        description:
          'Bóng Pickleball 40 lỗ độ nảy đồng đều, bền bỉ cho cả sân trong nhà và ngoài trời.',
        thumbnailUrl: buildImageUrl('product-pickleball.png'),
        imageUrls: [buildImageUrl('product-pickleball.png')],
        status: ProductStatus.ACTIVE,
      },
    }),
    prisma.product.create({
      data: {
        shopId: shopHanoi.id,
        categoryId: catPickleball.id,
        brandName: 'Selkirk',
        sportType: SportType.PICKLEBALL,
        name: 'Túi Đựng Vợt Pickleball Pro Tour',
        slug: 'tui-dung-vot-pickleball-pro-tour',
        specs: 'Chứa 4 vợt • Ngăn giày riêng',
        businessType: ProductBusinessType.SALE_ONLY,
        salePrice: 320_000n,
        onlineStockQty: 0,
        isSellOnline: true,
        description: 'Túi đựng vợt Pickleball chống nước, hiện đang tạm hết hàng.',
        thumbnailUrl: buildImageUrl('product-pickleball.png'),
        imageUrls: [buildImageUrl('product-pickleball.png')],
        status: ProductStatus.OUT_OF_STOCK,
      },
    }),
  ])

  const [
    vpBadmintonRacket,
    vpBadmintonShuttle,
    vpBadmintonRentalRacket,
    vpFootballRentalBibs,
    vpHanoiPickleballPaddle,
    vpDanangShuttle,
  ] = await Promise.all([
    prisma.venueProduct.create({
      data: {
        venueId: venues.venueHcmBadminton.id,
        productId: prodRacketYonex.id,
        venueStockQty: 8,
        rentalStockQty: 6,
        venueSalePrice: 1_850_000n,
        rentalPricePerSlot: 45_000n,
        isAvailable: true,
      },
    }),
    prisma.venueProduct.create({
      data: {
        venueId: venues.venueHcmBadminton.id,
        productId: prodShuttlecock.id,
        venueStockQty: 40,
        rentalStockQty: 0,
        venueSalePrice: 250_000n,
        rentalPricePerSlot: null,
        isAvailable: true,
      },
    }),
    prisma.venueProduct.create({
      data: {
        venueId: venues.venueHcmBadminton.id,
        productId: prodRentalRacket.id,
        venueStockQty: 0,
        rentalStockQty: 12,
        venueSalePrice: null,
        rentalPricePerSlot: 35_000n,
        isAvailable: true,
      },
    }),
    prisma.venueProduct.create({
      data: {
        venueId: venues.venueHcmFootball.id,
        productId: prodRentalBibs.id,
        venueStockQty: 0,
        rentalStockQty: 10,
        venueSalePrice: null,
        rentalPricePerSlot: 50_000n,
        isAvailable: true,
      },
    }),
    prisma.venueProduct.create({
      data: {
        venueId: venues.venueHanoiPickleball.id,
        productId: prodPickleballPaddle.id,
        venueStockQty: 5,
        rentalStockQty: 8,
        venueSalePrice: 2_390_000n,
        rentalPricePerSlot: 60_000n,
        isAvailable: true,
      },
    }),
    prisma.venueProduct.create({
      data: {
        venueId: venues.venueDanangMulti.id,
        productId: prodShuttlecock.id,
        venueStockQty: 20,
        rentalStockQty: 0,
        venueSalePrice: 250_000n,
        rentalPricePerSlot: null,
        isAvailable: true,
      },
    }),
  ])

  await prisma.cart.create({
    data: {
      userId: users.user3.id,
      items: [
        {
          productId: prodRacketYonex.id,
          type: OrderItemType.SALE,
          quantity: 1,
          rentalSlots: 1,
        },
        {
          productId: prodPickleballBalls.id,
          type: OrderItemType.SALE,
          quantity: 2,
          rentalSlots: 1,
        },
      ],
    },
  })

  return {
    shopSaigon,
    shopHanoi,
    catBadminton,
    catFootball,
    catPickleball,
    catRacket,
    catShuttle,
    catShoes,
    prodRacketYonex,
    prodShuttlecock,
    prodFootballShoes,
    prodRentalRacket,
    prodRentalBibs,
    prodPickleballPaddle,
    prodPickleballBalls,
    prodHiddenDraft,
    vpBadmintonRacket,
    vpBadmintonShuttle,
    vpBadmintonRentalRacket,
    vpFootballRentalBibs,
    vpHanoiPickleballPaddle,
    vpDanangShuttle,
  }
}
