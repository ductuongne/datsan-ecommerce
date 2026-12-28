import { randomBytes } from 'node:crypto'
import type { Request } from 'express'
import {
  DiscountType,
  EventType,
  Prisma,
  ReferralStatus,
  VoucherAppliesTo,
  VoucherCategory,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { setNxWithTtl } from '@/database/redis'
import { envConfig } from '@/config/env.config'
import { NotFoundError, isUniqueConstraintPrismaError } from '@/common/errors'
import { extractClientIp } from '@/common/helpers'
import { notifyUser } from '@/modules/engage-promo/notification/notification.service'
import { recordServerAnalyticsEvent } from '@/modules/seo-analytics/analytics/analytics.service'
import * as referralRepo from './referral.repo'
import type { GetMyReferralsQueryInput } from './referral.schema'

const REFERRAL_REWARD_AMOUNT = 50_000n // 50.000đ thưởng cho người giới thiệu
const REFERRAL_REWARD_MIN_ORDER = 150_000n
const REFERRAL_VOUCHER_VALID_DAYS = 30
export const REFERRAL_MIN_QUALIFYING_PAYMENT = 50_000n

export interface RecordReferralOnRegisterParams {
  referralCode: string
  referredUserId: number
}

function generateReferralCode(userId: number): string {
  const suffix = randomBytes(3).toString('hex').toUpperCase()
  return `REF${userId}${suffix}`
}

function generateRewardVoucherCode(): string {
  const suffix = randomBytes(4).toString('hex').toUpperCase()
  return `REWARD-${suffix}`
}

/**
 * Hook được gọi trong transaction đăng ký tài khoản (auth.service.ts).
 * Không throw lỗi để tránh làm gián đoạn quá trình đăng ký nếu mã không tồn tại.
 */
export async function recordReferralOnRegister(
  tx: Prisma.TransactionClient,
  params: RecordReferralOnRegisterParams,
): Promise<void> {
  const code = params.referralCode.trim().toUpperCase()
  if (!code) {
    return
  }

  const referralLink = await referralRepo.findLinkByCode(code, tx)
  if (!referralLink || referralLink.userId === params.referredUserId) {
    return
  }

  const existingRecord = await referralRepo.findRecordByReferredUserId(
    params.referredUserId,
    tx,
  )
  if (existingRecord) {
    return
  }

  await referralRepo.createRecord(
    {
      referralLinkId: referralLink.id,
      referredUserId: params.referredUserId,
    },
    tx,
  )
}

/**
 * Lấy hoặc tự khởi tạo ReferralLink của người dùng đang đăng nhập kèm thống kê.
 */
export async function getMyReferralOverview(
  userId: number,
  query: GetMyReferralsQueryInput,
) {
  let link = await referralRepo.findLinkByUserId(userId)

  if (!link) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        link = await referralRepo.createLink(userId, generateReferralCode(userId))
        break
      } catch (error) {
        if (!isUniqueConstraintPrismaError(error)) {
          throw error
        }
        const existing = await referralRepo.findLinkByUserId(userId)
        if (existing) {
          link = existing
          break
        }
      }
    }
  }

  if (!link) {
    throw new NotFoundError('Không thể khởi tạo liên kết giới thiệu')
  }

  const skip = (query.page - 1) * query.limit
  const { totalItems, records, statusGroups } = await referralRepo.listRecordsByLinkId(
    link.id,
    skip,
    query.limit,
  )

  const countByStatus = new Map<ReferralStatus, number>(
    statusGroups.map((group) => [group.status, group._count._all]),
  )

  const shareUrl = `${envConfig.CLIENT_URL.replace(/\/$/, '')}/register?ref=${link.code}`

  return {
    link: {
      id: link.id,
      code: link.code,
      clickCount: link.clickCount,
      shareUrl,
      createdAt: link.createdAt,
    },
    stats: {
      totalClicks: link.clickCount,
      totalRegistered: totalItems,
      totalRewarded: countByStatus.get(ReferralStatus.REWARDED) ?? 0,
      conversionRate:
        link.clickCount > 0
          ? Math.min(100, Math.round((totalItems / link.clickCount) * 10000) / 100)
          : 0,
    },
    records,
    pagination: {
      page: query.page,
      limit: query.limit,
      totalItems,
      totalPages: Math.ceil(totalItems / query.limit) || 1,
    },
  }
}

/**
 * Public API: Ghi nhận lượt click vào link giới thiệu.
 */
export async function trackReferralClick(code: string, req?: Request) {
  const normalizedCode = code.trim().toUpperCase()
  if (req) {
    const ip = extractClientIp(req.headers['x-forwarded-for'], req.ip)
    const isNewClick = await setNxWithTtl(
      `referral:click:${normalizedCode}:${ip}`,
      '1',
      3600,
    ).catch(() => true)
    if (!isNewClick) {
      return { code: normalizedCode, tracked: false }
    }
  }
  const updated = await referralRepo.incrementClickCountByCode(normalizedCode)

  if (updated.count === 0) {
    throw new NotFoundError('Mã giới thiệu không tồn tại')
  }

  const rawSessionId = req?.headers['x-session-id']
  const sessionId =
    typeof rawSessionId === 'string' && rawSessionId.trim().length > 0
      ? rawSessionId.trim().slice(0, 120)
      : null

  void recordServerAnalyticsEvent({
    eventType: EventType.CLICK_REFERRAL,
    sessionId,
    pageUrl: `/register?ref=${normalizedCode}`,
    utmSource: 'referral',
    utmMedium: 'referral',
    utmCampaign: normalizedCode,
    req,
  })

  return { code: normalizedCode, tracked: true }
}

