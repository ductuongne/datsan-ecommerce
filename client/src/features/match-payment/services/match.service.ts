import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  ApplyShareVoucherRequest,
  AttachMatchBookingRequest,
  CreateTeamMatchRequest,
  JoinMatchRequest,
  ListPublicMatchesQuery,
  SplitPaymentShareItem,
  TeamMatchItem,
} from '@/types/match'

export async function listPublicMatches(
  query: ListPublicMatchesQuery = {},
): Promise<ApiSuccessResponse<TeamMatchItem[]>> {
  const params = new URLSearchParams()
  if (query.page) params.set('page', String(query.page))
  if (query.limit) params.set('limit', String(query.limit))
  if (query.sportType) params.set('sportType', query.sportType)
  if (query.skillLevel) params.set('skillLevel', query.skillLevel)
  if (query.province) params.set('province', query.province)
  if (query.district) params.set('district', query.district)
  if (query.date) params.set('date', query.date)
  if (query.neededSlots !== undefined) params.set('neededSlots', String(query.neededSlots))
  const qs = params.toString()
  return apiFetch<TeamMatchItem[]>(`/match-payment/team-matches${qs ? `?${qs}` : ''}`)
}

export async function listMyMatches(
  page = 1,
  limit = 10,
): Promise<ApiSuccessResponse<TeamMatchItem[]>> {
  return apiFetch<TeamMatchItem[]>(
    `/match-payment/team-matches/mine?page=${page}&limit=${limit}`,
  )
}

export async function getMatchByInviteCode(inviteCode: string): Promise<TeamMatchItem> {
  const res = await apiFetch<TeamMatchItem>(
    `/match-payment/team-matches/invite/${encodeURIComponent(inviteCode)}`,
  )
  return res.data
}

export async function createTeamMatch(payload: CreateTeamMatchRequest): Promise<TeamMatchItem> {
  const res = await apiFetch<TeamMatchItem>('/match-payment/team-matches', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function joinTeamMatch(
  inviteCode: string,
  payload: JoinMatchRequest,
): Promise<TeamMatchItem> {
  const res = await apiFetch<TeamMatchItem>(
    `/match-payment/team-matches/invite/${encodeURIComponent(inviteCode)}/join`,
    {
      method: 'POST',
      body: payload,
    },
  )
  return res.data
}

export async function leaveTeamMatch(matchId: number): Promise<TeamMatchItem> {
  const res = await apiFetch<TeamMatchItem>(`/match-payment/team-matches/${matchId}/leave`, {
    method: 'POST',
  })
  return res.data
}

export async function cancelTeamMatch(matchId: number): Promise<TeamMatchItem> {
  const res = await apiFetch<TeamMatchItem>(`/match-payment/team-matches/${matchId}/cancel`, {
    method: 'PATCH',
  })
  return res.data
}

export async function attachMatchBooking(
  matchId: number,
  payload: AttachMatchBookingRequest,
): Promise<TeamMatchItem> {
  const res = await apiFetch<TeamMatchItem>(`/match-payment/team-matches/${matchId}/booking`, {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function detachMatchBooking(matchId: number): Promise<TeamMatchItem> {
  const res = await apiFetch<TeamMatchItem>(`/match-payment/team-matches/${matchId}/booking`, {
    method: 'DELETE',
  })
  return res.data
}

export async function applyShareVoucher(
  matchId: number,
  payload: ApplyShareVoucherRequest,
): Promise<SplitPaymentShareItem> {
  const res = await apiFetch<SplitPaymentShareItem>(
    `/match-payment/team-matches/${matchId}/my-share/voucher`,
    {
      method: 'POST',
      body: payload,
    },
  )
  return res.data
}
