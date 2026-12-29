import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PaymentStatus, TransactionType } from '@/generated/prisma/client'

const {
  paymentTransactionCount,
  paymentTransactionFindMany,
  bookingCount,
  bookingFindMany,
  orderCount,
  orderFindMany,
  orderAggregate,
  returnRequestAggregate,
  reviewCount,
} = vi.hoisted(() => ({
  paymentTransactionCount: vi.fn(),
  paymentTransactionFindMany: vi.fn(),
  bookingCount: vi.fn(),
  bookingFindMany: vi.fn(),
  orderCount: vi.fn(),
  orderFindMany: vi.fn(),
  orderAggregate: vi.fn(),
  returnRequestAggregate: vi.fn(),
  reviewCount: vi.fn(),
}))

vi.mock('@/database/prisma', () => ({
  prisma: {
    paymentTransaction: {
      count: paymentTransactionCount,
      findMany: paymentTransactionFindMany,
    },
    booking: {
      count: bookingCount,
      findMany: bookingFindMany,
    },
    order: {
      count: orderCount,
      findMany: orderFindMany,
      aggregate: orderAggregate,
    },
    returnRequest: {
      aggregate: returnRequestAggregate,
    },
    review: {
      count: reviewCount,
    },
  },
}))

import { listTransactionsForAdmin } from '@/modules/match-payment/payment/payment.repo'
import { listAllBookings } from '@/modules/booking-o2o/booking/booking.repo'
import { findOrders } from '@/modules/marketplace/order/order.repo'
import {
  findCsatSummary,
  findOrderSummary,
  findReturnRateSummary,
} from '@/modules/seo-analytics/analytics/analytics.repo'

