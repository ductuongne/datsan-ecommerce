import type { Request } from 'express'
import {
  DiscountType,
  Prisma,
  SenderType,
  SportType,
} from '@/generated/prisma/client'
import {
  normalizeLocationName,
  VIETNAM_PROVINCES,
} from '@/common/constants/districts'
import {
  appendChatMessageAndEmit,
  getOrCreateAiAssistantChat,
} from '@/modules/engage-promo/chat/chat.service'
import * as assistantRepo from './assistant.repo'
import type {
  AskAssistantBodyInput,
  RecommendationsQueryInput,
} from './assistant.schema'

export type AssistantIntent =
  | 'FIND_VENUE'
  | 'FIND_PRODUCT'
  | 'FIND_VOUCHER'
  | 'FIND_MATCH'
  | 'GENERAL_HELP'

const DEFAULT_SUGGESTION_LIMIT = 4

function normalizeVietnameseText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function detectSportType(rawText: string): SportType | undefined {
  const text = normalizeVietnameseText(rawText)
  if (/(bong da|da banh|san 5|san 7|san 11|futsal|football)/.test(text)) {
    return SportType.FOOTBALL
  }
  if (/(cau long|badminton)/.test(text)) {
    return SportType.BADMINTON
  }
  if (/(pickleball|pickle ball)/.test(text)) {
    return SportType.PICKLEBALL
  }
  if (/(tennis|quan vot)/.test(text)) {
    return SportType.TENNIS
  }
  if (/(bong ro|basketball)/.test(text)) {
    return SportType.BASKETBALL
  }
  if (/(bong chuyen|volleyball)/.test(text)) {
    return SportType.VOLLEYBALL
  }
  return undefined
}

export function detectBudgetVnd(rawText: string): bigint | undefined {
  const text = normalizeVietnameseText(rawText)

  const millionMatch = /(\d+(?:[.,]\d+)?)\s*(?:tr|trieu)\b/.exec(text)
  if (millionMatch) {
    const val = Number(millionMatch[1].replace(',', '.'))
    if (Number.isFinite(val) && val > 0) {
      return BigInt(Math.round(val * 1_000_000))
    }
  }

  const thousandMatch = /(\d+(?:[.,]\d+)?)\s*(?:k|nghin|ngan)\b/.exec(text)
  if (thousandMatch) {
    const rawNum = thousandMatch[1]
    // "1.500k" hoặc "1,500k" là dấu tách hàng nghìn, không phải số thập phân
    const normalized = /^\d{1,3}(?:[.,]\d{3})+$/.test(rawNum)
      ? rawNum.replace(/[.,]/g, '')
      : rawNum.replace(',', '.')
    const val = Number(normalized)
    if (Number.isFinite(val) && val > 0) {
      return BigInt(Math.round(val * 1_000))
    }
  }

  const vndMatch = /(\d{2,3}(?:[.,]\d{3})+|\d{5,9})\s*(?:d|vnd|dong)?\b/.exec(text)
  if (vndMatch) {
    const digits = vndMatch[1].replace(/[.,]/g, '')
    if (/^\d+$/.test(digits)) {
      const amount = BigInt(digits)
      if (amount > 0n) return amount
    }
  }

  return undefined
}

