import { MatchDetailView } from '@/features/match-payment/components/match-detail-view'

export default async function MatchDetailPage({
  params,
}: {
  params: Promise<{ inviteCode: string }>
}) {
  const { inviteCode } = await params
  return <MatchDetailView inviteCode={inviteCode} />
}
