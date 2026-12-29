import { randomUUID } from 'node:crypto'
import cron, { ScheduledTask } from 'node-cron'
import { OrderStatus } from '@/generated/prisma/client'
import { ORDER_CONSTANTS } from '@/common/constants'
import { createLogger } from '@/common/logger'
import { prisma } from '@/database/prisma'
import { releaseLockIfMatch, setNxWithTtl } from '@/database/redis'
import { notifyShopOwner, notifyUser } from '@/modules/engage-promo/notification/notification.service'
import { notifyReferralRewardEarned } from '@/modules/engage-promo/referral/referral.service'
import { findDeliveredOrdersReadyToComplete } from '@/modules/marketplace/order/order.repo'
import { autoCompleteDeliveredOrderInTx } from '@/modules/marketplace/order/order.service'

const logger = createLogger('OrderAutoCompleteCron')
const CRON_EXPRESSION = '*/30 * * * *'
const LOCK_KEY = 'cron:lock:order-auto-complete'
const LOCK_TTL_SECONDS = 25 * 60
const BATCH_LIMIT = 100

export interface OrderAutoCompleteJobSummary {
  skipped: boolean
  scannedCount: number
  completedCount: number
  failedCount: number
}

export async function runOrderAutoCompleteJob(
  now: Date = new Date(),
  returnWindowDays: number = ORDER_CONSTANTS.RETURN_WINDOW_DAYS,
): Promise<OrderAutoCompleteJobSummary> {
  const lockToken = randomUUID()
  let lockAcquired: boolean
  try {
    lockAcquired = await setNxWithTtl(LOCK_KEY, lockToken, LOCK_TTL_SECONDS)
  } catch (err) {
    logger.error({ err }, 'Không thể lấy khóa Redis cho order-auto-complete job')
    return { skipped: true, scannedCount: 0, completedCount: 0, failedCount: 0 }
  }
  if (!lockAcquired) {
    return { skipped: true, scannedCount: 0, completedCount: 0, failedCount: 0 }
  }

  const cutoffDate = new Date(now.getTime() - returnWindowDays * 24 * 60 * 60 * 1000)
  let completedCount = 0
  let failedCount = 0

  try {
    const candidates = await findDeliveredOrdersReadyToComplete(cutoffDate, BATCH_LIMIT)
    for (const candidate of candidates) {
      try {
        const res = await prisma.$transaction((tx) =>
          autoCompleteDeliveredOrderInTx(tx, candidate.id, cutoffDate, now),
        )
        if (res.completed) {
          completedCount += 1
          if (res.mintedReward) {
            notifyReferralRewardEarned(res.mintedReward)
          }
          notifyShopOwner(candidate.shopId, {
            type: 'ORDER_STATUS_UPDATED',
            title: 'Đơn hàng đã tự động hoàn tất & giải ngân',
            message: `Đơn hàng ${candidate.orderCode} đã qua hạn trả hàng ${returnWindowDays} ngày và được giải ngân vào ví của bạn.`,
            data: { orderId: candidate.id, status: OrderStatus.COMPLETED },
          })
          notifyUser(candidate.userId, {
            type: 'ORDER_STATUS_UPDATED',
            title: 'Đơn hàng đã hoàn tất',
            message: `Đơn hàng ${candidate.orderCode} đã chuyển sang trạng thái hoàn tất.`,
            data: { orderId: candidate.id, status: OrderStatus.COMPLETED },
          })
        }
      } catch (err) {
        failedCount += 1
        logger.error({ err, orderId: candidate.id }, 'Tự động hoàn tất đơn hàng thất bại')
      }
    }

    return { skipped: false, scannedCount: candidates.length, completedCount, failedCount }
  } finally {
    await releaseLockIfMatch(LOCK_KEY, lockToken).catch((err) => {
      logger.warn({ err }, 'Không thể xóa khóa Redis của order-auto-complete job')
    })
  }
}

export function startOrderAutoCompleteCron(): ScheduledTask {
  logger.info({ schedule: CRON_EXPRESSION }, 'Khởi động Cron Job: order-auto-complete')
  return cron.schedule(CRON_EXPRESSION, () => {
    void runOrderAutoCompleteJob().catch((err) => {
      logger.error({ err }, 'Lỗi không mong muốn trong order-auto-complete cron')
    })
  })
}
