import { randomUUID } from 'node:crypto'
import cron, { ScheduledTask } from 'node-cron'
import { ORDER_CONSTANTS } from '@/common/constants'
import { createLogger } from '@/common/logger'
import { prisma } from '@/database/prisma'
import { releaseLockIfMatch, setNxWithTtl } from '@/database/redis'
import { notifyUser } from '@/modules/engage-promo/notification/notification.service'
import { findExpiredUnpaidOrders } from '@/modules/marketplace/order/order.repo'
import { expireUnpaidOrderInTx } from '@/modules/marketplace/order/order.service'

const logger = createLogger('OrderExpiryCron')
const CRON_EXPRESSION = '*/5 * * * *'
const LOCK_KEY = 'cron:lock:order-expiry'
const LOCK_TTL_SECONDS = 4 * 60
const BATCH_LIMIT = 100

export interface OrderExpiryJobSummary {
  skipped: boolean
  scannedCount: number
  expiredCount: number
  failedCount: number
}

export async function runOrderExpiryJob(
  now: Date = new Date(),
  expiryMinutes: number = ORDER_CONSTANTS.UNPAID_EXPIRY_MINUTES,
): Promise<OrderExpiryJobSummary> {
  let lockAcquired: boolean
  const lockToken = randomUUID()
  try {
    lockAcquired = await setNxWithTtl(
      LOCK_KEY,
      lockToken,
      LOCK_TTL_SECONDS,
    )
  } catch (err) {
    logger.error({ err }, 'Không thể lấy khóa Redis cho order-expiry job')
    return { skipped: true, scannedCount: 0, expiredCount: 0, failedCount: 0 }
  }
  if (!lockAcquired) {
    return { skipped: true, scannedCount: 0, expiredCount: 0, failedCount: 0 }
  }

  const cutoffDate = new Date(now.getTime() - expiryMinutes * 60_000)
  let expiredCount = 0
  let failedCount = 0

  try {
    const expiredOrders = await findExpiredUnpaidOrders(cutoffDate, BATCH_LIMIT)
    const scannedCount = expiredOrders.length

    for (const order of expiredOrders) {
      try {
        const res = await prisma.$transaction((tx) =>
          expireUnpaidOrderInTx(tx, order.id, cutoffDate),
        )
        if (res.expired) {
          expiredCount += 1
          notifyUser(order.userId, {
            type: 'ORDER_STATUS_UPDATED',
            title: 'Đơn hàng đã tự động hủy',
            message: `Đơn hàng ${order.orderCode} đã quá hạn thanh toán và bị hủy tự động`,
            data: { orderId: order.id, status: 'CANCELLED' },
          })
        }
      } catch (err) {
        failedCount += 1
        logger.error({ err, orderId: order.id }, 'Hủy đơn hàng quá hạn thất bại')
      }
    }

    return { skipped: false, scannedCount, expiredCount, failedCount }
  } finally {
    await releaseLockIfMatch(LOCK_KEY, lockToken).catch((err) => {
      logger.warn({ err }, 'Không thể xóa khóa Redis của order-expiry job')
    })
  }
}

export function startOrderExpiryCron(): ScheduledTask {
  logger.info({ schedule: CRON_EXPRESSION }, 'Khởi động Cron Job: order-expiry')
  return cron.schedule(CRON_EXPRESSION, () => {
    void runOrderExpiryJob().catch((err) => {
      logger.error({ err }, 'Lỗi không mong muốn trong order-expiry cron')
    })
  })
}
