import { describe, expect, it, vi } from 'vitest'

vi.mock('@/config/env.config', () => ({
  envConfig: {
    SEPAY_QR_BASE_URL: 'https://qr.sepay.vn/img',
    SEPAY_ACCOUNT_NUMBER: '0123456789',
    SEPAY_BANK_CODE: 'MB',
  },
}))

import {
  buildVietQrUrl,
  calculateDistanceKm,
  extractClientIp,
  generateBusinessCode,
  parseJson,
  toSlug,
} from './index'

describe('common/helpers', () => {
  it('tính khoảng cách Haversine giữa Q1 và Thủ Đức chính xác (~4–6 km)', () => {
    expect(calculateDistanceKm(10.7769, 106.7009, 10.7769, 106.7009)).toBe(0)
    const dist = calculateDistanceKm(10.7769, 106.7009, 10.8042, 106.7345)
    expect(dist).toBeGreaterThan(4)
    expect(dist).toBeLessThan(6)
  })

  it('chuyển đổi slug tiếng Việt có dấu, đ/Đ và ký tự đặc biệt', () => {
    expect(toSlug('  Sân Bóng Đá Thảo Điền — Quận 2!  ')).toBe('san-bong-da-thao-dien-quan-2')
  })

  it('tạo URL VietQR chuẩn tham số acc, bank, amount, des từ BigInt', () => {
    const url = buildVietQrUrl(250_000n, 'BK-20261225-AABB1122')
    expect(url).toContain('acc=0123456789')
    expect(url).toContain('bank=MB')
    expect(url).toContain('amount=250000')
    expect(url).toContain('des=BK-20261225-AABB1122')
  })

  it('sinh mã nghiệp vụ đúng định dạng, bóc IP và parse JSON an toàn', () => {
    expect(generateBusinessCode('BK')).toMatch(/^BK-\d{8}-[0-9A-F]{8}$/)
    expect(extractClientIp('203.0.113.1, 10.0.0.1', '::ffff:127.0.0.1')).toBe('127.0.0.1')
    expect(extractClientIp('203.0.113.1, 10.0.0.1', undefined)).toBe('10.0.0.1')
    expect(parseJson<{ a: number }>('{"a":1}')).toEqual({ a: 1 })
    expect(parseJson('{bad')).toBeNull()
  })
})
