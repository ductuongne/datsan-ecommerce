import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Prisma } from '@/generated/prisma/client'

const { scheduleMock } = vi.hoisted(() => ({
  scheduleMock: vi.fn(),
}))

vi.mock('node-cron', () => ({
  default: { schedule: scheduleMock },
}))

vi.mock('@/common/logger', () => ({
  createLogger: () => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}))

vi.mock('@/database/redis', () => ({
  setNxWithTtl: vi.fn(),
  releaseLockIfMatch: vi.fn().mockResolvedValue(true),
}))

vi.mock('@/database/prisma', () => ({
  prisma: { $transaction: vi.fn() },
}))

vi.mock('@/modules/engage-promo/notification/notification.service', () => ({
  notifyUser: vi.fn(),
}))

vi.mock('@/modules/marketplace/order/order.repo', () => ({
  findExpiredUnpaidOrders: vi.fn(),
}))

vi.mock('@/modules/marketplace/order/order.service', () => ({
  expireUnpaidOrderInTx: vi.fn(),
}))

import { prisma } from '@/database/prisma'
import { releaseLockIfMatch, setNxWithTtl } from '@/database/redis'
import { notifyUser } from '@/modules/engage-promo/notification/notification.service'
import { findExpiredUnpaidOrders } from '@/modules/marketplace/order/order.repo'
import { expireUnpaidOrderInTx } from '@/modules/marketplace/order/order.service'
import {
  runOrderExpiryJob,
  startOrderExpiryCron,
} from './order-expiry.queue'

const fakeTx = {} as unknown as Prisma.TransactionClient

beforeEach(() => {
  vi.clearAllMocks()
})

describe('order-expiry.queue', () => {
  it('bỏ qua nếu không lấy được khóa Redis', async () => {
    vi.mocked(setNxWithTtl).mockResolvedValueOnce(false)
    expect(await runOrderExpiryJob()).toEqual({
      skipped: true,
      scannedCount: 0,
      expiredCount: 0,
      failedCount: 0,
    })
  })

  it('hủy các đơn hàng quá hạn thanh toán, thông báo user và cô lập lỗi', async () => {
    const now = new Date('2026-12-18T10:00:00.000Z')
    vi.mocked(setNxWithTtl).mockResolvedValueOnce(true)
    vi.mocked(findExpiredUnpaidOrders).mockResolvedValueOnce([
      { id: 101, orderCode: 'ORD-001', userId: 10, shopId: 5 },
      { id: 102, orderCode: 'ORD-002', userId: 11, shopId: 5 },
    ])

    vi.mocked(prisma.$transaction)
      .mockImplementationOnce(async (cb) => cb(fakeTx))
      .mockRejectedValueOnce(new Error('DB error'))

    vi.mocked(expireUnpaidOrderInTx).mockResolvedValueOnce({ expired: true })

    const summary = await runOrderExpiryJob(now, 30)
    expect(summary).toEqual({
      skipped: false,
      scannedCount: 2,
      expiredCount: 1,
      failedCount: 1,
    })
    expect(notifyUser).toHaveBeenCalledWith(
      10,
      expect.objectContaining({
        type: 'ORDER_STATUS_UPDATED',
        data: { orderId: 101, status: 'CANCELLED' },
      }),
    )
    expect(releaseLockIfMatch).toHaveBeenCalledWith(
      'cron:lock:order-expiry',
      expect.any(String),
    )
  })

  it('startOrderExpiryCron đăng ký lịch */5 * * * *', () => {
    const fakeTask = { stop: vi.fn() }
    scheduleMock.mockReturnValue(fakeTask)
    const task = startOrderExpiryCron()
    expect(scheduleMock).toHaveBeenCalledWith('*/5 * * * *', expect.any(Function))
    expect(task).toBe(fakeTask)
  })
})