export function notifyReferralRewardEarned(voucher: {
  id: number
  code: string
  ownerUserId: number | null
}): void {
  if (voucher.ownerUserId === null) {
    return
  }
  notifyUser(voucher.ownerUserId, {
    type: 'REFERRAL_REWARD_EARNED',
    title: 'Bạn nhận được voucher thưởng giới thiệu!',
    message: `Bạn bè bạn giới thiệu vừa hoàn tất giao dịch đầu tiên. Mã thưởng: ${voucher.code}`,
    data: { voucherId: voucher.id, voucherCode: voucher.code },
  })
}

export async function markReferralFirstPaymentInTx(
  referredUserId: number,
  paidAmount: bigint,
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  if (paidAmount < REFERRAL_MIN_QUALIFYING_PAYMENT) {
    return false
  }
  const record = await referralRepo.findRecordByReferredUserId(
    referredUserId,
    tx,
  )
  if (!record || record.status !== ReferralStatus.REGISTERED) {
    return false
  }
  const updated = await referralRepo.markRecordFirstOrderPaidInTx(record.id, tx)
  return updated === 1
}

export async function revertReferralFirstPaymentIfNeededInTx(
  referredUserId: number,
  exclude: { bookingId?: number; orderId?: number },
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  const record = await referralRepo.findRecordByReferredUserId(
    referredUserId,
    tx,
  )
  if (!record || record.status !== ReferralStatus.FIRST_ORDER_PAID) {
    return false
  }
  const hasOther = await referralRepo.hasOtherActivePaidTransactionInTx(
    referredUserId,
    exclude,
    tx,
  )
  if (hasOther) {
    return false
  }
  const reverted = await referralRepo.revertFirstOrderPaidToRegisteredInTx(
    referredUserId,
    tx,
  )
  return reverted === 1
}

export async function processReferralRewardOnCompletion(
  referredUserId: number,
  completedAmount: bigint,
  tx?: Prisma.TransactionClient,
) {
  if (completedAmount < REFERRAL_MIN_QUALIFYING_PAYMENT) {
    return null
  }
  const execute = async (client: Prisma.TransactionClient) => {
    const record = await referralRepo.findRecordByReferredUserId(
      referredUserId,
      client,
    )
    if (
      !record ||
      record.rewardVoucherId !== null ||
      (record.status !== ReferralStatus.REGISTERED &&
        record.status !== ReferralStatus.FIRST_ORDER_PAID)
    ) {
      return null
    }
    const claimed = await referralRepo.claimRecordForReward(record.id, client)
    if (claimed !== 1) {
      return null
    }
    const now = new Date()
    const endDate = new Date(
      now.getTime() + REFERRAL_VOUCHER_VALID_DAYS * 24 * 60 * 60 * 1000,
    )
    const voucher = await referralRepo.createRewardVoucherAndMarkRewarded(
      {
        recordId: record.id,
        ownerUserId: record.referralLink.userId,
        voucherCode: generateRewardVoucherCode(),
        voucherCategory: VoucherCategory.REFERRAL_REWARD,
        appliesTo: VoucherAppliesTo.BOTH,
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: REFERRAL_REWARD_AMOUNT,
        minOrderValue: REFERRAL_REWARD_MIN_ORDER,
        totalUsageLimit: 1,
        userUsageLimit: 1,
        startDate: now,
        endDate,
        isActive: true,
      },
      client,
    )
    return { referrerUserId: record.referralLink.userId, voucher }
  }
  const rewardResult = tx ? await execute(tx) : await prisma.$transaction(execute)
  if (rewardResult && !tx) {
    notifyReferralRewardEarned(rewardResult.voucher)
  }
  return rewardResult?.voucher ?? null
}

export async function getAdminReferralOverview() {
  const { linkAgg, recordStatusGroups, topLinks, rewardedByLink } =
    await referralRepo.findAdminReferralOverviewData(10)
  const rewardedMap = new Map(
    rewardedByLink.map((r) => [r.referralLinkId, r._count._all]),
  )
  const statusMap = new Map(
    recordStatusGroups.map((g) => [g.status, g._count._all]),
  )
  const totalClicks = linkAgg._sum.clickCount ?? 0
  const totalRegistered = Array.from(statusMap.values()).reduce(
    (s, n) => s + n,
    0,
  )
  const totalRewarded = statusMap.get(ReferralStatus.REWARDED) ?? 0

  return {
    summary: {
      totalLinks: linkAgg._count._all,
      totalClicks,
      totalRegistered,
      totalRewarded,
      conversionRatePercent:
        totalClicks > 0
          ? Math.min(
              100,
              Math.round((totalRegistered / totalClicks) * 10_000) / 100,
            )
          : 0,
    },
    topReferrers: topLinks.map((l) => ({
      linkId: l.id,
      code: l.code,
      user: l.user,
      clickCount: l.clickCount,
      registeredCount: l._count.records,
      rewardedCount: rewardedMap.get(l.id) ?? 0,
    })),
  }
}
