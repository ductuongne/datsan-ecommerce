import { apiFetch } from '@/lib/api'
import type { ReferralOverviewData } from '@/types/promo'

export async function getMyReferralOverview(
  page = 1,
  limit = 10,
): Promise<ReferralOverviewData> {
  const res = await apiFetch<ReferralOverviewData>(
    `/engage-promo/referrals/me?page=${page}&limit=${limit}`,
  )
  return res.data
}

export async function trackReferralClick(code: string): Promise<void> {
  await apiFetch(`/engage-promo/referrals/${encodeURIComponent(code)}/click`, {
    method: 'POST',
  })
}
