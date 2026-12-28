import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Request } from 'express'
import {
  DiscountType,
  EventType,
  Prisma,
  ReferralStatus,
  VoucherAppliesTo,
  VoucherCategory,
} from '@/generated/prisma/client'
import { NotFoundError } from '@/common/errors'

vi.mock('@/config/env.config', () => ({
  envConfig: {
    NODE_ENV: 'test',
    CLIENT_URL: 'https://datsan.vn/',
  },
}))

vi.mock('@/database/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}))

vi.mock('@/database/redis', () => ({
  setNxWithTtl: vi.fn().mockResolvedValue(true),
}))

vi.mock('@/modules/seo-analytics/analytics/analytics.service', () => ({
  recordServerAnalyticsEvent: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/modules/engage-promo/notification/notification.service', () => ({
  notifyUser: vi.fn(),
}))

vi.mock('./referral.repo')

import { prisma } from '@/database/prisma'
import { notifyUser } from '@/modules/engage-promo/notification/notification.service'
import { recordServerAnalyticsEvent } from '@/modules/seo-analytics/analytics/analytics.service'
import * as referralRepo from './referral.repo'
import * as referralService from './referral.service'

type ReferralLinkRow = NonNullable<Awaited<ReturnType<typeof referralRepo.findLinkByUserId>>>
type ReferralRecordDetail = NonNullable<
  Awaited<ReturnType<typeof referralRepo.findRecordByReferredUserId>>
>
type ListRecordsResult = Awaited<ReturnType<typeof referralRepo.listRecordsByLinkId>>
type CreatedVoucher = Awaited<ReturnType<typeof referralRepo.createRewardVoucherAndMarkRewarded>>

const fakeTx = {} as unknown as Prisma.TransactionClient

function makeReferralLink(overrides: Partial<ReferralLinkRow> = {}): ReferralLinkRow {
  return {
    id: 1,
    userId: 10,
    code: 'REF10ABC123',
    clickCount: 20,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides,
  }
}

function makeReferralRecord(
  overrides: Partial<ReferralRecordDetail> = {},
): ReferralRecordDetail {
  return {
    id: 100,
    referralLinkId: 1,
    referredUserId: 25,
    rewardVoucherId: null,
    status: ReferralStatus.REGISTERED,
    createdAt: new Date('2026-12-10T00:00:00.000Z'),
    referralLink: { id: 1, userId: 10, code: 'REF10ABC123' },
    ...overrides,
  }
}

function makeRewardVoucher(overrides: Partial<CreatedVoucher> = {}): CreatedVoucher {
  return {
    id: 500,
    shopId: null,
    ownerUserId: 10,
    code: 'REWARD-AABBCCDD',
    voucherCategory: VoucherCategory.REFERRAL_REWARD,
    appliesTo: VoucherAppliesTo.BOTH,
    discountType: DiscountType.FIXED_AMOUNT,
    discountValue: 50_000n,
    minOrderValue: 150_000n,
    maxDiscountAmt: null,
    applicableStartTime: null,
    applicableEndTime: null,
    totalUsageLimit: 1,
    usedCount: 0,
    userUsageLimit: 1,
    startDate: new Date('2026-12-14T00:00:00.000Z'),
    endDate: new Date('2027-01-13T00:00:00.000Z'),
    version: 1,
    isActive: true,
    ...overrides,
  }
}

describe('referral.service', () => {
  beforeEach(() => {
    vi.mocked(prisma.$transaction).mockImplementation((async (
      cb: (tx: Prisma.TransactionClient) => Promise<unknown>,
    ) => cb(fakeTx)) as unknown as typeof prisma.$transaction)
  })

  describe('recordReferralOnRegister', () => {
    it('bỏ qua nếu referralCode chỉ chứa khoảng trắng', async () => {
      await referralService.recordReferralOnRegister(fakeTx, {
        referralCode: '   ',
        referredUserId: 25,
      })

      expect(referralRepo.findLinkByCode).not.toHaveBeenCalled()
      expect(referralRepo.createRecord).not.toHaveBeenCalled()
    })

    it('bỏ qua không báo lỗi nếu mã giới thiệu không tồn tại', async () => {
      vi.mocked(referralRepo.findLinkByCode).mockResolvedValue(null)

      await referralService.recordReferralOnRegister(fakeTx, {
        referralCode: '  unknown  ',
        referredUserId: 25,
      })

      expect(referralRepo.findLinkByCode).toHaveBeenCalledWith('UNKNOWN', fakeTx)
      expect(referralRepo.createRecord).not.toHaveBeenCalled()
    })

    it('chặn tự giới thiệu chính mình (ownerUserId === referredUserId)', async () => {
      vi.mocked(referralRepo.findLinkByCode).mockResolvedValue({
        id: 1,
        userId: 25,
        code: 'REF25AAAA',
        clickCount: 1,
      })

      await referralService.recordReferralOnRegister(fakeTx, {
        referralCode: 'ref25aaaa',
        referredUserId: 25,
      })

      expect(referralRepo.createRecord).not.toHaveBeenCalled()
    })

    it('không tạo trùng bản ghi nếu user đã có ReferralRecord trước đó', async () => {
      vi.mocked(referralRepo.findLinkByCode).mockResolvedValue({
        id: 1,
        userId: 10,
        code: 'REF10ABC123',
        clickCount: 5,
      })
      vi.mocked(referralRepo.findRecordByReferredUserId).mockResolvedValue(makeReferralRecord())

      await referralService.recordReferralOnRegister(fakeTx, {
        referralCode: 'REF10ABC123',
        referredUserId: 25,
      })

      expect(referralRepo.createRecord).not.toHaveBeenCalled()
    })

    it('tạo ReferralRecord mới trong transaction khi mã hợp lệ', async () => {
      vi.mocked(referralRepo.findLinkByCode).mockResolvedValue({
        id: 1,
        userId: 10,
        code: 'REF10ABC123',
        clickCount: 5,
      })
      vi.mocked(referralRepo.findRecordByReferredUserId).mockResolvedValue(null)
      vi.mocked(referralRepo.createRecord).mockResolvedValue({
        id: 100,
        referralLinkId: 1,
        referredUserId: 25,
        rewardVoucherId: null,
        status: ReferralStatus.REGISTERED,
        createdAt: new Date(),
      })

      await referralService.recordReferralOnRegister(fakeTx, {
        referralCode: ' ref10abc123 ',
        referredUserId: 25,
      })

      expect(referralRepo.createRecord).toHaveBeenCalledWith(
        { referralLinkId: 1, referredUserId: 25 },
        fakeTx,
      )
    })
  })

  describe('getMyReferralOverview', () => {
    it('trả về link hiện có, tỷ lệ chuyển đổi và phân trang chính xác', async () => {
      const link = makeReferralLink({ id: 1, userId: 10, code: 'REF10ABC123', clickCount: 40 })
      const statusGroups = [
        { status: ReferralStatus.REGISTERED, _count: { _all: 3 } },
        { status: ReferralStatus.REWARDED, _count: { _all: 2 } },
      ] as unknown as ListRecordsResult['statusGroups']

      vi.mocked(referralRepo.findLinkByUserId).mockResolvedValue(link)
      vi.mocked(referralRepo.listRecordsByLinkId).mockResolvedValue({
        totalItems: 5,
        records: [],
        statusGroups,
      })

      const result = await referralService.getMyReferralOverview(10, { page: 2, limit: 2 })

      expect(referralRepo.listRecordsByLinkId).toHaveBeenCalledWith(1, 2, 2)
      expect(result.link.shareUrl).toBe('https://datsan.vn/register?ref=REF10ABC123')
      expect(result.stats).toEqual({
        totalClicks: 40,
        totalRegistered: 5,
        totalRewarded: 2,
        conversionRate: 12.5,
      })
      expect(result.pagination).toEqual({
        page: 2,
        limit: 2,
        totalItems: 5,
        totalPages: 3,
      })
    })

    it('tự khởi tạo ReferralLink nếu user chưa có và tính conversionRate=0 khi clickCount=0', async () => {
      const createdLink = makeReferralLink({ id: 9, userId: 88, code: 'REF88FF00AA', clickCount: 0 })
      vi.mocked(referralRepo.findLinkByUserId).mockResolvedValue(null)
      vi.mocked(referralRepo.createLink).mockResolvedValue(createdLink)
      vi.mocked(referralRepo.listRecordsByLinkId).mockResolvedValue({
        totalItems: 0,
        records: [],
        statusGroups: [] as unknown as ListRecordsResult['statusGroups'],
      })

      const result = await referralService.getMyReferralOverview(88, { page: 1, limit: 12 })

      expect(referralRepo.createLink).toHaveBeenCalledWith(
        88,
        expect.stringMatching(/^REF88[A-F0-9]{6}$/),
      )
      expect(result.stats.conversionRate).toBe(0)
      expect(result.pagination.totalPages).toBe(1)
    })

    it('xử lý an toàn xung đột P2002 khi tạo link đồng thời bằng cách đọc lại từ DB', async () => {
      const existingLink = makeReferralLink({ id: 9, userId: 88, clickCount: 0 })
      const uniqueError = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '7.10.1',
      })
      vi.mocked(referralRepo.findLinkByUserId)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(existingLink)
      vi.mocked(referralRepo.createLink).mockRejectedValue(uniqueError)
      vi.mocked(referralRepo.listRecordsByLinkId).mockResolvedValue({
        totalItems: 0,
        records: [],
        statusGroups: [] as unknown as ListRecordsResult['statusGroups'],
      })

      const result = await referralService.getMyReferralOverview(88, { page: 1, limit: 10 })

      expect(result.link.id).toBe(9)
    })

    it('ném NotFoundError nếu sau P2002 vẫn không tìm thấy link', async () => {
      const uniqueError = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '7.10.1',
      })
      vi.mocked(referralRepo.findLinkByUserId).mockResolvedValue(null)
      vi.mocked(referralRepo.createLink).mockRejectedValue(uniqueError)

      await expect(
        referralService.getMyReferralOverview(88, { page: 1, limit: 10 }),
      ).rejects.toThrow(NotFoundError)
    })

    it('ném lại lỗi gốc nếu createLink gặp lỗi DB khác P2002', async () => {
      vi.mocked(referralRepo.findLinkByUserId).mockResolvedValue(null)
      vi.mocked(referralRepo.createLink).mockRejectedValue(new Error('DB connection lost'))

      await expect(
        referralService.getMyReferralOverview(88, { page: 1, limit: 10 }),
      ).rejects.toThrow('DB connection lost')
    })
  })

  describe('trackReferralClick', () => {
    it('chuẩn hóa mã in hoa và ghi nhận lượt click thành công', async () => {
      vi.mocked(referralRepo.incrementClickCountByCode).mockResolvedValue({ count: 1 })

      const result = await referralService.trackReferralClick('  ref10abc  ')

      expect(referralRepo.incrementClickCountByCode).toHaveBeenCalledWith('REF10ABC')
      expect(result).toEqual({ code: 'REF10ABC', tracked: true })
    })

    it('ném NotFoundError nếu mã giới thiệu không tồn tại', async () => {
      vi.mocked(referralRepo.incrementClickCountByCode).mockResolvedValue({ count: 0 })

      await expect(referralService.trackReferralClick('INVALID')).rejects.toThrow(NotFoundError)
    })

    it('truyền sessionId từ header x-session-id vào recordServerAnalyticsEvent khi có req', async () => {
      vi.mocked(referralRepo.incrementClickCountByCode).mockResolvedValueOnce({ count: 1 })
      const fakeReq = {
        headers: { 'x-session-id': '  sess-ref-999  ' },
        ip: '127.0.0.1',
      } as unknown as Request

      await referralService.trackReferralClick('ref10abc', fakeReq)

      expect(recordServerAnalyticsEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: EventType.CLICK_REFERRAL,
          sessionId: 'sess-ref-999',
          utmSource: 'referral',
          utmMedium: 'referral',
          utmCampaign: 'REF10ABC',
        }),
      )
    })
  })

  describe('markReferralFirstPaymentInTx', () => {
    it('bỏ qua khi số tiền thanh toán < 50.000đ', async () => {
      const result = await referralService.markReferralFirstPaymentInTx(
        25,
        49_999n,
        fakeTx,
      )
      expect(result).toBe(false)
      expect(referralRepo.findRecordByReferredUserId).not.toHaveBeenCalled()
    })

    it('chuyển REGISTERED sang FIRST_ORDER_PAID khi thanh toán >= 50.000đ', async () => {
      vi.mocked(referralRepo.findRecordByReferredUserId).mockResolvedValueOnce(
        makeReferralRecord({ status: ReferralStatus.REGISTERED }),
      )
      vi.mocked(referralRepo.markRecordFirstOrderPaidInTx).mockResolvedValueOnce(1)

      const result = await referralService.markReferralFirstPaymentInTx(
        25,
        50_000n,
        fakeTx,
      )
      expect(referralRepo.markRecordFirstOrderPaidInTx).toHaveBeenCalledWith(100, fakeTx)
      expect(result).toBe(true)
    })
  })

  describe('revertReferralFirstPaymentIfNeededInTx', () => {
    it('không revert khi user vẫn còn giao dịch PAID hợp lệ khác', async () => {
      vi.mocked(referralRepo.findRecordByReferredUserId).mockResolvedValueOnce(
        makeReferralRecord({ status: ReferralStatus.FIRST_ORDER_PAID }),
      )
      vi.mocked(referralRepo.hasOtherActivePaidTransactionInTx).mockResolvedValueOnce(true)

      const result = await referralService.revertReferralFirstPaymentIfNeededInTx(
        25,
        { bookingId: 50 },
        fakeTx,
      )
      expect(result).toBe(false)
      expect(referralRepo.revertFirstOrderPaidToRegisteredInTx).not.toHaveBeenCalled()
    })

    it('revert FIRST_ORDER_PAID về REGISTERED khi không còn giao dịch PAID nào khác', async () => {
      vi.mocked(referralRepo.findRecordByReferredUserId).mockResolvedValueOnce(
        makeReferralRecord({ status: ReferralStatus.FIRST_ORDER_PAID }),
      )
      vi.mocked(referralRepo.hasOtherActivePaidTransactionInTx).mockResolvedValueOnce(false)
      vi.mocked(referralRepo.revertFirstOrderPaidToRegisteredInTx).mockResolvedValueOnce(1)

      const result = await referralService.revertReferralFirstPaymentIfNeededInTx(
        25,
        { orderId: 10 },
        fakeTx,
      )
      expect(referralRepo.revertFirstOrderPaidToRegisteredInTx).toHaveBeenCalledWith(
        25,
        fakeTx,
      )
      expect(result).toBe(true)
    })
  })

  describe('processReferralRewardOnCompletion', () => {
    it('chặn cấp thưởng khi số tiền hoàn tất < 50.000đ', async () => {
      const result = await referralService.processReferralRewardOnCompletion(
        25,
        49_999n,
        fakeTx,
      )
      expect(result).toBeNull()
      expect(referralRepo.findRecordByReferredUserId).not.toHaveBeenCalled()
      expect(notifyUser).not.toHaveBeenCalled()
    })

    it('trả về null và không gửi thông báo nếu user không phải người được giới thiệu', async () => {
      vi.mocked(referralRepo.findRecordByReferredUserId).mockResolvedValue(null)

      const result = await referralService.processReferralRewardOnCompletion(
        25,
        100_000n,
      )

      expect(prisma.$transaction).toHaveBeenCalledTimes(1)
      expect(result).toBeNull()
      expect(notifyUser).not.toHaveBeenCalled()
    })

    it('trả về null nếu bản ghi đã ở trạng thái REWARDED trước đó', async () => {
      vi.mocked(referralRepo.findRecordByReferredUserId).mockResolvedValue(
        makeReferralRecord({ status: ReferralStatus.REWARDED, rewardVoucherId: 500 }),
      )

      const result = await referralService.processReferralRewardOnCompletion(
        25,
        100_000n,
        fakeTx,
      )

      expect(prisma.$transaction).not.toHaveBeenCalled()
      expect(referralRepo.claimRecordForReward).not.toHaveBeenCalled()
      expect(result).toBeNull()
    })

    it('đảm bảo idempotent khi 2 luồng hoàn tất chạy song song (claimRecordForReward trả về 0)', async () => {
      vi.mocked(referralRepo.findRecordByReferredUserId).mockResolvedValue(
        makeReferralRecord({ status: ReferralStatus.FIRST_ORDER_PAID }),
      )
      vi.mocked(referralRepo.claimRecordForReward).mockResolvedValue(0)

      const result = await referralService.processReferralRewardOnCompletion(
        25,
        100_000n,
        fakeTx,
      )

      expect(referralRepo.createRewardVoucherAndMarkRewarded).not.toHaveBeenCalled()
      expect(notifyUser).not.toHaveBeenCalled()
      expect(result).toBeNull()
    })

    it('cấp voucher thưởng 50.000đ cho cả REGISTERED lẫn FIRST_ORDER_PAID khi truyền tx mà không bắn thông báo trước commit', async () => {
      const voucher = makeRewardVoucher()
      vi.mocked(referralRepo.findRecordByReferredUserId).mockResolvedValueOnce(
        makeReferralRecord({ status: ReferralStatus.REGISTERED }),
      )
      vi.mocked(referralRepo.claimRecordForReward).mockResolvedValueOnce(1)
      vi.mocked(referralRepo.createRewardVoucherAndMarkRewarded).mockResolvedValueOnce(voucher)

      const resultReg = await referralService.processReferralRewardOnCompletion(
        25,
        50_000n,
        fakeTx,
      )
      expect(resultReg).toEqual(voucher)
      expect(notifyUser).not.toHaveBeenCalled()

      vi.mocked(referralRepo.findRecordByReferredUserId).mockResolvedValueOnce(
        makeReferralRecord({ status: ReferralStatus.FIRST_ORDER_PAID }),
      )
      vi.mocked(referralRepo.claimRecordForReward).mockResolvedValueOnce(1)
      vi.mocked(referralRepo.createRewardVoucherAndMarkRewarded).mockResolvedValueOnce(voucher)

      const resultPaid = await referralService.processReferralRewardOnCompletion(
        25,
        100_000n,
        fakeTx,
      )

      expect(referralRepo.createRewardVoucherAndMarkRewarded).toHaveBeenCalledWith(
        expect.objectContaining({
          recordId: 100,
          ownerUserId: 10,
          voucherCode: expect.stringMatching(/^REWARD-[A-F0-9]{8}$/),
          voucherCategory: VoucherCategory.REFERRAL_REWARD,
          appliesTo: VoucherAppliesTo.BOTH,
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: 50_000n,
          minOrderValue: 150_000n,
          totalUsageLimit: 1,
          userUsageLimit: 1,
          startDate: expect.any(Date),
          endDate: expect.any(Date),
          isActive: true,
        }),
        fakeTx,
      )
      expect(notifyUser).not.toHaveBeenCalled()
      expect(resultPaid).toEqual(voucher)
    })

    it('tự mở prisma.$transaction và bắn thông báo realtime sau khi commit khi không truyền tx', async () => {
      const voucher = makeRewardVoucher()
      vi.mocked(referralRepo.findRecordByReferredUserId).mockResolvedValue(
        makeReferralRecord({ status: ReferralStatus.FIRST_ORDER_PAID }),
      )
      vi.mocked(referralRepo.claimRecordForReward).mockResolvedValue(1)
      vi.mocked(referralRepo.createRewardVoucherAndMarkRewarded).mockResolvedValue(voucher)

      const result = await referralService.processReferralRewardOnCompletion(
        25,
        120_000n,
      )

      expect(prisma.$transaction).toHaveBeenCalledTimes(1)
      expect(notifyUser).toHaveBeenCalledWith(
        10,
        expect.objectContaining({
          type: 'REFERRAL_REWARD_EARNED',
          data: {
            voucherId: voucher.id,
            voucherCode: voucher.code,
          },
        }),
      )
      expect(result).toEqual(voucher)
    })
  })

  describe('getAdminReferralOverview', () => {
    it('tổng hợp tổng link, click, đăng ký, thưởng và ghép rewardedCount theo groupBy', async () => {
      vi.mocked(referralRepo.findAdminReferralOverviewData).mockResolvedValueOnce({
        linkAgg: { _count: { _all: 5 }, _sum: { clickCount: 100 } },
        recordStatusGroups: [
          { status: ReferralStatus.REGISTERED, _count: { _all: 6 } },
          { status: ReferralStatus.REWARDED, _count: { _all: 4 } },
        ] as never,
        topLinks: [
          {
            id: 1,
            code: 'REF10ABC',
            clickCount: 40,
            createdAt: new Date('2026-12-01T00:00:00.000Z'),
            user: { id: 10, fullName: 'Nguyễn A', email: 'a@test.com' },
            _count: { records: 5 },
          },
        ],
        rewardedByLink: [{ referralLinkId: 1, _count: { _all: 3 } }] as never,
      })
      const res = await referralService.getAdminReferralOverview()
      expect(res.summary).toEqual({
        totalLinks: 5,
        totalClicks: 100,
        totalRegistered: 10,
        totalRewarded: 4,
        conversionRatePercent: 10,
      })
      expect(res.topReferrers[0]).toMatchObject({
        code: 'REF10ABC',
        registeredCount: 5,
        rewardedCount: 3,
      })
    })
  })
})
