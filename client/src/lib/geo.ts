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

export const VIETNAM_MAP_BOUNDS: [[number, number], [number, number]] = [
  [8.18, 102.14],
  [23.39, 117.84],
]

export const MAP_TILE_URL =
  'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png'
export const MAP_TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>'

export const VIETNAM_PROVINCES: readonly VietnamProvince[] = [
  { slug: 'ho-chi-minh', name: 'TP. Hồ Chí Minh', lat: 10.7769, lng: 106.7009 },
  { slug: 'ha-noi', name: 'TP. Hà Nội', lat: 21.0285, lng: 105.8542 },
  { slug: 'da-nang', name: 'TP. Đà Nẵng', lat: 16.0544, lng: 108.2022 },
  { slug: 'hai-phong', name: 'TP. Hải Phòng', lat: 20.8449, lng: 106.6881 },
  { slug: 'can-tho', name: 'TP. Cần Thơ', lat: 10.0452, lng: 105.7469 },
  { slug: 'an-giang', name: 'An Giang', lat: 10.5216, lng: 105.1259 },
  { slug: 'ba-ria-vung-tau', name: 'Bà Rịa - Vũng Tàu', lat: 10.5417, lng: 107.243 },
  { slug: 'bac-giang', name: 'Bắc Giang', lat: 21.2819, lng: 106.1975 },
  { slug: 'bac-kan', name: 'Bắc Kạn', lat: 22.147, lng: 105.8348 },
  { slug: 'bac-lieu', name: 'Bạc Liêu', lat: 9.294, lng: 105.7216 },
  { slug: 'bac-ninh', name: 'Bắc Ninh', lat: 21.1861, lng: 106.0763 },
  { slug: 'ben-tre', name: 'Bến Tre', lat: 10.2434, lng: 106.3756 },
  { slug: 'binh-dinh', name: 'Bình Định', lat: 13.783, lng: 109.2197 },
  { slug: 'binh-duong', name: 'Bình Dương', lat: 11.3254, lng: 106.477 },
  { slug: 'binh-phuoc', name: 'Bình Phước', lat: 11.7512, lng: 106.7235 },
  { slug: 'binh-thuan', name: 'Bình Thuận', lat: 11.0904, lng: 108.0721 },
  { slug: 'ca-mau', name: 'Cà Mau', lat: 9.1527, lng: 105.1961 },
  { slug: 'cao-bang', name: 'Cao Bằng', lat: 22.6657, lng: 106.2579 },
  { slug: 'dak-lak', name: 'Đắk Lắk', lat: 12.71, lng: 108.2378 },
  { slug: 'dak-nong', name: 'Đắk Nông', lat: 12.2646, lng: 107.6098 },
  { slug: 'dien-bien', name: 'Điện Biên', lat: 21.386, lng: 103.023 },
  { slug: 'dong-nai', name: 'Đồng Nai', lat: 11.0686, lng: 107.1676 },
  { slug: 'dong-thap', name: 'Đồng Tháp', lat: 10.4938, lng: 105.6882 },
  { slug: 'gia-lai', name: 'Gia Lai', lat: 13.8079, lng: 108.1094 },
  { slug: 'ha-giang', name: 'Hà Giang', lat: 22.8233, lng: 104.9836 },
  { slug: 'ha-nam', name: 'Hà Nam', lat: 20.5835, lng: 105.923 },
  { slug: 'ha-tinh', name: 'Hà Tĩnh', lat: 18.3559, lng: 105.8877 },
  { slug: 'hai-duong', name: 'Hải Dương', lat: 20.9373, lng: 106.3146 },
  { slug: 'hau-giang', name: 'Hậu Giang', lat: 9.7579, lng: 105.6413 },
  { slug: 'hoa-binh', name: 'Hòa Bình', lat: 20.6861, lng: 105.3131 },
  { slug: 'hung-yen', name: 'Hưng Yên', lat: 20.6464, lng: 106.0511 },
  { slug: 'khanh-hoa', name: 'Khánh Hòa', lat: 12.2585, lng: 109.0526 },
  { slug: 'kien-giang', name: 'Kiên Giang', lat: 10.0125, lng: 105.0809 },
  { slug: 'kon-tum', name: 'Kon Tum', lat: 14.3497, lng: 108.0005 },
  { slug: 'lai-chau', name: 'Lai Châu', lat: 22.3864, lng: 103.4703 },
  { slug: 'lam-dong', name: 'Lâm Đồng', lat: 11.9404, lng: 108.4583 },
  { slug: 'lang-son', name: 'Lạng Sơn', lat: 21.8537, lng: 106.7615 },
  { slug: 'lao-cai', name: 'Lào Cai', lat: 22.4809, lng: 103.9755 },
  { slug: 'long-an', name: 'Long An', lat: 10.6956, lng: 106.2431 },
  { slug: 'nam-dinh', name: 'Nam Định', lat: 20.4388, lng: 106.1621 },
  { slug: 'nghe-an', name: 'Nghệ An', lat: 19.2342, lng: 104.92 },
  { slug: 'ninh-binh', name: 'Ninh Bình', lat: 20.2506, lng: 105.9745 },
  { slug: 'ninh-thuan', name: 'Ninh Thuận', lat: 11.6739, lng: 108.8629 },
  { slug: 'phu-tho', name: 'Phú Thọ', lat: 21.2684, lng: 105.2046 },
  { slug: 'phu-yen', name: 'Phú Yên', lat: 13.0882, lng: 109.0929 },
  { slug: 'quang-binh', name: 'Quảng Bình', lat: 17.6103, lng: 106.3487 },
  { slug: 'quang-nam', name: 'Quảng Nam', lat: 15.5394, lng: 108.0191 },
  { slug: 'quang-ngai', name: 'Quảng Ngãi', lat: 15.1214, lng: 108.8044 },
  { slug: 'quang-ninh', name: 'Quảng Ninh', lat: 21.0064, lng: 107.2925 },
  { slug: 'quang-tri', name: 'Quảng Trị', lat: 16.7403, lng: 107.1855 },
  { slug: 'soc-trang', name: 'Sóc Trăng', lat: 9.6025, lng: 105.9739 },
  { slug: 'son-la', name: 'Sơn La', lat: 21.3256, lng: 103.9188 },
  { slug: 'tay-ninh', name: 'Tây Ninh', lat: 11.3352, lng: 106.1099 },
  { slug: 'thai-binh', name: 'Thái Bình', lat: 20.4463, lng: 106.3366 },
  { slug: 'thai-nguyen', name: 'Thái Nguyên', lat: 21.5672, lng: 105.8252 },
  { slug: 'thanh-hoa', name: 'Thanh Hóa', lat: 19.8067, lng: 105.7852 },
  { slug: 'thua-thien-hue', name: 'Thừa Thiên Huế', lat: 16.4637, lng: 107.5909 },
  { slug: 'tien-giang', name: 'Tiền Giang', lat: 10.4493, lng: 106.342 },
  { slug: 'tra-vinh', name: 'Trà Vinh', lat: 9.9513, lng: 106.3346 },
  { slug: 'tuyen-quang', name: 'Tuyên Quang', lat: 21.8236, lng: 105.2142 },
  { slug: 'vinh-long', name: 'Vĩnh Long', lat: 10.2396, lng: 105.9572 },
  { slug: 'vinh-phuc', name: 'Vĩnh Phúc', lat: 21.3609, lng: 105.5474 },
  { slug: 'yen-bai', name: 'Yên Bái', lat: 21.7168, lng: 104.8986 },
] as const

export function findProvinceBySlug(slug: string): VietnamProvince | undefined {
  return VIETNAM_PROVINCES.find((p) => p.slug === slug)
}

export function findProvinceByName(name: string): VietnamProvince | undefined {
  return VIETNAM_PROVINCES.find((p) => p.name === name)
}

export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const earthRadiusKm = 6371
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(earthRadiusKm * c * 100) / 100
}
