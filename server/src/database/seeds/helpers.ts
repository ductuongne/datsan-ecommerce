import type { PrismaClient } from '@/generated/prisma/client'

export type SeedDbClient = PrismaClient

export const SEED_PASSWORD = 'Password123!'
export const SEED_ADMIN_EMAIL = 'admin@datsanvn.vn'

const VN_OFFSET_MS = 7 * 60 * 60 * 1000

export function timeOfDay(hours: number, minutes = 0): Date {
  return new Date(Date.UTC(1970, 0, 1, hours, minutes, 0))
}

export function dateOnly(offsetDays = 0, baseDate: Date = new Date()): Date {
  const vnTime = new Date(baseDate.getTime() + VN_OFFSET_MS)
  const year = vnTime.getUTCFullYear()
  const month = vnTime.getUTCMonth()
  const day = vnTime.getUTCDate() + offsetDays
  return new Date(Date.UTC(year, month, day))
}

export function daysFromNow(
  offsetDays: number,
  hours = 12,
  minutes = 0,
  baseDate: Date = new Date(),
): Date {
  const vnTime = new Date(baseDate.getTime() + VN_OFFSET_MS)
  const year = vnTime.getUTCFullYear()
  const month = vnTime.getUTCMonth()
  const day = vnTime.getUTCDate() + offsetDays
  const utcMs = Date.UTC(year, month, day, hours, minutes, 0) - VN_OFFSET_MS
  return new Date(utcMs)
}

export function minutesFromNow(offsetMinutes: number, baseDate: Date = new Date()): Date {
  return new Date(baseDate.getTime() + offsetMinutes * 60 * 1000)
}

export function buildImageUrl(
  filename: string,
  baseUrl?: string,
): string {
  const normalizedFile = filename.replace(/^\/+/, '')
  // Line 1: prioritize explicit cloud base (S3/CDN for seed assets) without crashing local dev
  const cloudBase = (
    baseUrl !== undefined ? baseUrl : (process.env.SEED_IMAGE_BASE_URL ?? '')
  )
    .trim()
    .replace(/\/+$/, '')
  // Line 2: fall back to local relative /images path when no cloud base is configured
  if (cloudBase) {
    return `${cloudBase}/images/${normalizedFile}`
  }
  return `/images/${normalizedFile}`
}

export function calculateCommission(amount: bigint, ratePercent: number): bigint {
  const rateBps = BigInt(Math.round(ratePercent * 100))
  return (amount * rateBps + 5_000n) / 10_000n
}

export type Prng = () => number

export function createSeededRng(seed = 20260430): Prng {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function randInt(rng: Prng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1))
}

export function pickOne<T>(rng: Prng, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)]
}

export function pickWeighted<T>(
  rng: Prng,
  entries: readonly { readonly value: T; readonly weight: number }[],
): T {
  const total = entries.reduce((sum, e) => sum + e.weight, 0)
  let r = rng() * total
  for (const entry of entries) {
    r -= entry.weight
    if (r <= 0) return entry.value
  }
  return entries[entries.length - 1].value
}

