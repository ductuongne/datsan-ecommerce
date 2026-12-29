import { envConfig } from '@/config/env.config'
import { createLogger } from '@/common/logger'
import { getIO } from '@/common/websocket'
import { sendAbandonedCartReminderEmail } from '@/common/service/mail.service'

const logger = createLogger('NotificationService')

export type NotificationEventType =
  | 'ORDER_STATUS_UPDATED'
  | 'RETURN_REQUEST_UPDATED'
  | 'REFERRAL_REWARD_EARNED'
  | 'NEW_REVIEW_RECEIVED'
  | 'ABANDONED_CART_REMINDER'
  | 'SYSTEM_ALERT'

export interface RealtimeNotificationPayload {
  type: NotificationEventType
  title: string
  message: string
  data?: Record<string, string | number | boolean | null>
  createdAt?: string
}

function emitToRoom(room: string, event: string, payload: RealtimeNotificationPayload): void {
  try {
    getIO()
      .to(room)
      .emit(event, {
        ...payload,
        createdAt: payload.createdAt ?? new Date().toISOString(),
      })
  } catch (err) {
    // Không làm gián đoạn luồng chính nếu gọi từ cron/test chưa init WebSocket
    logger.debug({ err, room, event }, 'Skipped WebSocket emit (gateway not active)')
  }
}

export function notifyUser(userId: number, payload: RealtimeNotificationPayload): void {
  emitToRoom(`user:${userId}`, 'notification', payload)
}

export function notifyVenueOwner(venueId: number, payload: RealtimeNotificationPayload): void {
  emitToRoom(`venue:${venueId}`, 'notification', payload)
}

export function notifyShopOwner(shopId: number, payload: RealtimeNotificationPayload): void {
  emitToRoom(`shop:${shopId}`, 'notification', payload)
}

export function notifyAdmins(payload: RealtimeNotificationPayload): void {
  emitToRoom('admin', 'notification', payload)
}

export async function sendAbandonedCartNotification(params: {
  userId: number
  email: string
  fullName: string
  itemCount: number
}): Promise<{ emailSent: boolean }> {
  const checkoutUrl = `${envConfig.CLIENT_URL.replace(/\/$/, '')}/shop/cart`

  const mailResult = await sendAbandonedCartReminderEmail(
    params.email,
    params.fullName,
    params.itemCount,
    checkoutUrl,
  )
  const skipped = Boolean(
    mailResult &&
      typeof mailResult === 'object' &&
      'skipped' in mailResult &&
      mailResult.skipped,
  )

  if (!skipped) {
    notifyUser(params.userId, {
      type: 'ABANDONED_CART_REMINDER',
      title: 'Giỏ hàng của bạn đang chờ!',
      message: `Bạn còn ${params.itemCount} sản phẩm trong giỏ hàng. Hoàn tất đơn ngay nhé.`,
      data: { itemCount: params.itemCount },
    })
  }
  return { emailSent: !skipped }
}
