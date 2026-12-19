import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MatchStatus, Prisma } from '@/generated/prisma/client'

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
  findExpiredMatches: vi.fn(),
}))

vi.mock('@/modules/match-payment/team-match/team-match.service', () => ({
  expireMatchInTx: vi.fn(),
}))

import { prisma } from '@/database/prisma'
import { releaseLockIfMatch, setNxWithTtl } from '@/database/redis'
import { findExpiredMatches } from '@/modules/match-payment/team-match/team-match.repo'
import { expireMatchInTx } from '@/modules/match-payment/team-match/team-match.service'
import {
  runMatchAutoCancelJob,
  startMatchAutoCancelCron,
} from './match-auto-cancel.queue'

const fakeTx = {} as unknown as Prisma.TransactionClient

beforeEach(() => {
  vi.clearAllMocks()
})

describe('match-auto-cancel.queue', () => {
  it('bỏ qua nếu không lấy được khóa Redis', async () => {
    vi.mocked(setNxWithTtl).mockResolvedValueOnce(false)
    expect(await runMatchAutoCancelJob()).toEqual({
      skipped: true,
      scannedCount: 0,
      expiredCount: 0,
      failedCount: 0,
    })
  })

  it('hủy các phòng quá hạn, emit match_expired tới host & thành viên và cô lập lỗi', async () => {
    const now = new Date('2026-12-18T10:00:00.000Z')
    vi.mocked(setNxWithTtl).mockResolvedValueOnce(true)
    vi.mocked(findExpiredMatches).mockResolvedValueOnce([
      {
        id: 10,
        hostUserId: 1,
        bookingId: null,
        status: MatchStatus.WAITING_OPPONENT,
        members: [{ userId: 2 }, { userId: 3 }],
        booking: null,
      },
      {
        id: 11,
        hostUserId: 4,
        bookingId: null,
        status: MatchStatus.MATCHED,
        members: [],
        booking: null,
      },
    ])

    vi.mocked(prisma.$transaction)
      .mockImplementationOnce(async (cb) => cb(fakeTx))
      .mockRejectedValueOnce(new Error('Tx failed'))

    vi.mocked(expireMatchInTx).mockResolvedValueOnce({
      expired: true,
      cancelledBooking: false,
    })

    const summary = await runMatchAutoCancelJob(now)
    expect(summary).toEqual({
      skipped: false,
      scannedCount: 2,
      expiredCount: 1,
      failedCount: 1,
    })
    expect(mockTo).toHaveBeenCalledWith('user:1')
    expect(mockTo).toHaveBeenCalledWith('user:2')
    expect(mockTo).toHaveBeenCalledWith('user:3')
    expect(mockEmit).toHaveBeenCalledWith('match_expired', { matchId: 10 })
    expect(releaseLockIfMatch).toHaveBeenCalledWith(
      'cron:lock:match-auto-cancel',
      expect.any(String),
    )
  })

  it('startMatchAutoCancelCron đăng ký lịch * * * * *', () => {
    const fakeTask = { stop: vi.fn() }
    scheduleMock.mockReturnValue(fakeTask)
    const task = startMatchAutoCancelCron()
    expect(scheduleMock).toHaveBeenCalledWith('* * * * *', expect.any(Function))
    expect(task).toBe(fakeTask)
  })
})
