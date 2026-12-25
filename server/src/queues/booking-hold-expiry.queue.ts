import { randomUUID } from 'node:crypto'
import cron, { ScheduledTask } from 'node-cron'
import { BookingStatus, PaymentMode } from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { releaseLockIfMatch, setNxWithTtl } from '@/database/redis'
import { createLogger } from '@/common/logger'
import { getIO } from '@/common/websocket'
import { findExpiredHolds } from '@/modules/booking-o2o/booking/booking.repo'
import { expireBookingHoldInTx } from '@/modules/booking-o2o/booking/booking.service'
import { expireUnpaidOrderInTx } from '@/modules/marketplace/order/order.service'
import { findAttachedPendingOrdersByBooking } from '@/modules/marketplace/order/order.repo'
import {
  findMatchesByBookingIds,
  lockMatchForUpdate,
} from '@/modules/match-payment/team-match/team-match.repo'
import { releaseMatchBookingInTx } from '@/modules/match-payment/team-match/team-match.service'

const logger = createLogger('BookingHoldExpiryCron')

const CRON_EXPRESSION = '* * * * *'
const LOCK_KEY = 'cron:lock:booking-hold-expiry'
const LOCK_TTL_SECONDS = 50
const BATCH_LIMIT = 100

export interface BookingHoldExpiryJobSummary {
  skipped: boolean
  scannedCount: number
  expiredCount: number
  failedCount: number
}

function formatDateTimeToHHMM(dt: Date): string {
  return `${String(dt.getUTCHours()).padStart(2, '0')}:${String(dt.getUTCMinutes()).padStart(2, '0')}`
}

function safeEmit(room: string, event: string, payload: unknown): void {
  try {
    getIO().to(room).emit(event, payload)
  } catch {
    // WebSocket server might not be initialized in unit tests
  }
}

export async function runBookingHoldExpiryJob(
  now: Date = new Date(),
): Promise<BookingHoldExpiryJobSummary> {
  let lockAcquired: boolean
  const lockToken = randomUUID()
  try {
    lockAcquired = await setNxWithTtl(LOCK_KEY, lockToken, LOCK_TTL_SECONDS)
  } catch (err) {
    logger.error({ err }, 'Không thể lấy khóa Redis cho booking-hold-expiry job')
    return { skipped: true, scannedCount: 0, expiredCount: 0, failedCount: 0 }
  }

  if (!lockAcquired) {
    return { skipped: true, scannedCount: 0, expiredCount: 0, failedCount: 0 }
  }

  let expiredCount = 0
  let failedCount = 0

  try {
    const expiredHolds = await findExpiredHolds(now, BATCH_LIMIT)
    const scannedCount = expiredHolds.length

    const splitBookingIds = expiredHolds
      .filter((h) => h.paymentMode === PaymentMode.SPLIT_MATCH)
      .map((h) => h.id)
    const matches = await findMatchesByBookingIds(splitBookingIds)
    const matchByBookingId = new Map(
      matches
        .filter((m): m is typeof m & { bookingId: number } => m.bookingId !== null)
        .map((m) => [m.bookingId, m]),
    )

    for (const hold of expiredHolds) {
      try {
        const matchInfo =
          hold.paymentMode === PaymentMode.SPLIT_MATCH
            ? (matchByBookingId.get(hold.id) ?? null)
            : null

        const didExpire = await prisma.$transaction(async (tx) => {
          if (hold.paymentMode === PaymentMode.SPLIT_MATCH && matchInfo) {
            await lockMatchForUpdate(matchInfo.id, tx)
          }
          const res = await expireBookingHoldInTx(tx, hold.id, now)
          if (!res.expired) {
            return false
          }
          if (hold.paymentMode === PaymentMode.SPLIT_MATCH) {
            await releaseMatchBookingInTx(
              tx,
              hold.id,
              'Hết thời gian giữ chỗ thanh toán',
            )
          }
          const attachedPendingOrders = await findAttachedPendingOrdersByBooking(
            hold.id,
            tx,
          )
          const expiryCutoff = new Date(now.getTime() + 60_000)
          for (const attached of attachedPendingOrders) {
            await expireUnpaidOrderInTx(tx, attached.id, expiryCutoff)
          }
          return true
        })

        if (didExpire) {
          expiredCount += 1
          safeEmit(`venue:${hold.court.venueId}:slots`, 'court_slot_updated', {
            courtId: hold.courtId,
            bookingDate: hold.bookingDate.toISOString().slice(0, 10),
            startTime: formatDateTimeToHHMM(hold.startTime),
            endTime: formatDateTimeToHHMM(hold.endTime),
            status: BookingStatus.CANCELLED,
          })

          const notifyUserIds = new Set<number>([hold.userId])
          if (matchInfo) {
            notifyUserIds.add(matchInfo.hostUserId)
            for (const m of matchInfo.members) {
              notifyUserIds.add(m.userId)
            }
          }
          for (const uid of notifyUserIds) {
            safeEmit(`user:${uid}`, 'booking_expired', {
              bookingId: hold.id,
              bookingCode: hold.bookingCode,
              matchId: matchInfo?.id ?? null,
            })
          }
        }
      } catch (err) {
        failedCount += 1
        logger.error({ err, bookingId: hold.id }, 'Hủy giữ chỗ sân quá hạn thất bại')
      }
    }

    return { skipped: false, scannedCount, expiredCount, failedCount }
  } finally {
    await releaseLockIfMatch(LOCK_KEY, lockToken).catch((err) => {
      logger.warn({ err }, 'Không thể xóa khóa Redis của booking-hold-expiry job')
    })
  }
}

export function startBookingHoldExpiryCron(): ScheduledTask {
  logger.info({ schedule: CRON_EXPRESSION }, 'Khởi động Cron Job: booking-hold-expiry')
  return cron.schedule(CRON_EXPRESSION, () => {
    void runBookingHoldExpiryJob().catch((err) => {
      logger.error({ err }, 'Lỗi không mong muốn trong booking-hold-expiry cron')
    })
  })
}
