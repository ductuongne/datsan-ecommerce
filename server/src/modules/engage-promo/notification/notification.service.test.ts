import { describe, it, expect, vi, beforeEach } from 'vitest'

const { loggerDebugMock } = vi.hoisted(() => ({
  loggerDebugMock: vi.fn(),
}))

vi.mock('@/config/env.config', () => ({
  envConfig: {
    NODE_ENV: 'test',
    CLIENT_URL: 'https://datsan.vn/',
  },
}))

vi.mock('@/common/logger', () => ({
  createLogger: () => ({
    debug: loggerDebugMock,
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}))

vi.mock('@/common/websocket', () => ({
  getIO: vi.fn(),
}))

vi.mock('@/common/service/mail.service', () => ({
  sendAbandonedCartReminderEmail: vi.fn(),
}))

import { getIO } from '@/common/websocket'
import { sendAbandonedCartReminderEmail } from '@/common/service/mail.service'
import * as notificationService from './notification.service'

describe('notification.service', () => {
  const emitMock = vi.fn()
  const toMock = vi.fn(() => ({ emit: emitMock }))

  beforeEach(() => {
    vi.mocked(getIO).mockReturnValue({ to: toMock } as unknown as ReturnType<typeof getIO>)
  })

  describe('realtime room emitters', () => {
    it('notifyUser emit vào room user:<id> và tự bổ sung createdAt ISO', () => {
      notificationService.notifyUser(42, {
        type: 'ORDER_STATUS_UPDATED',
        title: 'Đơn hàng đã xác nhận',
        message: 'Đơn #ORD-001 đang được chuẩn bị',
        data: { orderId: 1 },
      })

      expect(toMock).toHaveBeenCalledWith('user:42')
      expect(emitMock).toHaveBeenCalledWith(
        'notification',
        expect.objectContaining({
          type: 'ORDER_STATUS_UPDATED',
          title: 'Đơn hàng đã xác nhận',
          message: 'Đơn #ORD-001 đang được chuẩn bị',
          data: { orderId: 1 },
          createdAt: expect.any(String),
        }),
      )
    })

    it('giữ nguyên createdAt nếu caller đã truyền sẵn', () => {
      const fixedIso = '2026-12-14T15:00:00.000Z'

      notificationService.notifyVenueOwner(7, {
        type: 'NEW_REVIEW_RECEIVED',
        title: 'Đánh giá mới',
        message: 'Khách vừa đánh giá 5 sao',
        createdAt: fixedIso,
      })

      expect(toMock).toHaveBeenCalledWith('venue:7')
      expect(emitMock).toHaveBeenCalledWith('notification', {
        type: 'NEW_REVIEW_RECEIVED',
        title: 'Đánh giá mới',
        message: 'Khách vừa đánh giá 5 sao',
        createdAt: fixedIso,
      })
    })

    it('notifyShopOwner và notifyAdmins emit đúng room tương ứng', () => {
      notificationService.notifyShopOwner(12, {
        type: 'ORDER_STATUS_UPDATED',
        title: 'Đơn mới',
        message: 'Bạn có đơn hàng mới',
      })
      notificationService.notifyAdmins({
        type: 'SYSTEM_ALERT',
        title: 'Cảnh báo',
        message: 'Phát hiện click ảo bất thường',
      })

      expect(toMock).toHaveBeenNthCalledWith(1, 'shop:12')
      expect(toMock).toHaveBeenNthCalledWith(2, 'admin')
      expect(emitMock).toHaveBeenCalledTimes(2)
    })

    it('không throw lỗi khi WebSocket chưa khởi tạo (ví dụ gọi từ cron worker)', () => {
      vi.mocked(getIO).mockImplementation(() => {
        throw new Error('WebSocket server has not been initialized')
      })

      expect(() =>
        notificationService.notifyUser(1, {
          type: 'SYSTEM_ALERT',
          title: 'Test',
          message: 'Safe fallback',
        }),
      ).not.toThrow()
      expect(loggerDebugMock).toHaveBeenCalledTimes(1)
    })
  })

  describe('sendAbandonedCartNotification', () => {
    it('gửi email nhắc giỏ hàng với URL chuẩn hóa không bị lặp dấu / và emit socket cho user', async () => {
      vi.mocked(sendAbandonedCartReminderEmail).mockResolvedValue({ skipped: false })

      await notificationService.sendAbandonedCartNotification({
        userId: 15,
        email: 'player@example.com',
        fullName: 'Nguyễn Văn A',
        itemCount: 3,
      })

      expect(sendAbandonedCartReminderEmail).toHaveBeenCalledWith(
        'player@example.com',
        'Nguyễn Văn A',
        3,
        'https://datsan.vn/shop/cart',
      )
      expect(toMock).toHaveBeenCalledWith('user:15')
      expect(emitMock).toHaveBeenCalledWith(
        'notification',
        expect.objectContaining({
          type: 'ABANDONED_CART_REMINDER',
          data: { itemCount: 3 },
        }),
      )
    })

    it('vẫn hoàn tất thành công nếu email gửi xong nhưng WebSocket chưa khởi tạo', async () => {
      vi.mocked(sendAbandonedCartReminderEmail).mockResolvedValue({ skipped: false })
      vi.mocked(getIO).mockImplementation(() => {
        throw new Error('WebSocket not ready')
      })

      await expect(
        notificationService.sendAbandonedCartNotification({
          userId: 15,
          email: 'player@example.com',
          fullName: 'Nguyễn Văn A',
          itemCount: 2,
        }),
      ).resolves.toEqual({ emailSent: true })
    })

    it('không emit socket và trả emailSent=false khi gửi email bị skipped (chưa cấu hình Brevo)', async () => {
      vi.mocked(sendAbandonedCartReminderEmail).mockResolvedValue({ skipped: true })

      const result = await notificationService.sendAbandonedCartNotification({
        userId: 15,
        email: 'player@example.com',
        fullName: 'Nguyễn Văn A',
        itemCount: 2,
      })

      expect(result).toEqual({ emailSent: false })
      expect(toMock).not.toHaveBeenCalled()
    })

    it('ném lỗi ra ngoài và không emit socket nếu gửi email Brevo thất bại', async () => {
      vi.mocked(sendAbandonedCartReminderEmail).mockRejectedValue(
        new Error('Brevo send failed (500)'),
      )

      await expect(
        notificationService.sendAbandonedCartNotification({
          userId: 15,
          email: 'player@example.com',
          fullName: 'Nguyễn Văn A',
          itemCount: 2,
        }),
      ).rejects.toThrow('Brevo send failed (500)')
      expect(toMock).not.toHaveBeenCalled()
    })
  })
})
