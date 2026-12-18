import { randomUUID } from 'node:crypto'
import cron, { ScheduledTask } from 'node-cron'
import { prisma } from '@/database/prisma'
import { releaseLockIfMatch, setNxWithTtl } from '@/database/redis'
import { createLogger } from '@/common/logger'
import { getIO } from '@/common/websocket'
import { findExpiredShares } from '@/modules/match-payment/team-match/team-match.repo'
import { expireSplitShareInTx } from '@/modules/match-payment/team-match/team-match.service'

const logger = createLogger('SplitShareExpiryCron')

const CRON_EXPRESSION = '* * * * *'
const LOCK_KEY = 'cron:lock:split-share-expiry'
const LOCK_TTL_SECONDS = 50
const BATCH_LIMIT = 100

export interface SplitShareExpiryJobSummary {
  skipped: boolean
  scannedCount: number
  expiredCount: number
  failedCount: number
}

function safeEmitToUser(userId: number, event: string, payload: unknown): void {
  try {
    getIO().to(`user:${userId}`).emit(event, payload)
  } catch {
    // WebSocket server might not be initialized in unit tests
  }
}

export async function runSplitShareExpiryJob(
  now: Date = new Date(),
): Promise<SplitShareExpiryJobSummary> {
  let lockAcquired: boolean
  const lockToken = randomUUID()
  try {
    lockAcquired = await setNxWithTtl(LOCK_KEY, lockToken, LOCK_TTL_SECONDS)
  } catch (err) {
    logger.error({ err }, 'Không thể lấy khóa Redis cho split-share-expiry job')
    return { skipped: true, scannedCount: 0, expiredCount: 0, failedCount: 0 }
  }

  if (!lockAcquired) {
    return { skipped: true, scannedCount: 0, expiredCount: 0, failedCount: 0 }
  }

  let expiredCount = 0
  let failedCount = 0

  try {
    const expiredShares = await findExpiredShares(now, BATCH_LIMIT)
    const scannedCount = expiredShares.length

    for (const share of expiredShares) {
      try {
        const res = await prisma.$transaction((tx) =>
          expireSplitShareInTx(tx, share.id, now),
        )
        if (res.expired) {
          expiredCount += 1
          safeEmitToUser(share.userId, 'split_share_expired', {
            splitShareId: share.id,
            bookingId: share.bookingId,
            teamMatchId: share.teamMatchId,
          })
        }
      } catch (err) {
        failedCount += 1
        logger.error({ err, shareId: share.id }, 'Đóng phần chia tiền quá hạn thất bại')
      }
    }

    return { skipped: false, scannedCount, expiredCount, failedCount }
  } finally {
    await releaseLockIfMatch(LOCK_KEY, lockToken).catch((err) => {
      logger.warn({ err }, 'Không thể xóa khóa Redis của split-share-expiry job')
    })
  }
}

export function startSplitShareExpiryCron(): ScheduledTask {
  logger.info({ schedule: CRON_EXPRESSION }, 'Khởi động Cron Job: split-share-expiry')
  return cron.schedule(CRON_EXPRESSION, () => {
    void runSplitShareExpiryJob().catch((err) => {
      logger.error({ err }, 'Lỗi không mong muốn trong split-share-expiry cron')
    })
  })
}
