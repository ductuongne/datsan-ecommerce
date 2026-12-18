import { describe, it, expect, vi } from 'vitest'

const { scheduleMock } = vi.hoisted(() => ({
  scheduleMock: vi.fn(),
}))

vi.mock('node-cron', () => ({
  default: {
    schedule: scheduleMock,
  },
}))

vi.mock('@/common/logger', () => ({
  createLogger: () => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}))

vi.mock('@/database/redis', () => ({
  setNxWithTtl: vi.fn(),
  releaseLockIfMatch: vi.fn().mockResolvedValue(true),
}))

vi.mock('@/modules/seo-analytics/analytics/analytics.service', () => ({
  scanAndFlagSuspiciousClicks: vi.fn(),
}))

import { releaseLockIfMatch, setNxWithTtl } from '@/database/redis'
import { scanAndFlagSuspiciousClicks } from '@/modules/seo-analytics/analytics/analytics.service'
import {
  runFraudClickDetectorJob,
  startFraudClickDetectorCron,
} from './fraud-click-detector.queue'

describe('fraud-click-detector.queue', () => {
  describe('runFraudClickDetectorJob', () => {
    it('bỏ qua chu kỳ nếu khóa Redis đang được tiến trình khác giữ', async () => {
      vi.mocked(setNxWithTtl).mockResolvedValue(false)

      const result = await runFraudClickDetectorJob()

      expect(result).toEqual({
        skipped: true,
        flaggedIpCount: 0,
        flaggedEventCount: 0,
        ips: [],
      })
      expect(scanAndFlagSuspiciousClicks).not.toHaveBeenCalled()
      expect(releaseLockIfMatch).not.toHaveBeenCalled()
    })

    it('bỏ qua an toàn nếu Redis gặp lỗi khi lấy khóa', async () => {
      vi.mocked(setNxWithTtl).mockRejectedValue(new Error('Redis timeout'))

      const result = await runFraudClickDetectorJob()

      expect(result.skipped).toBe(true)
      expect(scanAndFlagSuspiciousClicks).not.toHaveBeenCalled()
    })

    it('quét mặc định cửa sổ 5 phút với ngưỡng 100 sự kiện (20/phút * 5) và giải phóng khóa Redis', async () => {
      vi.mocked(setNxWithTtl).mockResolvedValue(true)
      vi.mocked(scanAndFlagSuspiciousClicks).mockResolvedValue({
        flaggedIpCount: 2,
        flaggedEventCount: 145,
        ips: ['203.0.113.10', '203.0.113.11'],
      })

      const result = await runFraudClickDetectorJob()

      expect(scanAndFlagSuspiciousClicks).toHaveBeenCalledWith({
        windowMinutes: 5,
        threshold: 100,
      })
      expect(releaseLockIfMatch).toHaveBeenCalledWith(
        'cron:lock:fraud-click-detector',
        expect.any(String),
      )
      expect(result).toEqual({
        skipped: false,
        flaggedIpCount: 2,
        flaggedEventCount: 145,
        ips: ['203.0.113.10', '203.0.113.11'],
      })
    })

    it('vẫn giải phóng khóa Redis kể cả khi scanAndFlagSuspiciousClicks ném lỗi', async () => {
      vi.mocked(setNxWithTtl).mockResolvedValue(true)
      vi.mocked(scanAndFlagSuspiciousClicks).mockRejectedValue(new Error('DB error'))

      await expect(
        runFraudClickDetectorJob({ windowMinutes: 2, threshold: 30 }),
      ).rejects.toThrow('DB error')

      expect(scanAndFlagSuspiciousClicks).toHaveBeenCalledWith({
        windowMinutes: 2,
        threshold: 30,
      })
      expect(releaseLockIfMatch).toHaveBeenCalledWith(
        'cron:lock:fraud-click-detector',
        expect.any(String),
      )
    })

    it('trả về flaggedEventCount=0 khi không phát hiện sự kiện nghi ngờ nào', async () => {
      vi.mocked(setNxWithTtl).mockResolvedValue(true)
      vi.mocked(scanAndFlagSuspiciousClicks).mockResolvedValue({
        flaggedIpCount: 0,
        flaggedEventCount: 0,
        ips: [],
      })

      const result = await runFraudClickDetectorJob()

      expect(result).toEqual({
        skipped: false,
        flaggedIpCount: 0,
        flaggedEventCount: 0,
        ips: [],
      })
      expect(releaseLockIfMatch).toHaveBeenCalledWith(
        'cron:lock:fraud-click-detector',
        expect.any(String),
      )
    })
  })

  describe('startFraudClickDetectorCron', () => {
    it('đăng ký lịch cron mỗi 5 phút và thực thi callback cron an toàn', async () => {
      const fakeTask = { stop: vi.fn() }
      scheduleMock.mockReturnValue(fakeTask)
      vi.mocked(setNxWithTtl).mockResolvedValue(false)

      const task = startFraudClickDetectorCron()
      const callback = scheduleMock.mock.calls[0]?.[1] as (() => void) | undefined
      callback?.()
      await Promise.resolve()

      expect(scheduleMock).toHaveBeenCalledWith('*/5 * * * *', expect.any(Function))
      expect(setNxWithTtl).toHaveBeenCalled()
      expect(task).toBe(fakeTask)
    })
  })
})
