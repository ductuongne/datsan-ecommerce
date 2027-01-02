import { daysFromNow } from './helpers'

export const VENUE_REVIEW_COMMENTS_GOOD = [
  'Mặt sân đẹp, đèn LED sáng rõ, giữ chỗ qua VietQR rất tiện.',
  'Nhân viên nhiệt tình, sân sạch sẽ, có nước lạnh tại quầy.',
  'Đặt sân giờ cao điểm nhanh gọn, không bị trùng lịch.',
  'Bãi đỗ xe rộng, phòng thay đồ thoáng, sẽ quay lại thường xuyên.',
  'Chất lượng sân vượt mong đợi so với mức giá.',
] as const

export const VENUE_REVIEW_COMMENTS_MID = [
  'Sân ổn nhưng giờ tối hơi đông, cần đặt sớm hơn.',
  'Đèn ổn, nước uống giá hợp lý, gửi xe hơi chật vào cuối tuần.',
  'Mặt sân tạm ổn, mong sân bảo dưỡng thêm lưới.',
] as const

export const VENUE_REVIEW_COMMENTS_BAD = [
  'Sân có vài chỗ đọng nước nhỏ sau cơn mưa.',
  'Chờ nhận sân hơi lâu so với giờ hẹn.',
] as const

export const PRODUCT_REVIEW_COMMENTS_GOOD = [
  'Hàng chính hãng, đóng gói cẩn thận, giao nhanh đúng hẹn.',
  'Chất lượng tốt, dùng rất êm và bền trong các trận cuối tuần.',
  'Đúng mô tả, giá hợp lý, shop tư vấn nhiệt tình.',
  'Sản phẩm hoàn thiện chắc chắn, cầm rất đầm tay khi thi đấu.',
  'Giao hàng nhanh, mẫu mã đẹp hơn hình, rất đáng tiền.',
] as const

export const PRODUCT_REVIEW_COMMENTS_MID = [
  'Sản phẩm ổn trong tầm giá, đóng gói ở mức chấp nhận được.',
  'Dùng tạm ổn cho nhu cầu tập luyện, giao hàng hơi chậm một chút.',
  'Chất lượng đúng mô tả nhưng màu thực tế hơi khác ảnh nhẹ.',
] as const

export const PRODUCT_REVIEW_COMMENTS_BAD = [
  'Hộp bị móp nhẹ khi vận chuyển, mong shop bọc kỹ hơn.',
  'Sản phẩm chưa thật sự phù hợp tay mình, cần thêm hướng dẫn chọn size.',
] as const

export interface SeedReviewRow {
  userId: number
  venueId?: number | null
  bookingId?: number | null
  productId?: number | null
  orderItemId?: number | null
  rating: number
  content: string
  courtName?: string | null
  partnerReply?: string | null
  isHidden: boolean
  createdAt: Date
}

export interface RatingSyncTarget {
  id: number
  averageRating: number
  reviewCount: number
}

function pickFromList<T>(rng: () => number, items: readonly T[]): T {
  const index = Math.min(items.length - 1, Math.floor(rng() * items.length))
  return items[index]
}

function pickWeightedRating(
  rng: () => number,
  weights: readonly { value: number; weight: number }[],
): number {
  const total = weights.reduce((acc, item) => acc + item.weight, 0)
  let threshold = rng() * total
  for (const item of weights) {
    threshold -= item.weight
    if (threshold <= 0) return item.value
  }
  return weights[weights.length - 1].value
}

function randIntInclusive(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1))
}

export function pickReviewComment(
  kind: 'product' | 'venue',
  rating: number,
  rng: () => number,
): string {
  if (kind === 'venue') {
    if (rating >= 4) return pickFromList(rng, VENUE_REVIEW_COMMENTS_GOOD)
    if (rating === 3) return pickFromList(rng, VENUE_REVIEW_COMMENTS_MID)
    return pickFromList(rng, VENUE_REVIEW_COMMENTS_BAD)
  }
  if (rating >= 4) return pickFromList(rng, PRODUCT_REVIEW_COMMENTS_GOOD)
  if (rating === 3) return pickFromList(rng, PRODUCT_REVIEW_COMMENTS_MID)
  return pickFromList(rng, PRODUCT_REVIEW_COMMENTS_BAD)
}

