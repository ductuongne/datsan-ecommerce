import { cache } from 'react'
import type { Metadata } from 'next'
import { getServerApiBaseUrl } from '@/lib/api'
import { formatDateVi, formatTimeRange } from '@/lib/format'
import { SITE_URL } from '@/lib/seo'
import { SPORT_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import { SKILL_LEVEL_LABELS } from '@/features/match-payment/schemas/match.schema'
import { MatchDetailView } from '@/features/match-payment/components/match-detail-view'
import type { TeamMatchItem } from '@/types/match'

const API_BASE = getServerApiBaseUrl()

type MatchFetchResult =
  | { status: 'ok'; match: TeamMatchItem }
  | { status: 'not_found' }
  | { status: 'error' }

const fetchMatchByInviteCode = cache(
  async (inviteCode: string): Promise<MatchFetchResult> => {
    try {
      const res = await fetch(
        `${API_BASE}/match-payment/team-matches/invite/${encodeURIComponent(inviteCode)}`,
        { cache: 'no-store' },
      )
      if (res.status === 404) return { status: 'not_found' }
      if (!res.ok) return { status: 'error' }
      const json = (await res.json()) as { data?: TeamMatchItem }
      if (!json.data) return { status: 'not_found' }
      return { status: 'ok', match: json.data }
    } catch {
      return { status: 'error' }
    }
  },
)

export async function generateMetadata({
  params,
}: {
  params: Promise<{ inviteCode: string }>
}): Promise<Metadata> {
  const { inviteCode } = await params
  const result = await fetchMatchByInviteCode(inviteCode)

  if (result.status === 'error') {
    return {
      title: 'Chi tiết phòng ghép kèo',
      description: 'Xem thông tin phòng ghép kèo và chia tiền sân qua VietQR trên DatSanVN.',
    }
  }

  if (result.status === 'not_found') {
    return {
      title: 'Không tìm thấy phòng ghép kèo',
      robots: { index: false, follow: false },
    }
  }

  const { match } = result
  if (!match.isPublic) {
    return {
      title: 'Phòng ghép kèo riêng tư',
      description: 'Phòng ghép kèo riêng tư trên DatSanVN. Vui lòng truy cập bằng liên kết mời để xem chi tiết.',
      robots: { index: false, follow: false },
    }
  }

  const sportLabel = SPORT_LABELS[match.sportType] ?? match.sportType
  const skillLabel = SKILL_LEVEL_LABELS[match.skillLevel] ?? match.skillLevel
  const remainingSlots = Math.max(0, match.targetSlots - match.currentSlots)
  const title = `Kèo ${sportLabel}: ${match.hostTeamName} tại ${match.district}`
  const description = `Tham gia kèo ${sportLabel} (${skillLabel}) tại ${match.district}, ${match.province} ngày ${formatDateVi(match.matchDate)} (${formatTimeRange(match.preferredStartTime, match.preferredEndTime)}). ${
    remainingSlots > 0
      ? `Còn ${remainingSlots}/${match.targetSlots} suất, chia tiền VietQR.`
      : 'Đã đủ suất tham gia.'
  }`
  const canonical = `${SITE_URL}/keo/${encodeURIComponent(match.inviteCode)}`
  const shouldIndex = match.status === 'WAITING_OPPONENT'

  return {
    title,
    description,
    robots: shouldIndex ? { index: true, follow: true } : { index: false, follow: false },
    alternates: { canonical },
    openGraph: {
      type: 'website',
      locale: 'vi_VN',
      url: canonical,
      title,
      description,
      images: [{ url: `${SITE_URL}/images/hero-sports.png`, alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [`${SITE_URL}/images/hero-sports.png`],
    },
  }
}

export default async function MatchDetailPage({
  params,
}: {
  params: Promise<{ inviteCode: string }>
}) {
  const { inviteCode } = await params
  return <MatchDetailView inviteCode={inviteCode} />
}
