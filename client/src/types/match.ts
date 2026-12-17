import type { PaymentStatus, SportType } from './booking'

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
}

export interface ApplyShareVoucherRequest {
  voucherCode: string
}