export function formatIsoDateUtc(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function isVietnamWeekend(offsetDays: number, baseDate: Date = new Date()): boolean {
  const d = dateOnly(offsetDays, baseDate)
  const dow = d.getUTCDay()
  return dow === 5 || dow === 6 || dow === 0
}

const DISTRICT_ALIAS_MAP: ReadonlyArray<[RegExp, string]> = [
  // TP. Hồ Chí Minh (gồm các khu vực cũ Bình Dương, BR-VT)
  [/thảo điền|thủ đức|bình trưng|linh xuân|long bình|hiệp bình/i, 'TP. Thủ Đức'],
  [/đông hòa|dĩ an/i, 'TP. Dĩ An'],
  [/rạch dừa|tam thắng|vũng tàu/i, 'TP. Vũng Tàu'],
  [/hồ tràm|xuyên mộc/i, 'Huyện Xuyên Mộc'],
  [/bình thạnh|bình lợi trung/i, 'Quận Bình Thạnh'],
  [/tân hưng|tân mỹ|quận 7\b/i, 'Quận 7'],
  [/hòa hưng|diên hồng|bắc hải|quận 10\b/i, 'Quận 10'],
  [/xuân hòa|bà huyện thanh quan|quận 3\b/i, 'Quận 3'],
  [/nhà bè/i, 'Huyện Nhà Bè'],
  [/quận 1\b/i, 'Quận 1'],
  [/gò vấp/i, 'Quận Gò Vấp'],
  [/phú nhuận/i, 'Quận Phú Nhuận'],
  [/tân bình/i, 'Quận Tân Bình'],
  [/tân phú/i, 'Quận Tân Phú'],
  [/bình tân/i, 'Quận Bình Tân'],

  // TP. Hà Nội
  [/cầu giấy|dịch vọng|yên hòa/i, 'Quận Cầu Giấy'],
  [/bạch mai|vĩnh tuy|hai bà trưng/i, 'Quận Hai Bà Trưng'],
  [/phương liệt|định công|hoàng mai|tương mai|yên sở|vĩnh hưng/i, 'Quận Hoàng Mai'],
  [/đống đa|kim liên|phường láng|chùa láng/i, 'Quận Đống Đa'],
  [/tây hồ|quảng an|hồng hà|âu cơ/i, 'Quận Tây Hồ'],
  [/bồ đề|việt hưng|long biên/i, 'Quận Long Biên'],
  [/gia lâm/i, 'Huyện Gia Lâm'],
  [/thư lâm|đông anh/i, 'Huyện Đông Anh'],
  [/thanh liệt|thanh trì/i, 'Huyện Thanh Trì'],
  [/ô diên|đan phượng/i, 'Huyện Đan Phượng'],
  [/thượng phúc|thường tín/i, 'Huyện Thường Tín'],
  [/tùng thiện|sơn tây/i, 'TX. Sơn Tây'],
  [/chương mỹ/i, 'Huyện Chương Mỹ'],
  [/hà đông|la khê/i, 'Quận Hà Đông'],
  [/thanh xuân/i, 'Quận Thanh Xuân'],
  [/hoàn kiếm/i, 'Quận Hoàn Kiếm'],
  [/ba đình/i, 'Quận Ba Đình'],
  [/nam từ liêm|mỹ đình/i, 'Quận Nam Từ Liêm'],
  [/bắc từ liêm/i, 'Quận Bắc Từ Liêm'],

  // TP. Đà Nẵng, Hải Phòng, Cần Thơ, Đồng Nai, Khánh Hòa
  [/hải châu|thạch thang|hòa cường/i, 'Quận Hải Châu'],
  [/ngũ hành sơn/i, 'Quận Ngũ Hành Sơn'],
  [/tân triều|tam hiệp|trấn biên|trảng dài|biên hòa/i, 'TP. Biên Hòa'],
  [/trảng bom/i, 'Huyện Trảng Bom'],
  [/bình thủy/i, 'Quận Bình Thủy'],
  [/cái khế|tân an|ninh kiều/i, 'Quận Ninh Kiều'],
  [/lê chân/i, 'Quận Lê Chân'],
  [/hải an/i, 'Quận Hải An'],
  [/hồng bàng/i, 'Quận Hồng Bàng'],
  [/an lão/i, 'Huyện An Lão'],
  [/nha trang|phước hòa/i, 'TP. Nha Trang'],
  [/bảo an|phan rang/i, 'TP. Phan Rang – Tháp Chàm'],
  [/ninh hòa/i, 'TX. Ninh Hòa'],
  [/diên khánh/i, 'Huyện Diên Khánh'],
]

export function normalizeSeedDistrict(
  rawDistrict: string,
  fullAddress: string,
  province: string,
): string {
  const combined = `${rawDistrict} ${fullAddress}`
  for (const [pattern, canonical] of DISTRICT_ALIAS_MAP) {
    if (pattern.test(combined)) return canonical
  }
  const cleaned = rawDistrict.trim()
  if (!cleaned || /^khu vực trung tâm$|^trung tâm$/i.test(cleaned)) {
    return `Trung tâm ${province.replace(/^TP\.\s*/i, '')}`
  }
  return cleaned
}

export async function runInBatches<T>(
  items: readonly T[],
  batchSize: number,
  worker: (item: T, index: number) => Promise<unknown>,
): Promise<void> {
  for (let i = 0; i < items.length; i += batchSize) {
    const slice = items.slice(i, i + batchSize)
    await Promise.all(slice.map((item, offset) => worker(item, i + offset)))
  }
}
