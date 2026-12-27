import { describe, expect, it } from 'vitest'
import {
  buildImageUrl,
  calculateCommission,
  dateOnly,
  daysFromNow,
  minutesFromNow,
  timeOfDay,
} from './helpers'

describe('seed helpers', () => {
  it('formats timeOfDay in UTC 1970-01-01', () => {
    const dt = timeOfDay(18, 30)
    expect(dt.getUTCFullYear()).toBe(1970)
    expect(dt.getUTCMonth()).toBe(0)
    expect(dt.getUTCDate()).toBe(1)
    expect(dt.getUTCHours()).toBe(18)
    expect(dt.getUTCMinutes()).toBe(30)
  })

  it('computes dateOnly shifted by offsetDays in Vietnam timezone', () => {
    const base = new Date('2026-06-15T20:00:00.000Z') // 2026-06-16 03:00 VN
    const today = dateOnly(0, base)
    const tomorrow = dateOnly(1, base)
    const yesterday = dateOnly(-1, base)

    expect(today.toISOString()).toBe('2026-06-16T00:00:00.000Z')
    expect(tomorrow.toISOString()).toBe('2026-06-17T00:00:00.000Z')
    expect(yesterday.toISOString()).toBe('2026-06-15T00:00:00.000Z')
  })

  it('computes daysFromNow with Vietnam wall-clock hours', () => {
    const base = new Date('2026-06-15T10:00:00.000Z') // 17:00 VN on 2026-06-15
    const target = daysFromNow(2, 18, 30, base) // 2026-06-17 18:30 VN = 11:30 UTC
    expect(target.toISOString()).toBe('2026-06-17T11:30:00.000Z')
  })

  it('computes minutesFromNow accurately', () => {
    const base = new Date('2026-06-15T10:00:00.000Z')
    expect(minutesFromNow(10, base).toISOString()).toBe('2026-06-15T10:10:00.000Z')
  })

  it('builds relative /images URLs by default and supports custom baseUrl without trailing slash issues', () => {
    const prev = process.env.SEED_IMAGE_BASE_URL
    delete process.env.SEED_IMAGE_BASE_URL
    try {
      expect(buildImageUrl('venue-football.png')).toBe('/images/venue-football.png')
      expect(buildImageUrl('/hero-sports.png', '')).toBe('/images/hero-sports.png')
      expect(buildImageUrl('venue-football.png', 'http://localhost:3000/')).toBe(
        'http://localhost:3000/images/venue-football.png',
      )
      expect(buildImageUrl('/hero-sports.png', 'https://datsan.vn')).toBe(
        'https://datsan.vn/images/hero-sports.png',
      )
      process.env.SEED_IMAGE_BASE_URL = 'https://cdn.datsan.vn/'
      expect(buildImageUrl('venue-football.png')).toBe(
        'https://cdn.datsan.vn/images/venue-football.png',
      )
    } finally {
      if (prev === undefined) {
        delete process.env.SEED_IMAGE_BASE_URL
      } else {
        process.env.SEED_IMAGE_BASE_URL = prev
      }
    }
  })

  it('calculates rounded BigInt commission matching booking service', () => {
    expect(calculateCommission(450_000n, 10)).toBe(45_000n)
    expect(calculateCommission(245_000n, 8)).toBe(19_600n)
    expect(calculateCommission(105n, 10)).toBe(11n)
  })
})
