import { randomUUID } from 'node:crypto'
import cron, { ScheduledTask } from 'node-cron'
import { CART_CONSTANTS } from '@/common/constants'
import { createLogger } from '@/common/logger'
import { releaseLockIfMatch, setNxWithTtl } from '@/database/redis'
import {
  claimAbandonedCartReminder,
  cleanupStaleGuestCarts,
  findAbandonedCartsForReminder,
  revertAbandonedCartReminder,
} from '@/modules/marketplace/cart/cart.service'
import { sendAbandonedCartNotification } from '@/modules/engage-promo/notification/notification.service'

const logger = createLogger('CartAbandonedCron')

const CRON_EXPRESSION = '*/15 * * * *' // Mỗi 15 phút
const LOCK_KEY = 'cron:lock:cart-abandoned'
const LOCK_TTL_SECONDS = 14 * 60
const BATCH_CONCURRENCY = 5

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
  const lockToken = randomUUID()
  try {
    lockAcquired = await setNxWithTtl(LOCK_KEY, lockToken, LOCK_TTL_SECONDS)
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
    const cutoffDate = new Date(Date.now() - thresholdMinutes * 60 * 1000)
    const abandonedCarts = await findAbandonedCartsForReminder(
      thresholdMinutes,
      cutoffDate,
    )
    const scannedCount = abandonedCarts.length

    for (let i = 0; i < abandonedCarts.length; i += BATCH_CONCURRENCY) {
      const batch = abandonedCarts.slice(i, i + BATCH_CONCURRENCY)
      const results = await Promise.allSettled(
        batch.map(async (cart) => {
          const claimedAt = new Date()
          const claimed = await claimAbandonedCartReminder(
            cart.cartId,
            cutoffDate,
            claimedAt,
          )
          if (!claimed) {
            return 'skipped' as const
          }
          try {
            const res = await sendAbandonedCartNotification({
              userId: cart.userId,
              email: cart.email,
              fullName: cart.fullName,
              itemCount: cart.itemCount,
            })
            if (!res.emailSent) {
              await revertAbandonedCartReminder(cart.cartId, claimedAt).catch(() => {})
              return 'skipped' as const
            }
            return 'sent' as const
          } catch (err) {
            await revertAbandonedCartReminder(cart.cartId, claimedAt).catch(() => {})
            logger.error(
              { err, cartId: cart.cartId, userId: cart.userId },
              'Gửi nhắc nhở giỏ hàng bỏ quên thất bại',
            )
            throw err
          }
        }),
      )

      for (const outcome of results) {
        if (outcome.status === 'fulfilled' && outcome.value === 'sent') {
          sentCount += 1
        } else if (outcome.status === 'rejected') {
          failedCount += 1
        }
      }
    }

    if (scannedCount > 0) {
      logger.info(
        { scannedCount, sentCount, failedCount },
        'Hoàn tất chu kỳ quét giỏ hàng bỏ quên',
      )
    }

    const deletedGuestCarts = await cleanupStaleGuestCarts().catch((err) => {
      logger.warn({ err }, 'Dọn giỏ hàng khách quá hạn thất bại')
      return 0
    })
    if (deletedGuestCarts > 0) {
      logger.info({ deletedGuestCarts }, 'Đã dọn các giỏ hàng khách quá hạn')
    }

    return { skipped: false, scannedCount, sentCount, failedCount }
  } finally {
    await releaseLockIfMatch(LOCK_KEY, lockToken).catch((err) => {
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
