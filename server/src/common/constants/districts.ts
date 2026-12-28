export interface VietnamProvince {
  slug: string
  name: string
  lat: number
  lng: number
}

export const VIETNAM_DEFAULT_CENTER = {
  lat: 16.0471,
  lng: 108.2068,
  zoom: 6,
} as const

export const VIETNAM_PROVINCES: readonly VietnamProvince[] = [
  { slug: 'ho-chi-minh', name: 'TP. Hồ Chí Minh', lat: 10.7769, lng: 106.7009 },
  { slug: 'ha-noi', name: 'TP. Hà Nội', lat: 21.0285, lng: 105.8542 },
  { slug: 'da-nang', name: 'TP. Đà Nẵng', lat: 16.0544, lng: 108.2022 },
  { slug: 'hai-phong', name: 'TP. Hải Phòng', lat: 20.8449, lng: 106.6881 },
  { slug: 'can-tho', name: 'TP. Cần Thơ', lat: 10.0452, lng: 105.7469 },
  { slug: 'hue', name: 'TP. Huế', lat: 16.4637, lng: 107.5909 },
  { slug: 'dong-nai', name: 'Đồng Nai', lat: 11.0686, lng: 107.1676 },
  { slug: 'quang-ninh', name: 'Quảng Ninh', lat: 21.0064, lng: 107.2925 },
  { slug: 'bac-ninh', name: 'Bắc Ninh', lat: 21.1861, lng: 106.0763 },
  { slug: 'an-giang', name: 'An Giang', lat: 10.5216, lng: 105.1259 },
  { slug: 'ca-mau', name: 'Cà Mau', lat: 9.1527, lng: 105.1961 },
  { slug: 'cao-bang', name: 'Cao Bằng', lat: 22.6657, lng: 106.2579 },
  { slug: 'dak-lak', name: 'Đắk Lắk', lat: 12.71, lng: 108.2378 },
  { slug: 'dien-bien', name: 'Điện Biên', lat: 21.386, lng: 103.023 },
  { slug: 'dong-thap', name: 'Đồng Tháp', lat: 10.4938, lng: 105.6882 },
  { slug: 'gia-lai', name: 'Gia Lai', lat: 13.8079, lng: 108.1094 },
  { slug: 'ha-tinh', name: 'Hà Tĩnh', lat: 18.3559, lng: 105.8877 },
  { slug: 'hung-yen', name: 'Hưng Yên', lat: 20.6464, lng: 106.0511 },
  { slug: 'khanh-hoa', name: 'Khánh Hòa', lat: 12.2585, lng: 109.0526 },
  { slug: 'lai-chau', name: 'Lai Châu', lat: 22.3864, lng: 103.4703 },
  { slug: 'lam-dong', name: 'Lâm Đồng', lat: 11.9404, lng: 108.4583 },
  { slug: 'lang-son', name: 'Lạng Sơn', lat: 21.8537, lng: 106.7615 },
  { slug: 'lao-cai', name: 'Lào Cai', lat: 22.4809, lng: 103.9755 },
  { slug: 'nghe-an', name: 'Nghệ An', lat: 19.2342, lng: 104.92 },
  { slug: 'ninh-binh', name: 'Ninh Bình', lat: 20.2506, lng: 105.9745 },
  { slug: 'phu-tho', name: 'Phú Thọ', lat: 21.2684, lng: 105.2046 },
  { slug: 'quang-ngai', name: 'Quảng Ngãi', lat: 15.1214, lng: 108.8044 },
  { slug: 'quang-tri', name: 'Quảng Trị', lat: 16.7403, lng: 107.1855 },
  { slug: 'son-la', name: 'Sơn La', lat: 21.3256, lng: 103.9188 },
  { slug: 'tay-ninh', name: 'Tây Ninh', lat: 11.3352, lng: 106.1099 },
  { slug: 'thai-nguyen', name: 'Thái Nguyên', lat: 21.5672, lng: 105.8252 },
  { slug: 'thanh-hoa', name: 'Thanh Hóa', lat: 19.8067, lng: 105.7852 },
  { slug: 'tuyen-quang', name: 'Tuyên Quang', lat: 21.8236, lng: 105.2142 },
  { slug: 'vinh-long', name: 'Vĩnh Long', lat: 10.2396, lng: 105.9572 },
] as const

export const VIETNAM_PROVINCE_NAMES: readonly string[] = VIETNAM_PROVINCES.map(
  (p) => p.name,
)

