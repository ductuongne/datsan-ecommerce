import { describe, expect, it } from 'vitest'
import { parseDurationToMs } from './duration.helper'

describe('parseDurationToMs', () => {
  it('chuyển đổi đúng ms, s, m, h, d và ném lỗi khi sai định dạng', () => {
    expect(parseDurationToMs('500ms')).toBe(500)
    expect(parseDurationToMs('30s')).toBe(30_000)
    expect(parseDurationToMs('15m')).toBe(900_000)
    expect(parseDurationToMs('1h')).toBe(3_600_000)
    expect(parseDurationToMs('7d')).toBe(7 * 86_400_000)
    expect(() => parseDurationToMs('10w', 'TTL')).toThrow('Invalid duration format')
  })
})
