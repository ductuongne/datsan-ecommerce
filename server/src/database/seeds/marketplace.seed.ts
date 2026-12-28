import {
  OrderItemType,
  Prisma,
  ProductBusinessType,
  ProductStatus,
  ShopStatus,
  SportType,
  VenueStatus,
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
  catBeverage: Category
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
          metaTitle: 'Saigon Pro Sport Gear - Dụng cụ cầu lông & bóng đá chính hãng',
          metaDescription: 'Cửa hàng dụng cụ cầu lông, bóng đá chính hãng giao nhanh và nhận tại sân ở TP. Hồ Chí Minh.',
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
          metaTitle: 'Hanoi Racket & Pickleball Store - Vợt & bóng Pickleball chính hãng',
          metaDescription: 'Cửa hàng vợt cầu lông, Pickleball và phụ kiện thể thao chính hãng tại TP. Hà Nội.',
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

  const [catRacket, catShuttle, catShoes, catBeverage] = await Promise.all([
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
    prisma.category.create({
      data: {
        name: 'Nước uống & Điện giải',
        slug: 'nuoc-uong',
        iconUrl: buildImageUrl('hero-sports.png'),
        isVisible: true,
      },
    }),
  ])

  const extraParentCategories = [
    { name: 'Tennis', slug: 'tennis', icon: 'hero-sports.png' },
    { name: 'Bóng rổ', slug: 'bong-ro', icon: 'hero-sports.png' },
    { name: 'Bóng chuyền', slug: 'bong-chuyen', icon: 'hero-sports.png' },
    { name: 'Thể thao khác', slug: 'the-thao-khac', icon: 'hero-sports.png' },
  ]
  const createdExtraCats = await Promise.all(
    extraParentCategories.map((cat) =>
      prisma.category.upsert({
        where: { slug: cat.slug },
        update: {},
        create: {
          name: cat.name,
          slug: cat.slug,
          iconUrl: buildImageUrl(cat.icon),
          isVisible: true,
        },
      }),
    ),
  )
  const extraCatMap = new Map<string, Category>(
    extraParentCategories.map((cat, idx) => [cat.slug, createdExtraCats[idx]]),
  )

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

  const extraVnProductsSeed: Array<{
    shopId: number
    categoryId: number
    brandName: string
    sportType: SportType | null
    name: string
    slug: string
    specs: string
    businessType: ProductBusinessType
    salePrice: bigint
    onlineStockQty: number
    description: string
    imageFile: string
    venuePrice: bigint | null
    rentalPrice: bigint | null
  }> = [
    // 10 realistic beverages & electrolytes (SALE_ONLY)
    {
      shopId: shopSaigon.id,
      categoryId: catBeverage.id,
      brandName: 'Pocari Sweat',
      sportType: null,
      name: 'Nước Bù Khoáng Pocari Sweat 500ml',
      slug: 'nuoc-bu-khoang-pocari-sweat-500ml',
      specs: 'Chai 500ml • Bù ion & điện giải nhanh',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 18_000n,
      onlineStockQty: 300,
      description: 'Thức uống bổ sung ion và điện giải chuẩn Nhật Bản, giúp phục hồi thể lực nhanh sau khi chơi thể thao.',
      imageFile: 'hero-sports.png',
      venuePrice: 20_000n,
      rentalPrice: null,
    },
    {
      shopId: shopSaigon.id,
      categoryId: catBeverage.id,
      brandName: 'Revive',
      sportType: null,
      name: 'Nước Điện Giải Revive Chanh Muối 500ml',
      slug: 'nuoc-dien-giai-revive-chanh-muoi-500ml',
      specs: 'Chai 500ml • Vị chanh muối thanh mát',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 15_000n,
      onlineStockQty: 350,
      description: 'Bổ sung muối khoáng và vitamin B3/B6/B12 cho vận động viên phong trào.',
      imageFile: 'hero-sports.png',
      venuePrice: 15_000n,
      rentalPrice: null,
    },
    {
      shopId: shopSaigon.id,
      categoryId: catBeverage.id,
      brandName: 'Aquafina',
      sportType: null,
      name: 'Nước Tinh Khiết Aquafina 500ml',
      slug: 'nuoc-tinh-khiet-aquafina-500ml',
      specs: 'Chai 500ml • Ướp lạnh tại quầy',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 10_000n,
      onlineStockQty: 500,
      description: 'Nước uống tinh khiết đóng chai tiện lợi mang vào sân thi đấu.',
      imageFile: 'hero-sports.png',
      venuePrice: 10_000n,
      rentalPrice: null,
    },
    {
      shopId: shopHanoi.id,
      categoryId: catBeverage.id,
      brandName: 'Dasani',
      sportType: null,
      name: 'Nước Uống Dasani 500ml',
      slug: 'nuoc-uong-dasani-500ml',
      specs: 'Chai 500ml • Chai nhẹ dễ tái chế',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 10_000n,
      onlineStockQty: 450,
      description: 'Nước tinh khiết Dasani ướp lạnh sẵn sàng phục vụ người chơi tại sân.',
      imageFile: 'hero-sports.png',
      venuePrice: 10_000n,
      rentalPrice: null,
    },
    {
      shopId: shopSaigon.id,
      categoryId: catBeverage.id,
      brandName: 'Red Bull',
      sportType: null,
      name: 'Nước Tăng Lực Red Bull Lon 250ml',
      slug: 'nuoc-tang-luc-red-bull-lon-250ml',
      specs: 'Lon 250ml • Nạp năng lượng tức thì',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 18_000n,
      onlineStockQty: 220,
      description: 'Tăng cường tỉnh táo và sức bền cho các trận đấu căng thẳng buổi tối.',
      imageFile: 'hero-sports.png',
      venuePrice: 20_000n,
      rentalPrice: null,
    },
    {
      shopId: shopHanoi.id,
      categoryId: catBeverage.id,
      brandName: 'Number 1',
      sportType: null,
      name: 'Nước Tăng Lực Number 1 Chanh 330ml',
      slug: 'nuoc-tang-luc-number-1-chanh-330ml',
      specs: 'Chai 330ml • Vị chanh sảng khoái',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 14_000n,
      onlineStockQty: 280,
      description: 'Giải khát và tiếp sức nhanh trong giờ nghỉ giữa hiệp.',
      imageFile: 'hero-sports.png',
      venuePrice: 15_000n,
      rentalPrice: null,
    },
    {
      shopId: shopSaigon.id,
      categoryId: catBeverage.id,
      brandName: 'Gatorade',
      sportType: null,
      name: 'Nước Thể Thao Gatorade Chanh 500ml',
      slug: 'nuoc-the-thao-gatorade-chanh-500ml',
      specs: 'Chai 500ml • Bổ sung carb & điện giải',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 25_000n,
      onlineStockQty: 180,
      description: 'Công thức thể thao chuyên nghiệp giúp duy trì hiệu suất vận động liên tục.',
      imageFile: 'hero-sports.png',
      venuePrice: 28_000n,
      rentalPrice: null,
    },
    {
      shopId: shopHanoi.id,
      categoryId: catBeverage.id,
      brandName: 'Không Độ',
      sportType: null,
      name: 'Trà Xanh Không Độ 455ml',
      slug: 'tra-xanh-khong-do-455ml',
      specs: 'Chai 455ml • EGCG giảm căng thẳng',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 14_000n,
      onlineStockQty: 260,
      description: 'Trà xanh đóng chai thanh mát, giải nhiệt nhanh sau khi vận động ngoài trời.',
      imageFile: 'hero-sports.png',
      venuePrice: 15_000n,
      rentalPrice: null,
    },
    {
      shopId: shopSaigon.id,
      categoryId: catBeverage.id,
      brandName: 'Cocoxim',
      sportType: null,
      name: 'Nước Dừa Tươi Đóng Lon Cocoxim 330ml',
      slug: 'nuoc-dua-tuoi-dong-lon-cocoxim-330ml',
      specs: 'Lon 330ml • Bù kali tự nhiên',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 22_000n,
      onlineStockQty: 160,
      description: 'Nước dừa xiêm nguyên chất giúp bù nước và khoáng chất tự nhiên cho cơ thể.',
      imageFile: 'hero-sports.png',
      venuePrice: 25_000n,
      rentalPrice: null,
    },
    {
      shopId: shopHanoi.id,
      categoryId: catBeverage.id,
      brandName: 'Sting',
      sportType: null,
      name: 'Nước Tăng Lực Sting Dâu Tây Đỏ 330ml',
      slug: 'nuoc-tang-luc-sting-dau-tay-do-330ml',
      specs: 'Chai 330ml • Ướp lạnh tại quầy',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 15_000n,
      onlineStockQty: 300,
      description: 'Hương dâu quen thuộc được ưa chuộng tại các sân bóng phong trào Việt Nam.',
      imageFile: 'hero-sports.png',
      venuePrice: 15_000n,
      rentalPrice: null,
    },
    // 14 Vietnamese sports gear, accessories & rental items
    {
      shopId: shopSaigon.id,
      categoryId: catRacket.id,
      brandName: 'Lining',
      sportType: SportType.BADMINTON,
      name: 'Vợt Cầu Lông Lining Aeronaut 6000',
      slug: 'vot-cau-long-lining-aeronaut-6000',
      specs: '3U/4U • Cân bằng công thủ • Carbon nguyên khối',
      businessType: ProductBusinessType.BOTH,
      salePrice: 2_150_000n,
      onlineStockQty: 16,
      description: 'Dòng vợt nổi tiếng của Lining giúp chuyển trạng thái công thủ linh hoạt.',
      imageFile: 'product-racket.png',
      venuePrice: 2_150_000n,
      rentalPrice: 45_000n,
    },
    {
      shopId: shopHanoi.id,
      categoryId: catRacket.id,
      brandName: 'Victor',
      sportType: SportType.BADMINTON,
      name: 'Vợt Cầu Lông Victor Thruster K HMR',
      slug: 'vot-cau-long-victor-thruster-k-hmr',
      specs: '4U G5 • Thiên công • Căng sẵn 10.5kg',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 1_290_000n,
      onlineStockQty: 22,
      description: 'Vợt cầu lông tầm trung cực bền, phù hợp người chơi phong trào thích đập cầu.',
      imageFile: 'product-racket.png',
      venuePrice: 1_290_000n,
      rentalPrice: null,
    },
    {
      shopId: shopSaigon.id,
      categoryId: catFootball.id,
      brandName: 'Động Lực',
      sportType: SportType.FOOTBALL,
      name: 'Bóng Đá Động Lực UHV 2.07 Số 5',
      slug: 'bong-da-dong-luc-uhv-207-so-5',
      specs: 'Size 5 • Da PU khâu tay • Chuẩn thi đấu',
      businessType: ProductBusinessType.BOTH,
      salePrice: 420_000n,
      onlineStockQty: 45,
      description: 'Quả bóng đá truyền thống bền bỉ cho sân cỏ tự nhiên và cỏ nhân tạo 7–11 người.',
      imageFile: 'venue-football.png',
      venuePrice: 420_000n,
      rentalPrice: 25_000n,
    },
    {
      shopId: shopSaigon.id,
      categoryId: catFootball.id,
      brandName: 'Kamito',
      sportType: SportType.FOOTBALL,
      name: 'Tất Chống Trượt Đá Bóng Kamito',
      slug: 'tat-chong-truot-da-bong-kamito',
      specs: 'Free size • Hạt silicon bám giày',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 65_000n,
      onlineStockQty: 150,
      description: 'Hạn chế trơn trượt bàn chân trong giày khi tăng tốc và đổi hướng đột ngột.',
      imageFile: 'product-shoes.png',
      venuePrice: 70_000n,
      rentalPrice: null,
    },
    {
      shopId: shopHanoi.id,
      categoryId: catShuttle.id,
      brandName: 'Yonex',
      sportType: SportType.BADMINTON,
      name: 'Quấn Cán Vợt Cầu Lông Yonex AC102EX (Lốc 3)',
      slug: 'quan-can-vot-yonex-ac102ex-loc-3',
      specs: '3 chiếc/lốc • Thấm mồ hôi tốt',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 95_000n,
      onlineStockQty: 200,
      description: 'Dây quấn cán chính hãng bám tay tốt, giảm trơn khi thi đấu cường độ cao.',
      imageFile: 'product-racket.png',
      venuePrice: 100_000n,
      rentalPrice: null,
    },
    {
      shopId: shopSaigon.id,
      categoryId: catFootball.id,
      brandName: 'Aolikes',
      sportType: SportType.FOOTBALL,
      name: 'Băng Bảo Vệ Đầu Gối Thể Thao Aolikes',
      slug: 'bang-bao-ve-dau-goi-aolikes',
      specs: 'Đôi 2 chiếc • Co giãn thoáng khí',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 145_000n,
      onlineStockQty: 90,
      description: 'Hỗ trợ ổn định khớp gối khi đá bóng, đánh cầu lông hoặc chơi bóng rổ.',
      imageFile: 'hero-sports.png',
      venuePrice: 150_000n,
      rentalPrice: null,
    },
    {
      shopId: shopHanoi.id,
      categoryId: catRacket.id,
      brandName: 'Yonex',
      sportType: SportType.BADMINTON,
      name: 'Túi Đựng Vợt Cầu Lông 6 Ngăn Yonex',
      slug: 'tui-dung-vot-cau-long-6-ngan-yonex',
      specs: 'Chứa 6 vợt • Ngăn giày độc lập chống ẩm',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 690_000n,
      onlineStockQty: 28,
      description: 'Túi thi đấu rộng rãi, quai đeo êm vai, chống thấm nước nhẹ.',
      imageFile: 'product-racket.png',
      venuePrice: null,
      rentalPrice: null,
    },
    {
      shopId: shopSaigon.id,
      categoryId: catFootball.id,
      brandName: 'DatSanVN',
      sportType: SportType.FOOTBALL,
      name: 'Bộ 10 Áo Bib Lưới Chia Đội (Thuê Tại Sân)',
      slug: 'bo-10-ao-bib-luoi-chia-doi-thue',
      specs: '5 cam + 5 xanh nõn chuối • Chỉ cho thuê',
      businessType: ProductBusinessType.RENTAL_ONLY,
      salePrice: 0n,
      onlineStockQty: 0,
      description: 'Áo bib lưới thoáng mát đã giặt sạch, phục vụ các trận giao hữu chia đội tại sân.',
      imageFile: 'venue-football.png',
      venuePrice: null,
      rentalPrice: 30_000n,
    },
    {
      shopId: shopHanoi.id,
      categoryId: catPickleball.id,
      brandName: 'DatSanVN',
      sportType: SportType.PICKLEBALL,
      name: 'Vợt Pickleball Fiber Thuê Tại Sân',
      slug: 'vot-pickleball-fiber-thue-tai-san',
      specs: 'Trọng lượng 220g • Kèm 2 bóng • Chỉ cho thuê',
      businessType: ProductBusinessType.RENTAL_ONLY,
      salePrice: 0n,
      onlineStockQty: 0,
      description: 'Vợt Pickleball mặt sợi thủy tinh nhẹ dễ chơi cho người mới trải nghiệm tại sân.',
      imageFile: 'product-pickleball.png',
      venuePrice: null,
      rentalPrice: 40_000n,
    },
    {
      shopId: shopSaigon.id,
      categoryId: extraCatMap.get('bong-ro')?.id ?? catFootball.id,
      brandName: 'Geru Star',
      sportType: SportType.BASKETBALL,
      name: 'Bóng Rổ Cao Su Geru Star Số 7',
      slug: 'bong-ro-cao-su-geru-star-so-7',
      specs: 'Size 7 • Rãnh sâu bám tay ngoài trời',
      businessType: ProductBusinessType.BOTH,
      salePrice: 230_000n,
      onlineStockQty: 55,
      description: 'Bóng rổ sản xuất tại Việt Nam chịu mài mòn tốt trên mặt sân xi măng và Acrylic.',
      imageFile: 'hero-sports.png',
      venuePrice: 240_000n,
      rentalPrice: 25_000n,
    },
    {
      shopId: shopHanoi.id,
      categoryId: extraCatMap.get('bong-chuyen')?.id ?? catFootball.id,
      brandName: 'Thăng Long',
      sportType: SportType.VOLLEYBALL,
      name: 'Bóng Chuyền Da Thăng Long VB7000',
      slug: 'bong-chuyen-da-thang-long-vb7000',
      specs: 'Size 5 • Da mềm êm tay',
      businessType: ProductBusinessType.BOTH,
      salePrice: 280_000n,
      onlineStockQty: 40,
      description: 'Bóng chuyền phổ biến tại các giải phong trào và sinh viên Việt Nam.',
      imageFile: 'hero-sports.png',
      venuePrice: 290_000n,
      rentalPrice: 25_000n,
    },
    {
      shopId: shopSaigon.id,
      categoryId: extraCatMap.get('tennis')?.id ?? catPickleball.id,
      brandName: 'Wilson',
      sportType: SportType.TENNIS,
      name: 'Lon 3 Bóng Tennis Wilson Championship',
      slug: 'lon-3-bong-tennis-wilson-championship',
      specs: '3 quả/lon • Độ nảy ổn định',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 135_000n,
      onlineStockQty: 110,
      description: 'Bóng tennis nỉ dày bền bỉ cho sân cứng ngoài trời.',
      imageFile: 'hero-sports.png',
      venuePrice: 145_000n,
      rentalPrice: null,
    },
    {
      shopId: shopSaigon.id,
      categoryId: extraCatMap.get('the-thao-khac')?.id ?? catFootball.id,
      brandName: 'DatSanVN',
      sportType: null,
      name: 'Bình Nước Thể Thao Cách Nhiệt 750ml',
      slug: 'binh-nuoc-the-thao-cach-nhiet-750ml',
      specs: 'Inox 304 • Giữ lạnh 12 giờ',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 195_000n,
      onlineStockQty: 75,
      description: 'Bình nước giữ nhiệt nắp bật uống nhanh một tay tiện mang ra sân.',
      imageFile: 'hero-sports.png',
      venuePrice: 200_000n,
      rentalPrice: null,
    },
    {
      shopId: shopHanoi.id,
      categoryId: extraCatMap.get('the-thao-khac')?.id ?? catFootball.id,
      brandName: 'Zoko',
      sportType: null,
      name: 'Dây Nhảy Thể Lực Lõi Thép Tốc Độ',
      slug: 'day-nhay-the-luc-loi-thep-toc-do',
      specs: 'Điều chỉnh độ dài • Bạc đạn trơn',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 110_000n,
      onlineStockQty: 85,
      description: 'Hỗ trợ khởi động cardio và tăng sức bền cổ chân trước khi vào trận.',
      imageFile: 'hero-sports.png',
      venuePrice: null,
      rentalPrice: null,
    },
    {
      shopId: shopHanoi.id,
      categoryId: catPickleball.id,
      brandName: 'Joola',
      sportType: SportType.PICKLEBALL,
      name: 'Vợt Pickleball Joola Essentials 12mm',
      slug: 'vot-pickleball-joola-essentials-12mm',
      specs: 'Mặt fiberglass • Lõi honeycomb • 232g',
      businessType: ProductBusinessType.BOTH,
      salePrice: 1_490_000n,
      onlineStockQty: 24,
      description: 'Vợt Pickleball cân bằng dễ làm quen cho người mới và trung cấp.',
      imageFile: 'product-pickleball.png',
      venuePrice: 1_490_000n,
      rentalPrice: 45_000n,
    },
    {
      shopId: shopSaigon.id,
      categoryId: catFootball.id,
      brandName: 'Động Lực',
      sportType: SportType.FOOTBALL,
      name: 'Bóng Đá Futsal Động Lực Số 4',
      slug: 'bong-da-futsal-dong-luc-so-4',
      specs: 'Size 4 • Độ nảy thấp chuyên sân trong nhà',
      businessType: ProductBusinessType.BOTH,
      salePrice: 380_000n,
      onlineStockQty: 36,
      description: 'Bóng Futsal đạt tiêu chuẩn độ nảy thấp, kiểm soát bóng tốt trên sàn cứng.',
      imageFile: 'venue-football.png',
      venuePrice: 390_000n,
      rentalPrice: 25_000n,
    },
    {
      shopId: shopSaigon.id,
      categoryId: catFootball.id,
      brandName: 'Kamito',
      sportType: SportType.FOOTBALL,
      name: 'Áo Đấu Thể Thao Kamito Coolmax',
      slug: 'ao-dau-the-thao-kamito-coolmax',
      specs: 'Size M–XXL • Vải mè thoáng khí nhanh khô',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 165_000n,
      onlineStockQty: 120,
      description: 'Áo thể thao nhẹ mát phù hợp đá bóng, cầu lông và chạy bộ.',
      imageFile: 'hero-sports.png',
      venuePrice: 170_000n,
      rentalPrice: null,
    },
    {
      shopId: shopHanoi.id,
      categoryId: extraCatMap.get('tennis')?.id ?? catPickleball.id,
      brandName: 'Babolat',
      sportType: SportType.TENNIS,
      name: 'Vợt Tennis Babolat Boost Drive',
      slug: 'vot-tennis-babolat-boost-drive',
      specs: '260g • Mặt 105 sq.in • Carbon graphite',
      businessType: ProductBusinessType.BOTH,
      salePrice: 2_890_000n,
      onlineStockQty: 14,
      description: 'Vợt Tennis trợ lực nhẹ dễ đánh, lý tưởng cho người chơi phong trào.',
      imageFile: 'product-racket.png',
      venuePrice: 2_890_000n,
      rentalPrice: 70_000n,
    },
    {
      shopId: shopSaigon.id,
      categoryId: catShuttle.id,
      brandName: 'Yonex',
      sportType: SportType.BADMINTON,
      name: 'Băng Cổ Tay Thấm Mồ Hôi Yonex (Đôi)',
      slug: 'bang-co-tay-tham-mo-hoi-yonex',
      specs: '2 chiếc/bộ • Cotton co giãn dày dặn',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 85_000n,
      onlineStockQty: 140,
      description: 'Giữ bàn tay khô thoáng khi thi đấu cầu lông, pickleball và tennis.',
      imageFile: 'product-shuttlecock.png',
      venuePrice: 90_000n,
      rentalPrice: null,
    },
    {
      shopId: shopSaigon.id,
      categoryId: catFootball.id,
      brandName: 'Kamito',
      sportType: SportType.FOOTBALL,
      name: 'Găng Tay Thủ Môn Kamito Predator Grip',
      slug: 'gang-tay-thu-mon-kamito-predator-grip',
      specs: 'Size 8–10 • Mút latex 4mm chống trơn',
      businessType: ProductBusinessType.BOTH,
      salePrice: 460_000n,
      onlineStockQty: 32,
      description: 'Găng tay thủ môn có xương bảo vệ ngón, bám bóng tốt trên sân cỏ nhân tạo.',
      imageFile: 'product-shoes.png',
      venuePrice: 470_000n,
      rentalPrice: 30_000n,
    },
    {
      shopId: shopHanoi.id,
      categoryId: catPickleball.id,
      brandName: 'Joola',
      sportType: SportType.PICKLEBALL,
      name: 'Lưới Pickleball Di Động Tiêu Chuẩn USAPA',
      slug: 'luoi-pickleball-di-dong-tieu-chuan-usapa',
      specs: 'Khung thép sơn tĩnh điện • Dài 6.7m • Kèm túi đựng',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 1_950_000n,
      onlineStockQty: 12,
      description: 'Bộ lưới Pickleball lắp ráp nhanh trong 5 phút, đạt chuẩn kích thước thi đấu.',
      imageFile: 'product-pickleball.png',
      venuePrice: null,
      rentalPrice: null,
    },
  ]

  const createdProducts = await Promise.all(
    extraVnProductsSeed.map((item) =>
      prisma.product.create({
        data: {
          shopId: item.shopId,
          categoryId: item.categoryId,
          brandName: item.brandName,
          sportType: item.sportType,
          name: item.name,
          slug: item.slug,
          specs: item.specs,
          businessType: item.businessType,
          salePrice: item.salePrice,
          onlineStockQty: item.onlineStockQty,
          isSellOnline: item.businessType !== ProductBusinessType.RENTAL_ONLY,
          description: item.description,
          thumbnailUrl: buildImageUrl(item.imageFile),
          imageUrls: [buildImageUrl(item.imageFile)],
          status: ProductStatus.ACTIVE,
        },
      }),
    ),
  )

  const extraCreatedProducts = createdProducts.map((product, idx) => ({
    product,
    venuePrice: extraVnProductsSeed[idx].venuePrice,
    rentalPrice: extraVnProductsSeed[idx].rentalPrice,
  }))

  // Attach beverages & rentals across up to 25 active venues owned by matching partner shops
  const beverageItems = extraCreatedProducts.filter(
    (p) => p.product.categoryId === catBeverage.id,
  )
  const rentalItems = extraCreatedProducts.filter((p) => p.rentalPrice !== null)

  const shopOwnerById = new Map<number, number>([
    [shopSaigon.id, shopSaigon.ownerId],
    [shopHanoi.id, shopHanoi.ownerId],
  ])

  const activeVenues = await prisma.venue.findMany({
    where: { status: VenueStatus.ACTIVE },
    orderBy: { id: 'asc' },
    take: 25,
    select: { id: true, ownerId: true },
  })

  const venueProductRows: Prisma.VenueProductCreateManyInput[] = []
  for (let i = 0; i < activeVenues.length; i++) {
    const { id: venueId, ownerId } = activeVenues[i]
    const ownedBeverages = beverageItems.filter(
      (p) => shopOwnerById.get(p.product.shopId) === ownerId,
    )
    const ownedRentals = rentalItems.filter(
      (p) => shopOwnerById.get(p.product.shopId) === ownerId,
    )

    for (let b = 0; b < Math.min(3, ownedBeverages.length); b++) {
      const bev = ownedBeverages[(i + b) % ownedBeverages.length]
      venueProductRows.push({
        venueId,
        productId: bev.product.id,
        venueStockQty: 40 + ((i * 7 + b * 5) % 40),
        rentalStockQty: 0,
        venueSalePrice: bev.venuePrice,
        rentalPricePerSlot: null,
        isAvailable: true,
      })
    }

    for (let r = 0; r < Math.min(2, ownedRentals.length); r++) {
      const gear = ownedRentals[(i + r) % ownedRentals.length]
      venueProductRows.push({
        venueId,
        productId: gear.product.id,
        venueStockQty: gear.venuePrice !== null ? 5 : 0,
        rentalStockQty: 6 + ((i + r) % 6),
        venueSalePrice: gear.venuePrice,
        rentalPricePerSlot: gear.rentalPrice,
        isAvailable: true,
      })
    }
  }

  if (venueProductRows.length > 0) {
    await prisma.venueProduct.createMany({
      data: venueProductRows,
      skipDuplicates: true,
    })
  }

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
    catBeverage,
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