const LEGACY_PROVINCE_SLUG_MAP: Readonly<Record<string, string>> = {
  'ha-giang': 'tuyen-quang',
  'yen-bai': 'lao-cai',
  'bac-kan': 'thai-nguyen',
  'vinh-phuc': 'phu-tho',
  'hoa-binh': 'phu-tho',
  'bac-giang': 'bac-ninh',
  'thai-binh': 'hung-yen',
  'hai-duong': 'hai-phong',
  'ha-nam': 'ninh-binh',
  'nam-dinh': 'ninh-binh',
  'quang-binh': 'quang-tri',
  'thua-thien-hue': 'hue',
  'quang-nam': 'da-nang',
  'kon-tum': 'quang-ngai',
  'binh-dinh': 'gia-lai',
  'phu-yen': 'dak-lak',
  'ninh-thuan': 'khanh-hoa',
  'dak-nong': 'lam-dong',
  'binh-thuan': 'lam-dong',
  'binh-phuoc': 'dong-nai',
  'ba-ria-vung-tau': 'ho-chi-minh',
  'binh-duong': 'ho-chi-minh',
  'long-an': 'tay-ninh',
  'tien-giang': 'dong-thap',
  'ben-tre': 'vinh-long',
  'tra-vinh': 'vinh-long',
  'soc-trang': 'can-tho',
  'hau-giang': 'can-tho',
  'bac-lieu': 'ca-mau',
  'kien-giang': 'an-giang',
}

function toProvinceSlugKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/^(thu[\s-]+do|tp\.?|thanh[\s-]+pho|tinh)[\s-]+/i, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function isValidVietnamProvince(value: string): boolean {
  return VIETNAM_PROVINCE_NAMES.includes(value.trim())
}

export function normalizeLocationName(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

export function resolveVietnamProvince(value: string): string | null {
  const normalized = normalizeLocationName(value).toLowerCase()
  if (!normalized) return null

  const direct = VIETNAM_PROVINCES.find(
    (p) => p.name.toLowerCase() === normalized || p.slug === normalized,
  )
  if (direct) return direct.name

  const slugKey = toProvinceSlugKey(value)
  if (!slugKey) return null

  const targetSlug = LEGACY_PROVINCE_SLUG_MAP[slugKey] ?? slugKey
  const resolved = VIETNAM_PROVINCES.find((p) => p.slug === targetSlug)
  return resolved ? resolved.name : null
}

const PROVINCE_LEGACY_NAMES: Readonly<Record<string, readonly string[]>> = {
  'ho-chi-minh': ['Bình Dương', 'Bà Rịa - Vũng Tàu'],
  'ha-noi': ['Thủ đô Hà Nội'],
  'da-nang': ['Quảng Nam'],
  'hai-phong': ['Hải Dương'],
  'can-tho': ['Sóc Trăng', 'Hậu Giang'],
  hue: ['Thừa Thiên Huế', 'Huế'],
  'dong-nai': ['Bình Phước', 'TP. Đồng Nai'],
  'quang-ninh': ['TP. Quảng Ninh'],
  'bac-ninh': ['Bắc Giang', 'TP. Bắc Ninh'],
  'an-giang': ['Kiên Giang'],
  'ca-mau': ['Bạc Liêu'],
  'dak-lak': ['Phú Yên'],
  'dong-thap': ['Tiền Giang'],
  'gia-lai': ['Bình Định'],
  'hung-yen': ['Thái Bình'],
  'khanh-hoa': ['Ninh Thuận'],
  'lam-dong': ['Đắk Nông', 'Bình Thuận'],
  'lao-cai': ['Yên Bái'],
  'ninh-binh': ['Hà Nam', 'Nam Định'],
  'phu-tho': ['Vĩnh Phúc', 'Hòa Bình'],
  'quang-ngai': ['Kon Tum'],
  'quang-tri': ['Quảng Bình'],
  'tay-ninh': ['Long An'],
  'thai-nguyen': ['Bắc Kạn'],
  'tuyen-quang': ['Hà Giang'],
  'vinh-long': ['Bến Tre', 'Trà Vinh'],
}

export function getProvinceQueryAliases(province: string): string[] {
  const canonical = resolveVietnamProvince(province)
  if (!canonical) {
    const trimmed = normalizeLocationName(province)
    return trimmed ? [trimmed] : []
  }
  const entry = VIETNAM_PROVINCES.find((p) => p.name === canonical)
  const legacy = entry ? (PROVINCE_LEGACY_NAMES[entry.slug] ?? []) : []
  return Array.from(new Set([canonical, ...legacy]))
}