export function detectDistrict(rawText: string): string | undefined {
  const text = normalizeVietnameseText(rawText)

  const numberedDistrict = /\b(?:quan|q\.?)\s*(\d{1,2})\b/.exec(text)
  if (numberedDistrict) {
    const num = Number(numberedDistrict[1])
    if (num === 2 || num === 9) return 'TP. Thủ Đức'
    if (num >= 1 && num <= 12) {
      return `Quận ${num}`
    }
  }

  const knownDistricts: ReadonlyArray<{ pattern: RegExp; canonical: string }> = [
    // TP. Hồ Chí Minh
    { pattern: /\b(thu duc|thao dien|linh xuan|long binh|binh trung)\b/, canonical: 'TP. Thủ Đức' },
    { pattern: /\b(di an|dong hoa)\b/, canonical: 'TP. Dĩ An' },
    { pattern: /\b(vung tau|rach dua|tam thang)\b/, canonical: 'TP. Vũng Tàu' },
    { pattern: /\b(xuyen moc|ho tram)\b/, canonical: 'Huyện Xuyên Mộc' },
    { pattern: /\bbinh thanh\b/, canonical: 'Quận Bình Thạnh' },
    { pattern: /\bgo vap\b/, canonical: 'Quận Gò Vấp' },
    { pattern: /\btan binh\b/, canonical: 'Quận Tân Bình' },
    { pattern: /\btan phu\b/, canonical: 'Quận Tân Phú' },
    { pattern: /\bphu nhuan\b/, canonical: 'Quận Phú Nhuận' },
    { pattern: /\bbinh tan\b/, canonical: 'Quận Bình Tân' },
    { pattern: /\bnha be\b/, canonical: 'Huyện Nhà Bè' },
    { pattern: /\bbinh chanh\b/, canonical: 'Huyện Bình Chánh' },
    { pattern: /\bcu chi\b/, canonical: 'Huyện Củ Chi' },
    { pattern: /\bhoc mon\b/, canonical: 'Huyện Hóc Môn' },
    // TP. Hà Nội
    { pattern: /\bcau giay\b/, canonical: 'Quận Cầu Giấy' },
    { pattern: /\bdong da\b/, canonical: 'Quận Đống Đa' },
    { pattern: /\bthanh xuan\b/, canonical: 'Quận Thanh Xuân' },
    { pattern: /\bhai ba trung\b/, canonical: 'Quận Hai Bà Trưng' },
    { pattern: /\bhoan kiem\b/, canonical: 'Quận Hoàn Kiếm' },
    { pattern: /\bba dinh\b/, canonical: 'Quận Ba Đình' },
    { pattern: /\btay ho\b/, canonical: 'Quận Tây Hồ' },
    { pattern: /\blong bien\b/, canonical: 'Quận Long Biên' },
    { pattern: /\bhoang mai\b/, canonical: 'Quận Hoàng Mai' },
    { pattern: /\bha dong\b/, canonical: 'Quận Hà Đông' },
    { pattern: /\bnam tu liem\b/, canonical: 'Quận Nam Từ Liêm' },
    { pattern: /\bbac tu liem\b/, canonical: 'Quận Bắc Từ Liêm' },
    { pattern: /\bgia lam\b/, canonical: 'Huyện Gia Lâm' },
    { pattern: /\b(dong anh|thu lam)\b/, canonical: 'Huyện Đông Anh' },
    { pattern: /\b(thanh tri|thanh liet)\b/, canonical: 'Huyện Thanh Trì' },
    { pattern: /\b(dan phuong|o dien)\b/, canonical: 'Huyện Đan Phượng' },
    { pattern: /\b(thuong tin|thuong phuc)\b/, canonical: 'Huyện Thường Tín' },
    { pattern: /\b(son tay|tung thien)\b/, canonical: 'TX. Sơn Tây' },
    { pattern: /\bchuong my\b/, canonical: 'Huyện Chương Mỹ' },
    // TP. Đà Nẵng, Hải Phòng, Cần Thơ, Khánh Hòa, Đồng Nai
    { pattern: /\bhai chau\b/, canonical: 'Quận Hải Châu' },
    { pattern: /\bson tra\b/, canonical: 'Quận Sơn Trà' },
    { pattern: /\bngu hanh son\b/, canonical: 'Quận Ngũ Hành Sơn' },
    { pattern: /\bthanh khe\b/, canonical: 'Quận Thanh Khê' },
    { pattern: /\bhong bang\b/, canonical: 'Quận Hồng Bàng' },
    { pattern: /\ble chan\b/, canonical: 'Quận Lê Chân' },
    { pattern: /\bhai an\b/, canonical: 'Quận Hải An' },
    { pattern: /\ban lao\b/, canonical: 'Huyện An Lão' },
    { pattern: /\bninh kieu\b/, canonical: 'Quận Ninh Kiều' },
    { pattern: /\bbinh thuy\b/, canonical: 'Quận Bình Thủy' },
    { pattern: /\b(nha trang|phuoc hoa)\b/, canonical: 'TP. Nha Trang' },
    { pattern: /\b(phan rang|bao an)\b/, canonical: 'TP. Phan Rang - Tháp Chàm' },
    { pattern: /\bninh hoa\b/, canonical: 'TX. Ninh Hòa' },
    { pattern: /\bdien khanh\b/, canonical: 'Huyện Diên Khánh' },
    { pattern: /\bbien hoa\b/, canonical: 'TP. Biên Hòa' },
    { pattern: /\btrang bom\b/, canonical: 'Huyện Trảng Bom' },
  ]

  for (const entry of knownDistricts) {
    if (entry.pattern.test(text)) {
      return entry.canonical
    }
  }

  return undefined
}

