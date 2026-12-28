import { describe, expect, it } from 'vitest'
import {
  getProvinceQueryAliases,
  resolveVietnamProvince,
  VIETNAM_PROVINCES,
} from './districts'

describe('districts - 34 Vietnam provinces helpers', () => {
  it('contains exactly 34 canonical provinces with unique slugs and names', () => {
    expect(VIETNAM_PROVINCES).toHaveLength(34)
    expect(new Set(VIETNAM_PROVINCES.map((p) => p.slug)).size).toBe(34)
    expect(new Set(VIETNAM_PROVINCES.map((p) => p.name)).size).toBe(34)
  })

  it('resolves legacy and prefixed province names to canonical 34 names', () => {
    expect(resolveVietnamProvince('Bình Dương')).toBe('TP. Hồ Chí Minh')
    expect(resolveVietnamProvince('Bà Rịa - Vũng Tàu')).toBe('TP. Hồ Chí Minh')
    expect(resolveVietnamProvince('Thừa Thiên Huế')).toBe('TP. Huế')
    expect(resolveVietnamProvince('TP. Đồng Nai')).toBe('Đồng Nai')
    expect(resolveVietnamProvince('Quảng Nam')).toBe('TP. Đà Nẵng')
    expect(resolveVietnamProvince('tp-ho-chi-minh')).toBe('TP. Hồ Chí Minh')
    expect(resolveVietnamProvince('tp-ha-noi')).toBe('TP. Hà Nội')
    expect(resolveVietnamProvince('tinh-dong-nai')).toBe('Đồng Nai')
    expect(resolveVietnamProvince('Unknownland')).toBeNull()
  })

  it('returns canonical and legacy aliases for querying province filters', () => {
    expect(getProvinceQueryAliases('ho-chi-minh')).toEqual([
      'TP. Hồ Chí Minh',
      'Bình Dương',
      'Bà Rịa - Vũng Tàu',
    ])
    expect(getProvinceQueryAliases('Bình Dương')).toEqual([
      'TP. Hồ Chí Minh',
      'Bình Dương',
      'Bà Rịa - Vũng Tàu',
    ])
    expect(getProvinceQueryAliases('TP. Huế')).toEqual([
      'TP. Huế',
      'Thừa Thiên Huế',
      'Huế',
    ])
    expect(getProvinceQueryAliases('  Tỉnh Lạ  ')).toEqual(['Tỉnh Lạ'])
  })
})
