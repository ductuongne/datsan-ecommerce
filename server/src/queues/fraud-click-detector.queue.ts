import { randomUUID } from 'node:crypto'
import cron, { ScheduledTask } from 'node-cron'
import { SECURITY_CONSTANTS } from '@/common/constants'
import { createLogger } from '@/common/logger'
import { releaseLockIfMatch, setNxWithTtl } from '@/database/redis'
import { scanAndFlagSuspiciousClicks } from '@/modules/seo-analytics/analytics/analytics.service'

const logger = createLogger('FraudClickDetectorCron')

const CRON_EXPRESSION = '*/5 * * * *' // Mỗi 5 phút
const LOOKBACK_WINDOW_MINUTES = 5
const LOCK_KEY = 'cron:lock:fraud-click-detector'
const LOCK_TTL_SECONDS = 4 * 60

export interface FraudClickDetectorJobSummary {
  skipped: boolean
  flaggedIpCount: number
  flaggedEventCount: number
  ips: string[]
}

export async function runFraudClickDetectorJob(params?: {
  windowMinutes?: number
  threshold?: number
}): Promise<FraudClickDetectorJobSummary> {
  let lockAcquired: boolean
  const lockToken = randomUUID()
  try {
    lockAcquired = await setNxWithTtl(LOCK_KEY, lockToken, LOCK_TTL_SECONDS)
  } catch (err) {
    logger.error({ err }, 'Không thể lấy khóa Redis cho fraud-click-detector job')
    return { skipped: true, flaggedIpCount: 0, flaggedEventCount: 0, ips: [] }
  }

  if (!lockAcquired) {
    logger.debug('Fraud-click-detector job đang chạy ở tiến trình khác — bỏ qua chu kỳ này')
    return { skipped: true, flaggedIpCount: 0, flaggedEventCount: 0, ips: [] }
  }

  const windowMinutes = params?.windowMinutes ?? LOOKBACK_WINDOW_MINUTES
  const threshold =
    params?.threshold ??
    SECURITY_CONSTANTS.SUSPICIOUS_CLICK_THRESHOLD_PER_MIN * windowMinutes

  try {
    const scanResult = await scanAndFlagSuspiciousClicks({
      windowMinutes,
      threshold,
    })

    if (scanResult.flaggedEventCount > 0) {
      logger.warn(
        {
          flaggedIpCount: scanResult.flaggedIpCount,
          flaggedEventCount: scanResult.flaggedEventCount,
          ips: scanResult.ips,
        },
        'Phát hiện và gắn cờ lưu lượng click ảo bất thường',
      )
    }

    return {
      skipped: false,
      flaggedIpCount: scanResult.flaggedIpCount,
      flaggedEventCount: scanResult.flaggedEventCount,
      ips: scanResult.ips,
    }
  } finally {
    await releaseLockIfMatch(LOCK_KEY, lockToken).catch((err) => {
      logger.warn({ err }, 'Không thể xóa khóa Redis của fraud-click-detector job')
    })
  }
}

export function startFraudClickDetectorCron(): ScheduledTask {
  logger.info({ schedule: CRON_EXPRESSION }, 'Khởi động Cron Job: fraud-click-detector')
  return cron.schedule(CRON_EXPRESSION, () => {
    void runFraudClickDetectorJob().catch((err) => {
      logger.error({ err }, 'Lỗi không mong muốn trong fraud-click-detector cron')
    })
  })
}