const PROVINCE_SHORT_PATTERNS: ReadonlyArray<{
  pattern: RegExp
  canonical: string
}> = [
  {
    pattern:
      /\b(tphcm|tp\.?\s*hcm|hcm|sai gon|ho chi minh|binh duong|ba ria[\s-]+vung tau)\b/,
    canonical: 'TP. Hồ Chí Minh',
  },
  {
    pattern:
      /\bha noi\b|\b(?:(?:o|tai|khu vuc|thanh pho)\s+|tp\.?\s*)hn\b/,
    canonical: 'TP. Hà Nội',
  },
  {
    pattern:
      /\b(?:da nang|quang nam)\b|\b(?:(?:o|tai|khu vuc|thanh pho)\s+|tp\.?\s*)dn\b/,
    canonical: 'TP. Đà Nẵng',
  },
  { pattern: /\b(hai phong|hai duong)\b/, canonical: 'TP. Hải Phòng' },
  { pattern: /\b(can tho|soc trang|hau giang)\b/, canonical: 'TP. Cần Thơ' },
  { pattern: /\b(thua thien hue|tp\.?\s*hue|hue)\b/, canonical: 'TP. Huế' },
]

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function detectProvince(rawText: string): string | undefined {
  const text = normalizeVietnameseText(rawText)
  const lowerRaw = rawText.toLowerCase()
  for (const entry of PROVINCE_SHORT_PATTERNS) {
    if (entry.pattern.test(text)) {
      return entry.canonical
    }
  }
  for (const province of VIETNAM_PROVINCES) {
    const accentedName = province.name.replace(/^TP\.\s*/i, '').trim().toLowerCase()
    const cleanName = normalizeVietnameseText(accentedName)
    if (!cleanName) continue
    const hasPreposition = new RegExp(
      `\\b(?:o|tai|khu vuc|tinh|thanh pho|tp\\.?)\\s+${escapeRegex(cleanName)}\\b`,
    ).test(text)
    const hasAccentedMatch = new RegExp(
      `(?<![\\p{L}\\p{N}])${escapeRegex(accentedName)}(?![\\p{L}\\p{N}])`,
      'u',
    ).test(lowerRaw)
    if (hasPreposition || hasAccentedMatch) {
      return province.name
    }
  }
  return undefined
}

