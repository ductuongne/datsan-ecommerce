import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getIO } from '@/common/websocket'
import { sendAbandonedCartReminderEmail } from '@/common/service/mail.service'
import * as notificationService from './notification.service'

const { mockEmit, mockTo } = vi.hoisted(() => {
  const emit = vi.fn()
  const to = vi.fn(() => ({ emit }))
  return { mockEmit: emit, mockTo: to }
})

vi.mock('@/common/websocket', () => ({
  getIO: vi.fn(() => ({ to: mockTo })),
}))

vi.mock('@/common/service/mail.service', () => ({
  sendAbandonedCartReminderEmail: vi.fn(),
}))

vi.mock('@/config/env.config', () => ({
  envConfig: {
    CLIENT_URL: 'http://localhost:3000/',
  },
}))

describe('notification.service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getIO).mockReturnValue({ to: mockTo } as never)
  })

  it('notifyUser emits notification to user room with createdAt', () => {
    notificationService.notifyUser(42, {
      type: 'ORDER_STATUS_UPDATED',
      title: 'Cập nhật đơn hàng',
      message: 'Đơn hàng đang được giao',
      data: { orderId: 10 },
    })

    expect(mockTo).toHaveBeenCalledWith('user:42')
    expect(mockEmit).toHaveBeenCalledWith(
      'notification',
      expect.objectContaining({
        type: 'ORDER_STATUS_UPDATED',
        title: 'Cập nhật đơn hàng',
        message: 'Đơn hàng đang được giao',
        data: { orderId: 10 },
        createdAt: expect.any(String),
      }),
    )
  })

  it('notifyVenueOwner, notifyShopOwner, and notifyAdmins target respective rooms', () => {
    notificationService.notifyVenueOwner(5, {
      type: 'SYSTEM_ALERT',
      title: 'Sân',
      message: 'msg',
    })
    notificationService.notifyShopOwner(7, {
      type: 'NEW_REVIEW_RECEIVED',
      title: 'Shop',
      message: 'msg',
    })
    notificationService.notifyAdmins({
      type: 'SYSTEM_ALERT',
      title: 'Admin',
      message: 'msg',
    })

    expect(mockTo).toHaveBeenNthCalledWith(1, 'venue:5')
    expect(mockTo).toHaveBeenNthCalledWith(2, 'shop:7')
    expect(mockTo).toHaveBeenNthCalledWith(3, 'admin')
  })

  it('swallows websocket errors when gateway is not active', () => {
    vi.mocked(getIO).mockImplementation(() => {
      throw new Error('Socket.IO not initialized')
    })

    expect(() =>
      notificationService.notifyUser(1, {
        type: 'SYSTEM_ALERT',
        title: 'Test',
        message: 'Safe',
      }),
    ).not.toThrow()
  })

  it('sendAbandonedCartNotification sends email and emits realtime notification', async () => {
    vi.mocked(sendAbandonedCartReminderEmail).mockResolvedValue({ skipped: true } as never)

    await notificationService.sendAbandonedCartNotification({
      userId: 99,
      email: 'player@example.com',
      fullName: 'Nguyen Van A',
      itemCount: 3,
    })

    expect(sendAbandonedCartReminderEmail).toHaveBeenCalledWith(
      'player@example.com',
      'Nguyen Van A',
      3,
      'http://localhost:3000/cart',
    )
    expect(mockTo).toHaveBeenCalledWith('user:99')
    expect(mockEmit).toHaveBeenCalledWith(
      'notification',
      expect.objectContaining({
        type: 'ABANDONED_CART_REMINDER',
        data: { itemCount: 3 },
      }),
    )
  })
})
