import { beforeEach, describe, expect, it, vi } from 'vitest'
import { OrderStatus, Prisma } from '@/generated/prisma/client'

const { scheduleMock } = vi.hoisted(() => ({ scheduleMock: vi.fn() }))
vi.mock('node-cron', () => ({ default: { schedule: scheduleMock } }))
vi.mock('@/common/logger', () => ({
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}))
vi.mock('@/database/redis', () => ({
  setNxWithTtl: vi.fn(),
  releaseLockIfMatch: vi.fn().mockResolvedValue(true),
}))
vi.mock('@/database/prisma', () => ({ prisma: { $transaction: vi.fn() } }))
vi.mock('@/modules/engage-promo/notification/notification.service', () => ({
  notifyShopOwner: vi.fn(),
  notifyUser: vi.fn(),
}))
vi.mock('@/modules/engage-promo/referral/referral.service', () => ({
  notifyReferralRewardEarned: vi.fn(),
}))
vi.mock('@/modules/marketplace/order/order.repo', () => ({
  findDeliveredOrdersReadyToComplete: vi.fn(),
}))
vi.mock('@/modules/marketplace/order/order.service', () => ({
  autoCompleteDeliveredOrderInTx: vi.fn(),
}))

import { prisma } from '@/database/prisma'
import { releaseLockIfMatch, setNxWithTtl } from '@/database/redis'
import { notifyShopOwner, notifyUser } from '@/modules/engage-promo/notification/notification.service'
import { notifyReferralRewardEarned } from '@/modules/engage-promo/referral/referral.service'
import { findDeliveredOrdersReadyToComplete } from '@/modules/marketplace/order/order.repo'
import { autoCompleteDeliveredOrderInTx } from '@/modules/marketplace/order/order.service'
import { runOrderAutoCompleteJob, startOrderAutoCompleteCron } from './order-auto-complete.queue'

const fakeTx = {} as unknown as Prisma.TransactionClient

beforeEach(() => vi.clearAllMocks())

describe('order-auto-complete.queue', () => {
  it('bỏ qua nếu không lấy được khóa Redis hoặc Redis lỗi', async () => {
    vi.mocked(setNxWithTtl).mockResolvedValueOnce(false)
    expect(await runOrderAutoCompleteJob()).toEqual({
      skipped: true,
      scannedCount: 0,
      completedCount: 0,
      failedCount: 0,
    })

    vi.mocked(setNxWithTtl).mockRejectedValueOnce(new Error('Redis down'))
    expect((await runOrderAutoCompleteJob()).skipped).toBe(true)
    expect(releaseLockIfMatch).not.toHaveBeenCalled()
  })

  it('chốt đơn quá 10 ngày, thông báo shop + khách + referral, cô lập lỗi từng đơn và nhả khóa', async () => {
    const now = new Date('2026-12-25T10:00:00.000Z')
    const expectedCutoff = new Date('2026-12-15T10:00:00.000Z')
    const reward = { id: 77, code: 'REWARD-AUTO', ownerUserId: 99 }

    vi.mocked(setNxWithTtl).mockResolvedValueOnce(true)
    vi.mocked(findDeliveredOrdersReadyToComplete).mockResolvedValueOnce([
      { id: 1, orderCode: 'ORD-001', userId: 50, shopId: 5 },
      { id: 2, orderCode: 'ORD-002', userId: 51, shopId: 5 },
    ])
    vi.mocked(prisma.$transaction)
      .mockImplementationOnce(async (cb) => cb(fakeTx))
      .mockRejectedValueOnce(new Error('DB deadlock'))
    vi.mocked(autoCompleteDeliveredOrderInTx).mockResolvedValueOnce({
      completed: true,
      order: {} as never,
      mintedReward: reward as never,
    })

    const summary = await runOrderAutoCompleteJob(now, 10)
    expect(findDeliveredOrdersReadyToComplete).toHaveBeenCalledWith(expectedCutoff, 100)
    expect(summary).toEqual({ skipped: false, scannedCount: 2, completedCount: 1, failedCount: 1 })
    expect(notifyReferralRewardEarned).toHaveBeenCalledWith(reward)
    expect(notifyShopOwner).toHaveBeenCalledWith(
      5,
      expect.objectContaining({ data: { orderId: 1, status: OrderStatus.COMPLETED } }),
    )
    expect(notifyUser).toHaveBeenCalledWith(
      50,
      expect.objectContaining({ data: { orderId: 1, status: OrderStatus.COMPLETED } }),
    )
    expect(releaseLockIfMatch).toHaveBeenCalledWith('cron:lock:order-auto-complete', expect.any(String))
  })

  it('startOrderAutoCompleteCron đăng ký lịch */30 * * * *', () => {
    const fakeTask = { stop: vi.fn() }
    scheduleMock.mockReturnValue(fakeTask)
    expect(startOrderAutoCompleteCron()).toBe(fakeTask)
    expect(scheduleMock).toHaveBeenCalledWith('*/30 * * * *', expect.any(Function))
  })
})
