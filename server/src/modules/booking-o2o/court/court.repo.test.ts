import { describe, it, expect, vi, beforeEach } from 'vitest'
import { BookingStatus } from '@/generated/prisma/client'

const mockFindMany = vi.fn().mockResolvedValue([])

vi.mock('@/database/prisma', () => ({
  prisma: {
    booking: {
      findMany: (...args: unknown[]) => mockFindMany(...args),
    },
  },
}))

import { findActiveBookingsOfCourtsOnDate } from './court.repo'

describe('court.repo - findActiveBookingsOfCourtsOnDate', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('truy vấn mọi booking có status <> CANCELLED để đồng bộ với trigger check_booking_overlap()', async () => {
    const bookingDate = new Date('2026-12-18T00:00:00.000Z')
    await findActiveBookingsOfCourtsOnDate([101, 102], bookingDate, new Date())

    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          courtId: { in: [101, 102] },
          bookingDate,
          status: { not: BookingStatus.CANCELLED },
        },
      }),
    )
  })

  it('trả mảng rỗng ngay khi courtIds rỗng mà không gọi DB', async () => {
    const res = await findActiveBookingsOfCourtsOnDate([], new Date('2026-12-18T00:00:00.000Z'))
    expect(res).toEqual([])
    expect(mockFindMany).not.toHaveBeenCalled()
  })
})
