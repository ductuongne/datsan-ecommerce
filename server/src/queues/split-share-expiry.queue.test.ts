import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Prisma } from '@/generated/prisma/client'

const { scheduleMock } = vi.hoisted(() => ({
  scheduleMock: vi.fn(),
}))

vi.mock('node-cron', () => ({
  default: { schedule: scheduleMock },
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

vi.mock('@/database/prisma', () => ({
  prisma: { $transaction: vi.fn() },
}))

const mockEmit = vi.fn()
const mockTo = vi.fn(() => ({ emit: mockEmit }))
vi.mock('@/common/websocket', () => ({
  getIO: vi.fn(() => ({ to: mockTo })),
}))

vi.mock('@/modules/match-payment/team-match/team-match.repo', () => ({
  findExpiredShares: vi.fn(),
}))

vi.mock('@/modules/match-payment/team-match/team-match.service', () => ({
  expireSplitShareInTx: vi.fn(),
}))

import { prisma } from '@/database/prisma'
import { releaseLockIfMatch, setNxWithTtl } from '@/database/redis'
import { findExpiredShares } from '@/modules/match-payment/team-match/team-match.repo'
import { expireSplitShareInTx } from '@/modules/match-payment/team-match/team-match.service'
import {
  runSplitShareExpiryJob,
  startSplitShareExpiryCron,
} from './split-share-expiry.queue'

const fakeTx = {} as unknown as Prisma.TransactionClient

beforeEach(() => {
  vi.clearAllMocks()
})

describe('split-share-expiry.queue', () => {
  it('bỏ qua nếu không lấy được khóa Redis', async () => {
    vi.mocked(setNxWithTtl).mockResolvedValueOnce(false)
    expect(await runSplitShareExpiryJob()).toEqual({
      skipped: true,
      scannedCount: 0,
      expiredCount: 0,
      failedCount: 0,
    })
  })

  it('đóng các SplitPaymentShare quá hạn, emit split_share_expired và cô lập lỗi', async () => {
    vi.mocked(setNxWithTtl).mockResolvedValueOnce(true)
    vi.mocked(findExpiredShares).mockResolvedValueOnce([
      { id: 501, userId: 2, bookingId: 50, teamMatchId: 10 },
      { id: 502, userId: 3, bookingId: 50, teamMatchId: 10 },
    ])

    vi.mocked(prisma.$transaction)
      .mockImplementationOnce(async (cb) => cb(fakeTx))
      .mockRejectedValueOnce(new Error('DB error'))

    vi.mocked(expireSplitShareInTx).mockResolvedValueOnce({ expired: true })

    const summary = await runSplitShareExpiryJob()
    expect(summary).toEqual({
      skipped: false,
      scannedCount: 2,
      expiredCount: 1,
      failedCount: 1,
    })
    expect(mockTo).toHaveBeenCalledWith('user:2')
    expect(mockEmit).toHaveBeenCalledWith('split_share_expired', {
      splitShareId: 501,
      bookingId: 50,
      teamMatchId: 10,
    })
    expect(releaseLockIfMatch).toHaveBeenCalledWith(
      'cron:lock:split-share-expiry',
      expect.any(String),
    )
  })

  it('startSplitShareExpiryCron đăng ký lịch * * * * *', () => {
    const fakeTask = { stop: vi.fn() }
    scheduleMock.mockReturnValue(fakeTask)
    const task = startSplitShareExpiryCron()
    expect(scheduleMock).toHaveBeenCalledWith('* * * * *', expect.any(Function))
    expect(task).toBe(fakeTask)
  })
})
