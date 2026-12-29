import type { PaginationMeta } from './api'
import type { SportType } from './booking'

export type VoucherCategory =
  | 'NEW_USER'
  | 'MATCH_INVITE'
  | 'OFF_PEAK'
  | 'REFERRAL_REWARD'
  | 'GENERAL'
  | 'SHOP_ONLY'

export type VoucherAppliesTo = 'BOOKING' | 'ORDER' | 'BOTH'

export type DiscountType = 'FIXED_AMOUNT' | 'PERCENTAGE'

export type VoucherTargetType = 'BOOKING' | 'ORDER' | 'SPLIT_SHARE'

export interface VoucherItem {
  id: number
  shopId: number | null
  shop?: { id: number; name: string } | null
  ownerUserId: number | null
  code: string
  voucherCategory: VoucherCategory
  appliesTo: VoucherAppliesTo
  discountType: DiscountType
  discountValue: string
  minOrderValue: string
  maxDiscountAmt: string | null
  applicableStartTime: string | null
  applicableEndTime: string | null
  totalUsageLimit: number
  usedCount: number
  userUsageLimit: number
  startDate: string
  endDate: string
  version: number
  isActive: boolean
}

export interface CreateVoucherRequest {
  shopId?: number | null
  ownerUserId?: number | null
  code: string
  voucherCategory: VoucherCategory
  appliesTo?: VoucherAppliesTo
  discountType: DiscountType
  discountValue: string
  minOrderValue?: string
  maxDiscountAmt?: string | null
  applicableStartTime?: string | null
  applicableEndTime?: string | null
  totalUsageLimit: number
  userUsageLimit?: number
  startDate: string
  endDate: string
  isActive?: boolean
}

export type UpdateVoucherRequest = Partial<Omit<CreateVoucherRequest, 'shopId' | 'ownerUserId' | 'code'>>

export interface ValidateVoucherRequest {
  code: string
  targetType: VoucherTargetType
  orderAmount: string
  shopId?: number
  slotStartTime?: string
  slotEndTime?: string
}

export interface VoucherValidationData {
  voucherId: number
  code: string
  discountType: DiscountType
  discountValue: string
  discountAmount: string
  finalAmount: string
}

export interface ListVouchersQuery {
  page?: number
  limit?: number
  shopId?: number
  appliesTo?: VoucherAppliesTo
  voucherCategory?: VoucherCategory
  isActive?: boolean
  includeAll?: boolean
  search?: string
}

export interface EligibleVouchersQuery {
  targetType: VoucherTargetType
  orderAmount?: string
  shopId?: number
  slotStartTime?: string
  slotEndTime?: string
}

export interface EligibleVoucherOption {
  voucher: VoucherItem
  eligible: boolean
  ineligibleReason: string | null
  estimatedDiscount: string
  isPersonal: boolean
}

export type ReferralStatus = 'REGISTERED' | 'FIRST_ORDER_PAID' | 'REWARDED'

export interface ReferralLinkItem {
  id: number
  code: string
  clickCount: number
  shareUrl: string
  createdAt: string
}

export interface ReferralRecordItem {
  id: number
  status: ReferralStatus
  createdAt: string
  referredUser: {
    id: number
    fullName: string
    avatarUrl: string | null
    createdAt?: string
  }
  rewardVoucher: {
    id: number
    code: string
    discountType?: DiscountType
    discountValue: string
    endDate: string
    usedCount?: number
    totalUsageLimit?: number
  } | null
}

export interface ReferralOverviewData {
  link: ReferralLinkItem
  stats: {
    totalClicks: number
    totalRegistered: number
    totalRewarded: number
    conversionRate: number
  }
  records: ReferralRecordItem[]
  pagination?: PaginationMeta
}

export interface ReviewItem {
  id: number
  userId: number
  venueId: number | null
  productId: number | null
  bookingId: number | null
  orderItemId: number | null
  rating: number
  content: string
  courtName: string | null
  mediaUrls: string[]
  partnerReply: string | null
  isHidden: boolean
  createdAt: string
  user?: {
    id: number
    fullName: string
    avatarUrl: string | null
  }
  venue?: {
    id: number
    ownerId: number
    name: string
    slug: string
  } | null
  product?: {
    id: number
    shopId: number
    name: string
    slug: string
    shop?: {
      id: number
      ownerId: number
      name: string
    }
  } | null
}

export interface ReviewSummaryData {
  averageRating: number
  reviewCount: number
  distribution: Record<1 | 2 | 3 | 4 | 5, number>
}

export interface CreateReviewRequest {
  venueId?: number
  productId?: number
  bookingId?: number
  orderItemId?: number
  rating: number
  content: string
  mediaUrls?: string[]
}

export interface ReplyReviewRequest {
  partnerReply: string
}

export interface ToggleReviewVisibilityRequest {
  isHidden: boolean
  reason?: string
}

export interface ListReviewsQuery {
  page?: number
  limit?: number
  venueId?: number
  productId?: number
  rating?: number
  isHidden?: boolean
  includeHidden?: boolean
  unrepliedOnly?: boolean
}

export type ChatType = 'VENUE_SUPPORT' | 'SHOP_SUPPORT' | 'AI_ASSISTANT'

export type ChatStatus = 'OPEN' | 'CLOSED'