export function buildCoverageProductReviews(params: {
  productIds: number[]
  existingVisibleCountByProductId: ReadonlyMap<number, number>
  customerIds: number[]
  minVisiblePerProduct: number
  maxVisiblePerProduct: number
  baseDate: Date
  rng: () => number
}): SeedReviewRow[] {
  const {
    productIds,
    existingVisibleCountByProductId,
    customerIds,
    minVisiblePerProduct,
    maxVisiblePerProduct,
    baseDate,
    rng,
  } = params
  if (customerIds.length === 0 || minVisiblePerProduct <= 0) return []

  const rows: SeedReviewRow[] = []
  const ratingWeights = [
    { value: 5, weight: 55 },
    { value: 4, weight: 30 },
    { value: 3, weight: 10 },
    { value: 2, weight: 3 },
    { value: 1, weight: 2 },
  ] as const

  for (let pIdx = 0; pIdx < productIds.length; pIdx++) {
    const productId = productIds[pIdx]
    const currentCount = existingVisibleCountByProductId.get(productId) ?? 0
    if (currentCount >= minVisiblePerProduct) continue

    const targetCount = randIntInclusive(
      rng,
      minVisiblePerProduct,
      Math.max(minVisiblePerProduct, maxVisiblePerProduct),
    )
    const missing = Math.max(0, targetCount - currentCount)

    for (let k = 0; k < missing; k++) {
      const userId = customerIds[(pIdx * 7 + k * 3) % customerIds.length]
      const rating = pickWeightedRating(rng, ratingWeights)
      const dayOffset = -randIntInclusive(rng, 2, 150)
      rows.push({
        userId,
        productId,
        orderItemId: null,
        rating,
        content: pickReviewComment('product', rating, rng),
        partnerReply: rng() < 0.35 ? 'Cảm ơn bạn đã ủng hộ cửa hàng DatSanVN!' : null,
        isHidden: false,
        createdAt: daysFromNow(
          dayOffset,
          randIntInclusive(rng, 8, 21),
          randIntInclusive(rng, 0, 59),
          baseDate,
        ),
      })
    }
  }

  return rows
}

export function buildCoverageVenueReviews(params: {
  venues: Array<{ id: number; courtNames: string[] }>
  existingVisibleCountByVenueId: ReadonlyMap<number, number>
  customerIds: number[]
  minVisiblePerVenue: number
  maxVisiblePerVenue: number
  baseDate: Date
  rng: () => number
}): SeedReviewRow[] {
  const {
    venues,
    existingVisibleCountByVenueId,
    customerIds,
    minVisiblePerVenue,
    maxVisiblePerVenue,
    baseDate,
    rng,
  } = params
  if (customerIds.length === 0 || minVisiblePerVenue <= 0) return []

  const rows: SeedReviewRow[] = []
  const ratingWeights = [
    { value: 5, weight: 52 },
    { value: 4, weight: 30 },
    { value: 3, weight: 12 },
    { value: 2, weight: 4 },
    { value: 1, weight: 2 },
  ] as const

  for (let vIdx = 0; vIdx < venues.length; vIdx++) {
    const venue = venues[vIdx]
    const currentCount = existingVisibleCountByVenueId.get(venue.id) ?? 0
    if (currentCount >= minVisiblePerVenue) continue

    const targetCount = randIntInclusive(
      rng,
      minVisiblePerVenue,
      Math.max(minVisiblePerVenue, maxVisiblePerVenue),
    )
    const missing = Math.max(0, targetCount - currentCount)

    for (let k = 0; k < missing; k++) {
      const userId = customerIds[(vIdx * 5 + k * 3) % customerIds.length]
      const rating = pickWeightedRating(rng, ratingWeights)
      const dayOffset = -randIntInclusive(rng, 2, 150)
      const courtName =
        venue.courtNames.length > 0
          ? venue.courtNames[(vIdx + k) % venue.courtNames.length]
          : null
      rows.push({
        userId,
        venueId: venue.id,
        bookingId: null,
        rating,
        content: pickReviewComment('venue', rating, rng),
        courtName,
        partnerReply:
          rng() < 0.4
            ? 'Cảm ơn bạn đã đặt sân và đánh giá! Hẹn gặp lại bạn ở trận tiếp theo.'
            : null,
        isHidden: false,
        createdAt: daysFromNow(
          dayOffset,
          randIntInclusive(rng, 8, 21),
          randIntInclusive(rng, 0, 59),
          baseDate,
        ),
      })
    }
  }

  return rows
}

export function buildRatingSyncTargets(
  allIds: number[],
  statMap: ReadonlyMap<number, { avg: number; count: number }>,
): RatingSyncTarget[] {
  return allIds.map((id) => {
    const st = statMap.get(id)
    if (!st || st.count <= 0) {
      return { id, averageRating: 0, reviewCount: 0 }
    }
    return {
      id,
      averageRating: Number(st.avg.toFixed(2)),
      reviewCount: st.count,
    }
  })
}