export function classifyIntent(rawText: string): AssistantIntent {
  const text = normalizeVietnameseText(rawText)

  if (/(voucher|ma giam|khuyen mai|uu dai|giam gia|off peak|thap diem)/.test(text)) {
    return 'FIND_VOUCHER'
  }
  if (/(ghep doi|tim doi|keo|chia tien|doi thu|cap keo|team match)/.test(text)) {
    return 'FIND_MATCH'
  }
  const isVenueSearchPhrase =
    /\b(tim san|dat san|san\s+(?:bong da|cau long|pickleball|tennis|quan vot|bong ro|bong chuyen|5|7|11))\b/.test(text)
  const isExplicitProductBuy = /\b(mua|gia vot|gia giay|shop|san pham)\b/.test(text)
  if (isVenueSearchPhrase && !isExplicitProductBuy) {
    return 'FIND_VENUE'
  }
  // Tránh khớp nhầm "quần vợt" thành tìm mua vợt
  if (/(?:\bmua\b|(?<!quan\s)\bvot\b|\bgiay\b|\bbong\b(?!\s+(?:da|ro|chuyen|ban))|\bao dau\b|\bphu kien\b|\bdung cu\b|\bthue vot\b|\bshop\b|\bsan pham\b|cau long yonex|lining)/.test(text)) {
    return 'FIND_PRODUCT'
  }
  if (/(san|dat san|khung gio|gan day|choi|bong da|cau long|pickleball|tennis|quan vot|bong ro|bong chuyen)/.test(text)) {
    return 'FIND_VENUE'
  }

  return 'GENERAL_HELP'
}

function formatVnd(amount: bigint): string {
  return `${amount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}đ`
}

function extractProductKeyword(rawText: string): string | undefined {
  const text = normalizeVietnameseText(rawText)
  const brands = ['yonex', 'lining', 'victor', 'mizuno', 'nike', 'adidas', 'joola', 'kamito', 'asics']
  for (const brand of brands) {
    if (text.includes(brand)) {
      return brand
    }
  }
  return undefined
}

export async function getActiveAiSession(userId: number, req?: Request) {
  return getOrCreateAiAssistantChat(userId, undefined, req)
}

