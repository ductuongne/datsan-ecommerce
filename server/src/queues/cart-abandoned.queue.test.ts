import { describe, it, expect, vi } from 'vitest'

const { scheduleMock } = vi.hoisted(() => ({
  scheduleMock: vi.fn(),
}))

vi.mock('node-cron', () => ({
  default: {
    schedule: scheduleMock,
  },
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

vi.mock('@/modules/marketplace/cart/cart.service', () => ({
  findAbandonedCartsForReminder: vi.fn(),
  claimAbandonedCartReminder: vi.fn(),
  revertAbandonedCartReminder: vi.fn().mockResolvedValue(undefined),
  cleanupStaleGuestCarts: vi.fn().mockResolvedValue(0),
}))

vi.mock('@/modules/engage-promo/notification/notification.service', () => ({
  sendAbandonedCartNotification: vi.fn(),
}))

import { releaseLockIfMatch, setNxWithTtl } from '@/database/redis'
import {
  claimAbandonedCartReminder,
  cleanupStaleGuestCarts,
  findAbandonedCartsForReminder,
  revertAbandonedCartReminder,
} from '@/modules/marketplace/cart/cart.service'
import { sendAbandonedCartNotification } from '@/modules/engage-promo/notification/notification.service'
import {
  runCartAbandonedJob,
  startCartAbandonedCron,
} from './cart-abandoned.queue'

describe('cart-abandoned.queue', () => {
  describe('runCartAbandonedJob', () => {
    it('bỏ qua chu kỳ nếu khóa Redis đang được giữ bởi tiến trình khác', async () => {
      vi.mocked(setNxWithTtl).mockResolvedValue(false)

      const result = await runCartAbandonedJob()

      expect(result).toEqual({
        skipped: true,
        scannedCount: 0,
        sentCount: 0,
        failedCount: 0,
      })
      expect(findAbandonedCartsForReminder).not.toHaveBeenCalled()
      expect(releaseLockIfMatch).not.toHaveBeenCalled()
    })

    it('bỏ qua an toàn nếu Redis lỗi khi lấy khóa', async () => {
      vi.mocked(setNxWithTtl).mockRejectedValue(new Error('Redis down'))

      const result = await runCartAbandonedJob()

      expect(result.skipped).toBe(true)
      expect(findAbandonedCartsForReminder).not.toHaveBeenCalled()
    })

    it('gửi nhắc nhở và đánh dấu abandonedReminderSentAt cho từng giỏ hàng hợp lệ, sau đó giải phóng khóa', async () => {
      vi.mocked(setNxWithTtl).mockResolvedValue(true)
      vi.mocked(findAbandonedCartsForReminder).mockResolvedValue([
        {
          cartId: 1,
          userId: 10,
          email: 'a@example.com',
          fullName: 'Nguyễn Văn A',
          itemCount: 2,
        },
        {
          cartId: 2,
          userId: 11,
          email: 'b@example.com',
          fullName: 'Trần Thị B',
          itemCount: 4,
        },
      ])
      vi.mocked(sendAbandonedCartNotification).mockResolvedValue({ emailSent: true })
      vi.mocked(claimAbandonedCartReminder).mockResolvedValue(true)

      const result = await runCartAbandonedJob(60)

      expect(findAbandonedCartsForReminder).toHaveBeenCalledWith(
        60,
        expect.any(Date),
      )
      expect(cleanupStaleGuestCarts).toHaveBeenCalled()
      expect(sendAbandonedCartNotification).toHaveBeenCalledTimes(2)
      expect(claimAbandonedCartReminder).toHaveBeenNthCalledWith(
        1,
        1,
        expect.any(Date),
        expect.any(Date),
      )
      expect(claimAbandonedCartReminder).toHaveBeenNthCalledWith(
        2,
        2,
        expect.any(Date),
        expect.any(Date),
      )
      expect(releaseLockIfMatch).toHaveBeenCalledWith(
        'cron:lock:cart-abandoned',
        expect.any(String),
      )
      expect(result).toEqual({
        skipped: false,
        scannedCount: 2,
        sentCount: 2,
        failedCount: 0,
      })
    })

    it('cô lập lỗi từng giỏ: giỏ gửi thất bại không bị đánh dấu đã gửi nhưng giỏ còn lại vẫn chạy thành công', async () => {
      vi.mocked(setNxWithTtl).mockResolvedValue(true)
      vi.mocked(findAbandonedCartsForReminder).mockResolvedValue([
        {
          cartId: 1,
          userId: 10,
          email: 'fail@example.com',
          fullName: 'User Lỗi',
          itemCount: 1,
        },
        {
          cartId: 2,
          userId: 11,
          email: 'ok@example.com',
          fullName: 'User OK',
          itemCount: 3,
        },
      ])
      vi.mocked(sendAbandonedCartNotification)
        .mockRejectedValueOnce(new Error('Brevo 503'))
        .mockResolvedValueOnce({ emailSent: true })
      vi.mocked(claimAbandonedCartReminder).mockResolvedValue(true)

      const result = await runCartAbandonedJob()

      expect(claimAbandonedCartReminder).toHaveBeenCalledTimes(2)
      expect(revertAbandonedCartReminder).toHaveBeenCalledTimes(1)
      expect(revertAbandonedCartReminder).toHaveBeenCalledWith(1, expect.any(Date))
      expect(releaseLockIfMatch).toHaveBeenCalledWith(
        'cron:lock:cart-abandoned',
        expect.any(String),
      )
      expect(result).toEqual({
        skipped: false,
        scannedCount: 2,
        sentCount: 1,
        failedCount: 1,
      })
    })

    it('trả về 0 giỏ khi không có giỏ hàng bỏ quên và vẫn giải phóng khóa Redis', async () => {
      vi.mocked(setNxWithTtl).mockResolvedValue(true)
      vi.mocked(findAbandonedCartsForReminder).mockResolvedValue([])

      const result = await runCartAbandonedJob()

      expect(result).toEqual({
        skipped: false,
        scannedCount: 0,
        sentCount: 0,
        failedCount: 0,
      })
      expect(releaseLockIfMatch).toHaveBeenCalledWith(
        'cron:lock:cart-abandoned',
        expect.any(String),
      )
    })

    it('vẫn giải phóng khóa Redis nếu findAbandonedCartsForReminder ném lỗi', async () => {
      vi.mocked(setNxWithTtl).mockResolvedValue(true)
      vi.mocked(findAbandonedCartsForReminder).mockRejectedValue(new Error('DB error'))

      await expect(runCartAbandonedJob()).rejects.toThrow('DB error')
      expect(releaseLockIfMatch).toHaveBeenCalledWith(
        'cron:lock:cart-abandoned',
        expect.any(String),
      )
    })
  })

  describe('startCartAbandonedCron', () => {
    it('đăng ký lịch cron mỗi 15 phút và chạy callback an toàn', async () => {
      const fakeTask = { stop: vi.fn() }
      scheduleMock.mockReturnValue(fakeTask)
      vi.mocked(setNxWithTtl).mockResolvedValue(false)

      const task = startCartAbandonedCron()
      const callback = scheduleMock.mock.calls[0]?.[1] as (() => void) | undefined
      callback?.()
      await Promise.resolve()

      expect(scheduleMock).toHaveBeenCalledWith('*/15 * * * *', expect.any(Function))
      expect(setNxWithTtl).toHaveBeenCalled()
      expect(task).toBe(fakeTask)
    })
  })
})
