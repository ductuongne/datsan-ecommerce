import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ReferralStatus } from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { NotFoundError } from '@/common/errors'
import { notifyUser } from '@/modules/engage-promo/notification/notification.service'
import * as referralRepo from './referral.repo'
import * as referralService from './referral.service'

vi.mock('./referral.repo', () => ({
  findLinkByUserId: vi.fn(),
  findLinkByCode: vi.fn(),
  createLink: vi.fn(),
  incrementClickCountByCode: vi.fn(),
  findRecordByReferredUserId: vi.fn(),
  createRecord: vi.fn(),
  listRecordsByLinkId: vi.fn(),
  claimRecordForReward: vi.fn(),
  createRewardVoucherAndMarkRewarded: vi.fn(),
}))

vi.mock('@/modules/engage-promo/notification/notification.service', () => ({
  notifyUser: vi.fn(),
}))

vi.mock('@/database/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}))

vi.mock('@/config/env.config', () => ({
  envConfig: {
    CLIENT_URL: 'http://localhost:3000/',
  },
}))

describe('referral.service', () => {
  const mockTx = {} as never

  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('recordReferralOnRegister', () => {
    it('does nothing when referralCode is blank', async () => {
      await referralService.recordReferralOnRegister(mockTx, {
        referralCode: '   ',
        referredUserId: 10,
      })

      expect(referralRepo.findLinkByCode).not.toHaveBeenCalled()
    })

    it('ignores self-referral', async () => {
      vi.mocked(referralRepo.findLinkByCode).mockResolvedValue({
        id: 1,
        userId: 10,
        code: 'REF10ABC',
        clickCount: 0,
      })

      await referralService.recordReferralOnRegister(mockTx, {
        referralCode: 'ref10abc',
        referredUserId: 10,
      })

      expect(referralRepo.createRecord).not.toHaveBeenCalled()
    })

    it('creates referral record when code is valid and user has no prior record', async () => {
      vi.mocked(referralRepo.findLinkByCode).mockResolvedValue({
        id: 5,
        userId: 2,
        code: 'REF2ABC',
        clickCount: 3,
      })
      vi.mocked(referralRepo.findRecordByReferredUserId).mockResolvedValue(null)

      await referralService.recordReferralOnRegister(mockTx, {
        referralCode: 'ref2abc',
        referredUserId: 10,
      })

      expect(referralRepo.findLinkByCode).toHaveBeenCalledWith('REF2ABC', mockTx)
      expect(referralRepo.createRecord).toHaveBeenCalledWith(
        { referralLinkId: 5, referredUserId: 10 },
        mockTx,
      )
    })
  })

  describe('getMyReferralOverview', () => {
    it('creates a referral link if none exists and computes stats', async () => {
      const link = {
        id: 1,
        userId: 7,
        code: 'REF7AABBCC',
        clickCount: 10,
        createdAt: new Date('2026-01-01T00:00:00Z'),
      }
      vi.mocked(referralRepo.findLinkByUserId).mockResolvedValue(null)
      vi.mocked(referralRepo.createLink).mockResolvedValue(link as never)
      vi.mocked(referralRepo.listRecordsByLinkId).mockResolvedValue({
        totalItems: 2,
        records: [],
        statusGroups: [
          { status: ReferralStatus.REGISTERED, _count: { _all: 1 } },
          { status: ReferralStatus.REWARDED, _count: { _all: 1 } },
        ] as never,
      })

      const result = await referralService.getMyReferralOverview(7, { page: 1, limit: 12 })

      expect(referralRepo.createLink).toHaveBeenCalledWith(7, expect.stringMatching(/^REF7/))
      expect(result.link.shareUrl).toBe('http://localhost:3000/register?ref=REF7AABBCC')
      expect(result.stats).toEqual({
        totalClicks: 10,
        totalRegistered: 2,
        totalRewarded: 1,
        conversionRate: 20,
      })
    })
  })

  describe('trackReferralClick', () => {
    it('throws NotFoundError when referral code does not exist', async () => {
      vi.mocked(referralRepo.incrementClickCountByCode).mockResolvedValue({ count: 0 })

      await expect(referralService.trackReferralClick('unknown')).rejects.toThrow(NotFoundError)
    })

    it('normalizes code and returns tracked=true', async () => {
      vi.mocked(referralRepo.incrementClickCountByCode).mockResolvedValue({ count: 1 })

      const result = await referralService.trackReferralClick(' ref123 ')

      expect(referralRepo.incrementClickCountByCode).toHaveBeenCalledWith('REF123')
      expect(result).toEqual({ code: 'REF123', tracked: true })
    })
  })

  describe('processReferralRewardOnFirstPayment', () => {
    it('returns null when record is not found or already rewarded', async () => {
      vi.mocked(prisma.$transaction).mockImplementation(async (cb) => cb(mockTx))
      vi.mocked(referralRepo.findRecordByReferredUserId).mockResolvedValue(null)

      const result = await referralService.processReferralRewardOnFirstPayment(20)

      expect(result).toBeNull()
      expect(notifyUser).not.toHaveBeenCalled()
    })

    it('returns null when concurrent claim fails (claimed !== 1)', async () => {
      vi.mocked(referralRepo.findRecordByReferredUserId).mockResolvedValue({
        id: 11,
        status: ReferralStatus.REGISTERED,
        referralLink: { id: 5, userId: 2, code: 'REF2ABC' },
      } as never)
      vi.mocked(referralRepo.claimRecordForReward).mockResolvedValue(0)

      const result = await referralService.processReferralRewardOnFirstPayment(20, mockTx)

      expect(result).toBeNull()
      expect(referralRepo.createRewardVoucherAndMarkRewarded).not.toHaveBeenCalled()
    })

    it('creates reward voucher and notifies referrer on first payment', async () => {
      const voucher = { id: 88, code: 'REWARD-1234ABCD' }
      vi.mocked(referralRepo.findRecordByReferredUserId).mockResolvedValue({
        id: 11,
        status: ReferralStatus.REGISTERED,
        referralLink: { id: 5, userId: 2, code: 'REF2ABC' },
      } as never)
      vi.mocked(referralRepo.claimRecordForReward).mockResolvedValue(1)
      vi.mocked(referralRepo.createRewardVoucherAndMarkRewarded).mockResolvedValue(
        voucher as never,
      )

      const result = await referralService.processReferralRewardOnFirstPayment(20, mockTx)

      expect(result).toEqual(voucher)
      expect(notifyUser).toHaveBeenCalledWith(
        2,
        expect.objectContaining({
          type: 'REFERRAL_REWARD_EARNED',
          data: { voucherId: 88, voucherCode: 'REWARD-1234ABCD' },
        }),
      )
    })
  })
})
