import cron, { ScheduledTask } from 'node-cron'
import { CART_CONSTANTS } from '@/common/constants'
import { createLogger } from '@/common/logger'
import { deleteKeys, setNxWithTtl } from '@/database/redis'
import {
  findAbandonedCartsForReminder,
  markAbandonedReminderSent,
} from '@/modules/marketplace/cart/cart.service'
import { sendAbandonedCartNotification } from '@/modules/engage-promo/notification/notification.service'

const logger = createLogger('CartAbandonedCron')

const CRON_EXPRESSION = '*/15 * * * *' // Mỗi 15 phút
const LOCK_KEY = 'cron:lock:cart-abandoned'
const LOCK_TTL_SECONDS = 14 * 60

export interface CartAbandonedJobSummary {
  skipped: boolean
  scannedCount: number
  sentCount: number
  failedCount: number
}

export async function runCartAbandonedJob(
  thresholdMinutes: number = CART_CONSTANTS.ABANDONED_THRESHOLD_MINUTES,
): Promise<CartAbandonedJobSummary> {
  let lockAcquired: boolean
  try {
    lockAcquired = await setNxWithTtl(LOCK_KEY, String(Date.now()), LOCK_TTL_SECONDS)
  } catch (err) {
    logger.error({ err }, 'Không thể lấy khóa Redis cho cart-abandoned job')
    return { skipped: true, scannedCount: 0, sentCount: 0, failedCount: 0 }
  }

  if (!lockAcquired) {
    logger.debug('Cart-abandoned job đang chạy ở tiến trình khác — bỏ qua chu kỳ này')
    return { skipped: true, scannedCount: 0, sentCount: 0, failedCount: 0 }
  }

  let sentCount = 0
  let failedCount = 0

  try {
    const abandonedCarts = await findAbandonedCartsForReminder(thresholdMinutes)
    const scannedCount = abandonedCarts.length

    for (const cart of abandonedCarts) {
      try {
        await sendAbandonedCartNotification({
          userId: cart.userId,
          email: cart.email,
          fullName: cart.fullName,
          itemCount: cart.itemCount,
        })
        await markAbandonedReminderSent(cart.cartId)
        sentCount += 1
      } catch (err) {
        failedCount += 1
        logger.error(
          { err, cartId: cart.cartId, userId: cart.userId },
          'Gửi nhắc nhở giỏ hàng bỏ quên thất bại',
        )
      }
    }

    if (scannedCount > 0) {
      logger.info(
        { scannedCount, sentCount, failedCount },
        'Hoàn tất chu kỳ quét giỏ hàng bỏ quên',
      )
    }

    return { skipped: false, scannedCount, sentCount, failedCount }
  } finally {
    await deleteKeys(LOCK_KEY).catch((err) => {
      logger.warn({ err }, 'Không thể xóa khóa Redis của cart-abandoned job')
    })
  }
}

export function startCartAbandonedCron(): ScheduledTask {
  logger.info({ schedule: CRON_EXPRESSION }, 'Khởi động Cron Job: cart-abandoned')
  return cron.schedule(CRON_EXPRESSION, () => {
    void runCartAbandonedJob().catch((err) => {
      logger.error({ err }, 'Lỗi không mong muốn trong cart-abandoned cron')
    })
  })
}
