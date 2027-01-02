import { describe, expect, it } from 'vitest'
import { createSeededRng } from './helpers'
import {
  PRODUCT_REVIEW_COMMENTS_BAD,
  PRODUCT_REVIEW_COMMENTS_GOOD,
  PRODUCT_REVIEW_COMMENTS_MID,
  VENUE_REVIEW_COMMENTS_BAD,
  VENUE_REVIEW_COMMENTS_GOOD,
  VENUE_REVIEW_COMMENTS_MID,
  buildCoverageProductReviews,
  buildCoverageVenueReviews,
  buildRatingSyncTargets,
  pickReviewComment,
} from './review-seed.helper'

describe('review-seed.helper', () => {
  it('picks matching comments by rating tier for both product and venue reviews', () => {
    const rng = createSeededRng(42)

    expect(PRODUCT_REVIEW_COMMENTS_GOOD).toContain(pickReviewComment('product', 5, rng))
    expect(PRODUCT_REVIEW_COMMENTS_MID).toContain(pickReviewComment('product', 3, rng))
    expect(PRODUCT_REVIEW_COMMENTS_BAD).toContain(pickReviewComment('product', 1, rng))

    expect(VENUE_REVIEW_COMMENTS_GOOD).toContain(pickReviewComment('venue', 4, rng))
    expect(VENUE_REVIEW_COMMENTS_MID).toContain(pickReviewComment('venue', 3, rng))
    expect(VENUE_REVIEW_COMMENTS_BAD).toContain(pickReviewComment('venue', 2, rng))
  })

  it('generates coverage product reviews so every product reaches at least minVisiblePerProduct', () => {
    const rng = createSeededRng(20260430)
    const baseDate = new Date('2026-12-30T10:00:00.000Z')
    const existing = new Map<number, number>([
      [1, 3],
      [2, 1],
    ])

    const rows = buildCoverageProductReviews({
      productIds: [1, 2, 3, 4],
      existingVisibleCountByProductId: existing,
      customerIds: [101, 102, 103, 104, 105],
      minVisiblePerProduct: 2,
      maxVisiblePerProduct: 4,
      baseDate,
      rng,
    })

    const addedByProduct = new Map<number, number>()
    for (const row of rows) {
      expect(row.productId).toBeDefined()
      expect(row.venueId).toBeUndefined()
      expect(row.orderItemId).toBeNull()
      expect(row.isHidden).toBe(false)
      expect(row.rating).toBeGreaterThanOrEqual(1)
      expect(row.rating).toBeLessThanOrEqual(5)
      expect(row.content.length).toBeGreaterThan(5)
      addedByProduct.set(row.productId!, (addedByProduct.get(row.productId!) ?? 0) + 1)
    }

    // Product 1 already had 3 >= 2 visible reviews
    expect(addedByProduct.get(1) ?? 0).toBe(0)
    // Products 2, 3, 4 each reach between 2 and 4 total visible reviews
    expect((existing.get(2) ?? 0) + (addedByProduct.get(2) ?? 0)).toBeGreaterThanOrEqual(2)
    expect((existing.get(2) ?? 0) + (addedByProduct.get(2) ?? 0)).toBeLessThanOrEqual(4)
    expect(addedByProduct.get(3) ?? 0).toBeGreaterThanOrEqual(2)
    expect(addedByProduct.get(3) ?? 0).toBeLessThanOrEqual(4)
    expect(addedByProduct.get(4) ?? 0).toBeGreaterThanOrEqual(2)
    expect(addedByProduct.get(4) ?? 0).toBeLessThanOrEqual(4)
  })

  it('generates coverage venue reviews with court names and skips venues already meeting minimum', () => {
    const rng = createSeededRng(20260430)
    const baseDate = new Date('2026-12-30T10:00:00.000Z')
    const existing = new Map<number, number>([[10, 2]])

    const rows = buildCoverageVenueReviews({
      venues: [
        { id: 10, courtNames: ['Sân 1'] },
        { id: 20, courtNames: ['Sân A', 'Sân B'] },
        { id: 30, courtNames: [] },
      ],
      existingVisibleCountByVenueId: existing,
      customerIds: [201, 202, 203],
      minVisiblePerVenue: 1,
      maxVisiblePerVenue: 3,
      baseDate,
      rng,
    })

    expect(rows.filter((r) => r.venueId === 10)).toHaveLength(0)

    const v20Rows = rows.filter((r) => r.venueId === 20)
    expect(v20Rows.length).toBeGreaterThanOrEqual(1)
    expect(v20Rows.length).toBeLessThanOrEqual(3)
    for (const r of v20Rows) {
      expect(r.bookingId).toBeNull()
      expect(r.productId).toBeUndefined()
      expect(['Sân A', 'Sân B']).toContain(r.courtName)
    }

    const v30Rows = rows.filter((r) => r.venueId === 30)
    expect(v30Rows.length).toBeGreaterThanOrEqual(1)
    for (const r of v30Rows) {
      expect(r.courtName).toBeNull()
    }
  })

  it('syncs every target ID and resets targets without visible reviews to 0', () => {
    const statMap = new Map<number, { avg: number; count: number }>([
      [1, { avg: 4.6666, count: 3 }],
      [3, { avg: 5, count: 0 }],
    ])

    const targets = buildRatingSyncTargets([1, 2, 3], statMap)
    expect(targets).toEqual([
      { id: 1, averageRating: 4.67, reviewCount: 3 },
      { id: 2, averageRating: 0, reviewCount: 0 },
      { id: 3, averageRating: 0, reviewCount: 0 },
    ])
  })
})