export async function askAssistant(
  userId: number,
  input: AskAssistantBodyInput,
  req?: Request,
) {
  const chat = await getOrCreateAiAssistantChat(userId, input.chatId, req)

  const userMessage = await appendChatMessageAndEmit({
    chatId: chat.id,
    userId,
    senderId: userId,
    senderType: SenderType.CUSTOMER,
    content: input.message,
  })

  const intent = classifyIntent(input.message)
  const sportType = input.context?.sportType ?? detectSportType(input.message)
  const districtRaw = input.context?.district ?? detectDistrict(input.message)
  const district = districtRaw ? normalizeLocationName(districtRaw) : undefined
  const province = !district ? detectProvince(input.message) : undefined
  const maxPrice = input.context?.maxPrice ?? detectBudgetVnd(input.message)

  let replyContent: string
  let cards: Prisma.InputJsonValue = []
  let quickReplies: string[]

  if (intent === 'FIND_VENUE') {
    const venues = await assistantRepo.findRecommendedVenues({
      sportType,
      province,
      district,
      maxPricePerHour: maxPrice,
      limit: DEFAULT_SUGGESTION_LIMIT,
    })

    const serialized = venues.map((venue) => {
      const lowestPrice = venue.courts[0]?.basePricePerHour ?? null
      return {
        id: venue.id,
        name: venue.name,
        slug: venue.slug,
        district: venue.district,
        fullAddress: venue.fullAddress,
        averageRating: Number(venue.averageRating),
        reviewCount: venue.reviewCount,
        minPricePerHour: lowestPrice !== null ? lowestPrice.toString() : null,
      }
    })
    cards = serialized as Prisma.InputJsonValue

    if (serialized.length === 0) {
      replyContent =
        'Hiện chưa tìm thấy cụm sân phù hợp với bộ lọc bạn yêu cầu. Bạn có thể mở rộng khu vực hoặc bỏ giới hạn giá để mình gợi ý thêm nhé.'
      quickReplies = ['Gợi ý sân nổi bật', 'Xem voucher giảm giá', 'Tìm kèo ghép đội']
    } else {
      const lines = serialized.map(
        (v, idx) =>
          `${idx + 1}. ${v.name} (${v.district}) - ${v.averageRating}★${v.minPricePerHour ? `, từ ${formatVnd(BigInt(v.minPricePerHour))}/giờ` : ''}`,
      )
      replyContent = `Mình gợi ý cho bạn ${serialized.length} cụm sân phù hợp:\n${lines.join('\n')}`
      quickReplies = ['Xem mã giảm giá đặt sân', 'Tìm dụng cụ thể thao', 'Tìm kèo ghép đội']
    }
  } else if (intent === 'FIND_PRODUCT') {
    const keyword = extractProductKeyword(input.message)
    const products = await assistantRepo.findRecommendedProducts({
      sportType,
      keyword,
      maxPrice,
      limit: DEFAULT_SUGGESTION_LIMIT,
    })

    const serialized = products.map((product) => ({
      id: product.id,
      name: product.name,
      slug: product.slug,
      brandName: product.brandName,
      specs: product.specs,
      salePrice: product.salePrice.toString(),
      thumbnailUrl: product.thumbnailUrl,
      averageRating: Number(product.averageRating),
      shopName: product.shop.name,
    }))
    cards = serialized as Prisma.InputJsonValue

    if (serialized.length === 0) {
      replyContent =
        'Mình chưa tìm thấy sản phẩm đúng với yêu cầu hiện tại. Bạn thử nêu rõ môn thể thao (cầu lông, bóng đá, pickleball...) hoặc tầm giá để mình lọc lại nhé.'
      quickReplies = ['Vợt cầu lông dưới 2 triệu', 'Giày bóng đá', 'Xem voucher mua sắm']
    } else {
      const lines = serialized.map(
        (p, idx) =>
          `${idx + 1}. ${p.name} (${p.brandName}) - ${formatVnd(BigInt(p.salePrice))} tại ${p.shopName}`,
      )
      replyContent = `Mình tìm thấy ${serialized.length} sản phẩm phù hợp trên sàn:\n${lines.join('\n')}`
      quickReplies = ['Xem mã giảm giá đơn hàng', 'Tìm sân gần Quận 7']
    }
  } else if (intent === 'FIND_VOUCHER') {
    const rawVouchers = await assistantRepo.findActivePublicVouchers(
      new Date(),
      DEFAULT_SUGGESTION_LIMIT * 2,
    )
    const available = rawVouchers
      .filter((v) => v.usedCount < v.totalUsageLimit)
      .slice(0, DEFAULT_SUGGESTION_LIMIT)

    const serialized = available.map((v) => ({
      id: v.id,
      code: v.code,
      voucherCategory: v.voucherCategory,
      appliesTo: v.appliesTo,
      discountType: v.discountType,
      discountValue: v.discountValue.toString(),
      minOrderValue: v.minOrderValue.toString(),
      maxDiscountAmt: v.maxDiscountAmt !== null ? v.maxDiscountAmt.toString() : null,
      endDate: v.endDate.toISOString(),
    }))
    cards = serialized as Prisma.InputJsonValue

    if (serialized.length === 0) {
      replyContent =
        'Hiện tại chưa có mã khuyến mãi công khai nào đang mở. Bạn có thể mời bạn bè qua link giới thiệu để nhận voucher thưởng 50.000đ nhé!'
      quickReplies = ['Tìm sân gần tôi', 'Tìm dụng cụ thể thao']
    } else {
      const lines = serialized.map((v, idx) => {
        const valueLabel =
          v.discountType === DiscountType.PERCENTAGE
            ? `giảm ${v.discountValue}%`
            : `giảm ${formatVnd(BigInt(v.discountValue))}`
        return `${idx + 1}. Mã ${v.code} - ${valueLabel} (đơn từ ${formatVnd(BigInt(v.minOrderValue))})`
      })
      replyContent = `Hiện có ${serialized.length} mã ưu đãi đang áp dụng:\n${lines.join('\n')}`
      quickReplies = ['Tìm sân bóng đá Quận 7', 'Tìm dụng cụ thể thao']
    }
  } else if (intent === 'FIND_MATCH') {
    const matches = await assistantRepo.findOpenPublicMatches({
      sportType,
      province,
      district,
      now: new Date(),
      limit: DEFAULT_SUGGESTION_LIMIT,
    })

    const serialized = matches.map((m) => ({
      id: m.id,
      hostTeamName: m.hostTeamName,
      sportType: m.sportType,
      skillLevel: m.skillLevel,
      hostSlots: m.hostSlots,
      currentSlots: m.currentSlots,
      targetSlots: m.targetSlots,
      remainingSlots: m.targetSlots - m.currentSlots,
      inviteCode: m.inviteCode,
      province: m.province,
      district: m.district,
      matchDate: m.matchDate.toISOString(),
      venueName: m.booking?.court.venue.name ?? null,
      totalAmount: m.booking ? m.booking.finalAmount.toString() : null,
    }))
    cards = serialized as Prisma.InputJsonValue

    if (serialized.length === 0) {
      replyContent =
        'Hiện chưa có kèo ghép đội công khai nào đúng tiêu chí của bạn. Bạn có thể tự tạo phòng ghép đội và gửi link mời bạn bè tham gia nhé!'
      quickReplies = ['Tìm sân bóng đá gần tôi', 'Xem voucher giảm giá']
    } else {
      const lines = serialized.map(
        (m, idx) =>
          `${idx + 1}. Đội ${m.hostTeamName} (${m.sportType} • ${m.skillLevel}) tại ${m.venueName ?? m.district} - còn thiếu ${m.remainingSlots}/${m.targetSlots} suất`,
      )
      replyContent = `Có ${serialized.length} kèo đang tìm thành viên:\n${lines.join('\n')}`
      quickReplies = ['Xem voucher chia kèo', 'Tìm dụng cụ thuê tại sân']
    }
  } else {
    replyContent =
      'Xin chào! Mình là trợ lý AI của DatSanVN. Mình có thể giúp bạn tìm sân thể thao theo quận/giá, tìm kèo ghép đội chia tiền, gợi ý dụng cụ cầu lông/bóng đá/pickleball và tra cứu mã giảm giá đang mở. Bạn đang cần hỗ trợ gì nào?'
    quickReplies = [
      'Tìm sân bóng đá Quận 7 dưới 300k',
      'Gợi ý vợt cầu lông Yonex',
      'Xem mã giảm giá hôm nay',
      'Tìm kèo ghép đội',
    ]
  }

  const metadata: Prisma.InputJsonObject = {
    intent,
    detectedFilters: {
      ...(sportType ? { sportType } : {}),
      ...(province ? { province } : {}),
      ...(district ? { district } : {}),
      ...(maxPrice !== undefined ? { maxPrice: maxPrice.toString() } : {}),
    },
    cards,
    quickReplies,
  }

  const assistantMessage = await appendChatMessageAndEmit({
    chatId: chat.id,
    userId,
    senderId: null,
    senderType: SenderType.AI_BOT,
    content: replyContent,
    metadata,
  })

  return {
    chatId: chat.id,
    intent,
    userMessage,
    assistantMessage,
  }
}

export async function getRecommendations(query: RecommendationsQueryInput) {
  const normalizedDistrict = query.district
    ? normalizeLocationName(query.district)
    : undefined

  const [venues, products] = await Promise.all([
    assistantRepo.findRecommendedVenues({
      sportType: query.sportType,
      district: normalizedDistrict,
      maxPricePerHour: query.maxPrice,
      limit: query.limit,
    }),
    assistantRepo.findRecommendedProducts({
      sportType: query.sportType,
      maxPrice: query.maxPrice,
      limit: query.limit,
    }),
  ])

  return {
    venues,
    products,
  }
}