export type SenderType = 'CUSTOMER' | 'PARTNER' | 'AI_BOT' | 'SYSTEM'

export interface ChatMessageItem {
  id: string
  chatId: number
  senderId: number | null
  senderType: SenderType
  content: string
  metadata: Record<string, unknown> | null
  sendDate: string
  isRead: boolean
  sender?: {
    id: number
    fullName: string
    avatarUrl: string | null
  } | null
}

export interface ChatConversationItem {
  id: number
  userId: number
  venueId: number | null
  shopId: number | null
  chatType: ChatType
  status: ChatStatus
  startedAt: string
  endedAt: string | null
  user?: {
    id: number
    fullName: string
    avatarUrl: string | null
  }
  venue?: {
    id: number
    name: string
    slug: string
  } | null
  shop?: {
    id: number
    name: string
    slug: string
    logoUrl: string
  } | null
  messages?: ChatMessageItem[]
}

export interface UnreadChatSummary {
  customerUnread: number
  partnerUnread: number
  totalUnread: number
}

export interface OpenChatRequest {
  chatType: ChatType
  venueId?: number | null
  shopId?: number | null
}

export interface SendMessageRequest {
  content: string
  metadata?: Record<string, unknown>
}

export type NotificationEventType =
  | 'ORDER_STATUS_UPDATED'
  | 'RETURN_REQUEST_UPDATED'
  | 'REFERRAL_REWARD_EARNED'
  | 'NEW_REVIEW_RECEIVED'
  | 'ABANDONED_CART_REMINDER'
  | 'SYSTEM_ALERT'

export interface RealtimeNotificationPayload {
  type: NotificationEventType
  title: string
  message: string
  data?: Record<string, string | number | boolean | null>
  createdAt?: string
}

export type AssistantIntent =
  | 'FIND_VENUE'
  | 'FIND_PRODUCT'
  | 'FIND_VOUCHER'
  | 'FIND_MATCH'
  | 'GENERAL_HELP'

export interface AskAssistantRequest {
  chatId?: number
  message: string
  context?: {
    district?: string
    sportType?: SportType
    maxPrice?: string
  }
}

export interface AssistantRecommendationsQuery {
  sportType?: SportType
  district?: string
  maxPrice?: string
  limit?: number
}

export interface AssistantRecommendationsData {
  venues: Array<{
    id: number
    name: string
    slug: string
    district: string
    province: string
    averageRating: string
    minPricePerHour?: string
    courts?: Array<{
      id: number
      sportType: SportType
      basePricePerHour: string
    }>
  }>
  products: Array<{
    id: number
    name: string
    slug: string
    brandName: string
    salePrice: string
    thumbnailUrl: string
  }>
}

export interface AssistantAskResponse {
  chatId: number
  intent: AssistantIntent
  userMessage: ChatMessageItem
  assistantMessage: ChatMessageItem
}

export interface AdminReferralOverviewData {
  summary: {
    totalLinks: number
    totalClicks: number
    totalRegistered: number
    totalRewarded: number
    conversionRatePercent: number
  }
  topReferrers: Array<{
    linkId: number
    code: string
    user: { id: number; fullName: string; email: string }
    clickCount: number
    registeredCount: number
    rewardedCount: number
  }>
}

export interface AssistantVenueCard {
  id: number
  name: string
  slug: string
  district: string
  fullAddress: string
  averageRating: number
  reviewCount: number
  minPricePerHour: string | null
}

export interface AssistantProductCard {
  id: number
  name: string
  slug: string
  brandName: string
  specs: string | null
  salePrice: string
  thumbnailUrl: string
  averageRating: number
  shopName: string
}

export interface AssistantVoucherCard {
  id: number
  code: string
  voucherCategory: VoucherCategory
  appliesTo: VoucherAppliesTo
  discountType: DiscountType
  discountValue: string
  minOrderValue: string
  maxDiscountAmt: string | null
  endDate: string
}

export interface AssistantMatchCard {
  id: number
  hostTeamName: string
  sportType: SportType
  skillLevel: string
  hostSlots: number
  currentSlots: number
  targetSlots: number
  remainingSlots: number
  inviteCode: string
  province: string
  district: string
  matchDate: string
  venueName: string | null
  totalAmount: string | null
}

interface AssistantDetectedFilters {
  sportType?: SportType
  district?: string
  maxPrice?: string
}

export type AssistantMessageMetadata =
  | {
      intent: 'FIND_VENUE'
      detectedFilters?: AssistantDetectedFilters
      cards?: AssistantVenueCard[]
      quickReplies?: string[]
    }
  | {
      intent: 'FIND_PRODUCT'
      detectedFilters?: AssistantDetectedFilters
      cards?: AssistantProductCard[]
      quickReplies?: string[]
    }
  | {
      intent: 'FIND_VOUCHER'
      detectedFilters?: AssistantDetectedFilters
      cards?: AssistantVoucherCard[]
      quickReplies?: string[]
    }
  | {
      intent: 'FIND_MATCH'
      detectedFilters?: AssistantDetectedFilters
      cards?: AssistantMatchCard[]
      quickReplies?: string[]
    }
  | {
      intent?: 'GENERAL_HELP'
      detectedFilters?: AssistantDetectedFilters
      cards?: never[]
      quickReplies?: string[]
    }
