import type { BookingItem, PaymentStatus, SportType } from './booking'

export type SkillLevel = 'NEWBIE' | 'INTERMEDIATE' | 'ADVANCED' | 'ALL_LEVELS'

export type MatchStatus =
  | 'WAITING_OPPONENT'
  | 'MATCHED'
  | 'EXPIRED'
  | 'CANCELLED'

export type TeamSide = 'HOST_TEAM' | 'GUEST_TEAM'

export interface MatchUserBrief {
  id: number
  fullName: string
  avatarUrl: string | null
}

export interface TeamMatchMemberItem {
  id: number
  teamMatchId: number
  userId: number
  slots: number
  joinedAt: string
  user?: MatchUserBrief
}

export interface SplitPaymentShareItem {
  id: number
  teamMatchId: number
  bookingId: number
  userId: number
  slots: number
  voucherCode: string | null
  discountAmount: string
  teamSide: TeamSide
  shareAmount: string
  qrCodeUrl: string | null
  transferContent: string
  status: PaymentStatus
  paidAt: string | null
  expiresAt: string
  user?: MatchUserBrief
}

export interface TeamMatchBookingItem extends BookingItem {
  splitShares?: SplitPaymentShareItem[]
}

export interface TeamMatchItem {
  id: number
  bookingId: number | null
  hostUserId: number
  hostTeamName: string
  sportType: SportType
  skillLevel: SkillLevel
  province: string
  district: string
  matchDate: string
  preferredStartTime: string
  preferredEndTime: string
  hostSlots: number
  targetSlots: number
  currentSlots: number
  inviteCode: string
  isPublic: boolean
  matchDeadline: string
  status: MatchStatus
  createdAt: string
  host?: MatchUserBrief
  members?: TeamMatchMemberItem[]
  booking?: TeamMatchBookingItem | null
}

export interface CreateTeamMatchRequest {
  hostTeamName: string
  sportType: SportType
  skillLevel: SkillLevel
  province: string
  district: string
  matchDate: string
  preferredStartTime: string
  preferredEndTime: string
  hostSlots: number
  targetSlots: number
  isPublic?: boolean
  matchDeadline: string
}

export interface ListPublicMatchesQuery {
  page?: number
  limit?: number
  sportType?: SportType
  skillLevel?: SkillLevel
  province?: string
  district?: string
  date?: string
  neededSlots?: number
}

export interface JoinMatchRequest {
  slots: number
}

export interface AttachMatchBookingRequest {
  courtId: number
  bookingDate?: string
  startTime: string
  endTime: string
  hostVoucherCode?: string
  sessionId?: string
  utmSource?: string
  utmMedium?: string
  utmCampaign?: string
}

export interface ApplyShareVoucherRequest {
  voucherCode: string
}

export type TransactionType = 'PAYMENT' | 'WALLET_TOPUP' | 'WALLET_REFUND'

export type PaymentProvider = 'VIETQR' | 'INTERNAL_WALLET'

export interface PaymentTargetRequest {
  bookingId?: number
  orderId?: number
  splitShareId?: number
  coverRemainingMatchId?: number
}

export interface WalletTopupRequest {
  amount: string
}

export interface VietQrPaymentData {
  amount: string
  transferContent: string
  qrCodeUrl: string | null
  bookingId?: number | null
  orderId?: number | null
  splitShareId?: number | null
}

export interface WalletBalanceData {
  id: number
  walletBalance: string
}

export interface PaymentTransactionItem {
  id: number
  userId: number
  bookingId: number | null
  orderId: number | null
  splitShareId: number | null
  transactionType: TransactionType
  provider: PaymentProvider
  providerTransId: string
  amount: string
  errorCode: string | null
  status: PaymentStatus
  createdAt: string
  booking?: { bookingCode: string } | null
  order?: { orderCode: string } | null
}

export interface ListMyTransactionsQuery {
  page?: number
  limit?: number
  transactionType?: TransactionType
  status?: PaymentStatus
  onlyPayouts?: boolean
}

export interface AdminPaymentTransactionItem extends PaymentTransactionItem {
  user?: { id: number; fullName: string; email: string }
  booking?: { bookingCode: string } | null
  order?: { orderCode: string } | null
}

export interface ListAdminTransactionsQuery {
  page?: number
  limit?: number
  transactionType?: TransactionType
  provider?: PaymentProvider
  status?: PaymentStatus
  errorCode?: string
  excludePayouts?: boolean
  search?: string
  from?: string
  to?: string
}

export interface SandboxVietQrRequest {
  transferContent: string
  amount: string
}

export interface SandboxVietQrResponse {
  processed?: boolean
  ignored?: boolean
  reason?: string
  status?: PaymentStatus
  transactionId?: number
  errorCode?: string
}

export type SignedDocumentType = 'BOOKING_TICKET' | 'ORDER_INVOICE'

export interface VerifyDocumentRequest {
  docType: SignedDocumentType
  code: string
  amount: string
  paymentStatus: string
  issuedAt: string
  signature: string
}

export interface VerifyDocumentResponse {
  valid: boolean
  docType: SignedDocumentType
  code: string
  algorithm: string
}

export interface WalletTopupStatusData {
  paid: boolean
  transactionId: number | null
  amount: string | null
  paidAt: string | null
}