describe('Prisma where OR composition (AND grouping)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    paymentTransactionCount.mockResolvedValue(0)
    paymentTransactionFindMany.mockResolvedValue([])
    bookingCount.mockResolvedValue(0)
    bookingFindMany.mockResolvedValue([])
    orderCount.mockResolvedValue(0)
    orderFindMany.mockResolvedValue([])
    orderAggregate.mockResolvedValue({
      _count: { _all: 0 },
      _sum: { finalTotal: null, platformCommission: null },
    })
    returnRequestAggregate.mockResolvedValue({
      _sum: { refundAmount: null },
    })
    reviewCount.mockResolvedValue(0)
  })

  it('listTransactionsForAdmin keeps both REFUNDED OR and search OR inside AND', async () => {
    await listTransactionsForAdmin(
      { status: PaymentStatus.REFUNDED, search: 'BK-123' },
      0,
      20,
    )

    const { where } = paymentTransactionFindMany.mock.calls[0][0]
    expect(where.OR).toBeUndefined()
    expect(where.AND).toHaveLength(2)
    expect(where.AND[0]).toEqual({
      OR: [
        { status: PaymentStatus.REFUNDED },
        {
          status: PaymentStatus.PAID,
          transactionType: TransactionType.WALLET_REFUND,
        },
      ],
    })
    expect(where.AND[1]).toEqual({
      OR: [
        { providerTransId: { contains: 'BK-123', mode: 'insensitive' } },
        { user: { email: { contains: 'BK-123', mode: 'insensitive' } } },
        { booking: { bookingCode: { contains: 'BK-123', mode: 'insensitive' } } },
        { order: { orderCode: { contains: 'BK-123', mode: 'insensitive' } } },
      ],
    })
  })

  it('listAllBookings keeps both utmSource=direct OR and search OR inside AND', async () => {
    await listAllBookings({ utmSource: 'direct', search: 'Nguyen' }, 0, 20)

    const { where } = bookingFindMany.mock.calls[0][0]
    expect(where.OR).toBeUndefined()
    expect(where.AND).toHaveLength(2)
    expect(where.AND[0]).toEqual({
      OR: [
        { utmSource: null },
        { utmSource: '' },
        { utmSource: { equals: 'direct', mode: 'insensitive' } },
      ],
    })
    expect(where.AND[1]).toEqual({
      OR: [
        { bookingCode: { contains: 'Nguyen', mode: 'insensitive' } },
        { user: { fullName: { contains: 'Nguyen', mode: 'insensitive' } } },
        { user: { email: { contains: 'Nguyen', mode: 'insensitive' } } },
      ],
    })
  })

  it('findOrders keeps district OR, utmSource=direct OR, and search OR inside AND', async () => {
    await findOrders(
      { district: 'Go Vap', utmSource: 'direct', search: 'ORD-1' },
      0,
      20,
    )

    const { where } = orderFindMany.mock.calls[0][0]
    expect(where.OR).toBeUndefined()
    expect(where.AND).toHaveLength(3)
    expect(where.AND[0]).toEqual({
      OR: [
        { shippingDistrict: { equals: 'Go Vap', mode: 'insensitive' } },
        { venue: { district: { equals: 'Go Vap', mode: 'insensitive' } } },
      ],
    })
    expect(where.AND[1]).toEqual({
      OR: [
        { utmSource: null },
        { utmSource: '' },
        { utmSource: { equals: 'direct', mode: 'insensitive' } },
      ],
    })
    expect(where.AND[2]).toEqual({
      OR: [
        { orderCode: { contains: 'ORD-1', mode: 'insensitive' } },
        { user: { fullName: { contains: 'ORD-1', mode: 'insensitive' } } },
        { user: { email: { contains: 'ORD-1', mode: 'insensitive' } } },
      ],
    })
  })

  it('findOrderSummary keeps both utmSource=direct OR and district OR inside AND', async () => {
    const from = new Date('2026-12-01T00:00:00.000Z')
    const to = new Date('2026-12-31T23:59:59.999Z')
    await findOrderSummary({ from, to, utmSource: 'direct', district: 'Go Vap' })

    const { where } = orderAggregate.mock.calls[0][0]
    expect(where.OR).toBeUndefined()
    expect(where.AND).toHaveLength(2)
    expect(where.AND[0]).toEqual({
      OR: [
        { utmSource: null },
        { utmSource: '' },
        { utmSource: { equals: 'direct', mode: 'insensitive' } },
      ],
    })
    expect(where.AND[1]).toEqual({
      OR: [
        { shippingDistrict: { equals: 'Go Vap', mode: 'insensitive' } },
        { venue: { district: { equals: 'Go Vap', mode: 'insensitive' } } },
      ],
    })
  })

  it('findReturnRateSummary keeps utmSource=direct OR, district OR, and SALE item filter inside AND', async () => {
    const from = new Date('2026-12-01T00:00:00.000Z')
    const to = new Date('2026-12-31T23:59:59.999Z')
    await findReturnRateSummary({
      from,
      to,
      utmSource: 'direct',
      district: 'Go Vap',
      sportType: 'FOOTBALL',
    })

    const { where } = orderCount.mock.calls[0][0]
    expect(where.OR).toBeUndefined()
    expect(where.AND).toHaveLength(3)
    expect(where.AND[2]).toEqual({ items: { some: { itemType: 'SALE' } } })
    expect(where.items).toEqual({ some: { product: { sportType: 'FOOTBALL' } } })
  })

  it('findCsatSummary keeps ownerId, venueId, district, sportType, and utmSource OR clauses inside AND', async () => {
    const from = new Date('2026-12-01T00:00:00.000Z')
    const to = new Date('2026-12-31T23:59:59.999Z')
    await findCsatSummary({
      from,
      to,
      ownerId: 2,
      venueId: 10,
      district: 'Go Vap',
      sportType: 'FOOTBALL',
      utmSource: 'direct',
    })

    const { where } = reviewCount.mock.calls[0][0]
    expect(where.OR).toBeUndefined()
    expect(where.isHidden).toBe(false)
    expect(where.AND).toHaveLength(5)
  })
})
