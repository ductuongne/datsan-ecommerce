import { randomUUID } from 'node:crypto'
import cron, { ScheduledTask } from 'node-cron'
import { prisma } from '@/database/prisma'
import { releaseLockIfMatch, setNxWithTtl } from '@/database/redis'
import { createLogger } from '@/common/logger'
import { getIO } from '@/common/websocket'
import { findExpiredMatches } from '@/modules/match-payment/team-match/team-match.repo'
import { expireMatchInTx } from '@/modules/match-payment/team-match/team-match.service'

const logger = createLogger('MatchAutoCancelCron')

const CRON_EXPRESSION = '* * * * *'
const LOCK_KEY = 'cron:lock:match-auto-cancel'
const LOCK_TTL_SECONDS = 50
const BATCH_LIMIT = 100

export interface MatchAutoCancelJobSummary {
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

export async function runMatchAutoCancelJob(
  now: Date = new Date(),
): Promise<MatchAutoCancelJobSummary> {
  let lockAcquired: boolean
  const lockToken = randomUUID()
  try {
    lockAcquired = await setNxWithTtl(LOCK_KEY, lockToken, LOCK_TTL_SECONDS)
  } catch (err) {
    logger.error({ err }, 'Không thể lấy khóa Redis cho match-auto-cancel job')
    return { skipped: true, scannedCount: 0, expiredCount: 0, failedCount: 0 }
  }

  if (!lockAcquired) {
    return { skipped: true, scannedCount: 0, expiredCount: 0, failedCount: 0 }
  }

  let expiredCount = 0
  let failedCount = 0

  try {
    const expiredMatches = await findExpiredMatches(now, BATCH_LIMIT)
    const scannedCount = expiredMatches.length

    for (const match of expiredMatches) {
      try {
        const res = await prisma.$transaction((tx) =>
          expireMatchInTx(tx, match.id, now),
        )
        if (res.expired) {
          expiredCount += 1
          if (res.cancelledBooking && match.booking) {
            const start = `${String(match.booking.startTime.getUTCHours()).padStart(2, '0')}:${String(match.booking.startTime.getUTCMinutes()).padStart(2, '0')}`
            const end = `${String(match.booking.endTime.getUTCHours()).padStart(2, '0')}:${String(match.booking.endTime.getUTCMinutes()).padStart(2, '0')}`
            try {
              getIO()
                .to(`venue:${match.booking.court.venueId}:slots`)
                .emit('court_slot_updated', {
                  venueId: match.booking.court.venueId,
                  courtId: match.booking.courtId,
                  bookingDate: match.booking.bookingDate.toISOString().slice(0, 10),
                  startTime: start,
                  endTime: end,
                  status: 'CANCELLED',
                })
            } catch {
              // WebSocket server might not be initialized in unit tests
            }
          }
          const participantIds = new Set<number>([
            match.hostUserId,
            ...match.members.map((m) => m.userId),
          ])
          for (const uid of participantIds) {
            safeEmitToUser(uid, 'match_expired', { matchId: match.id })
          }
        }
      } catch (err) {
        failedCount += 1
        logger.error({ err, matchId: match.id }, 'Hủy phòng ghép đội quá hạn thất bại')
      }
    }

    return { skipped: false, scannedCount, expiredCount, failedCount }
  } finally {
    await releaseLockIfMatch(LOCK_KEY, lockToken).catch((err) => {
      logger.warn({ err }, 'Không thể xóa khóa Redis của match-auto-cancel job')
    })
  }
}

export function startMatchAutoCancelCron(): ScheduledTask {
  logger.info({ schedule: CRON_EXPRESSION }, 'Khởi động Cron Job: match-auto-cancel')
  return cron.schedule(CRON_EXPRESSION, () => {
    void runMatchAutoCancelJob().catch((err) => {
      logger.error({ err }, 'Lỗi không mong muốn trong match-auto-cancel cron')
    })
  })
}
